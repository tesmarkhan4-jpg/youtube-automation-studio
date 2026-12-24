import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';
import { sanitizeText } from './sanitizer.mjs';
import { collectChannelSnapshot, generateWeeklyReport } from './analytics-engine.mjs';
import { uploadRemainingThumbnails } from '../upload-all-thumbnails.mjs';

const ALL_PILLARS = ['sleep', 'yoga', 'study', 'healing', 'nature', 'meditation', 'ocean'];

async function computePillarWeights(rootDir, snapshot) {
  const buckets = new Map();
  for (const p of ALL_PILLARS) {
    buckets.set(p, { pillar: p, videoCount: 0, viewsTotal: 0, watchHoursLife: 0, avgRetentionSum: 0 });
  }

  for (const v of snapshot.videos || []) {
    if (v.privacyStatus !== 'public') continue;
    const key = buckets.has(v.pillar) ? v.pillar : 'nature';
    const b = buckets.get(key);
    b.videoCount += 1;
    b.viewsTotal += Number(v.viewsTotal || 0);
    b.watchHoursLife += Number(v.watchHoursLife || 0);
    b.avgRetentionSum += Number(v.avgViewPercentage || 0);
  }

  const ranked = [...buckets.values()].map((b) => {
    const avgRetention = b.videoCount > 0 ? b.avgRetentionSum / b.videoCount : 0;
    const rawScore = Number((b.watchHoursLife * 2.5 + b.viewsTotal * 0.08 + avgRetention * 0.4 + 5).toFixed(2));
    return {
      pillar: b.pillar,
      videoCount: b.videoCount,
      viewsTotal: b.viewsTotal,
      watchHoursLife: Number(b.watchHoursLife.toFixed(2)),
      avgRetention: Number(avgRetention.toFixed(1)),
      score: rawScore,
    };
  });

  const maxScore = Math.max(...ranked.map((r) => r.score), 1);
  for (const r of ranked) {
    r.weight = Number((r.score / maxScore).toFixed(3));
  }
  ranked.sort((a, b) => b.score - a.score);

  const weightsData = {
    updatedAtUtc: new Date().toISOString(),
    topPillar: ranked[0]?.pillar || 'sleep',
    pillars: ranked,
  };

  const outPath = path.join(rootDir, 'assets', 'pillar-weights.json');
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(weightsData, null, 2) + '\n', 'utf8');
  return weightsData;
}

function inferCorrectCategoryId(snippet = {}) {
  const title = String(snippet.title || '');
  const desc = String(snippet.description || '');
  if (
    /\b(singing bowls|mountain nature view|1 hour mix|30 minutes|rain sounds for sleeping|soft felt piano|distant soft thunder|deep focus ambient|morning yoga music|4k birds|exotic birds)\b/i.test(
      title
    )
  ) {
    return '10';
  }
  const text = `${title}\n${desc}`;
  const isSpokenVoice =
    /Spoken Words:|To the woman|To the girl|betrayal|heartbreak|comfort chat|healing words|tired of being strong|sisterly|Episode \d+|choosing peace|not alone|rebuilding life|stop comparing|self worth/i.test(
      text
    );
  if (snippet.categoryId === '22' || isSpokenVoice) return '22';
  return snippet.categoryId || '10';
}

async function repairVideoTitleAndMeta(token, videoId) {
  const getRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const getData = await getRes.json().catch(() => null);
  const vid = getData?.items?.[0];
  if (!vid?.snippet) return false;

  const snippet = {
    ...vid.snippet,
    title: sanitizeText(vid.snippet.title || '').slice(0, 96),
    description: sanitizeText(vid.snippet.description || ''),
    categoryId: inferCorrectCategoryId(vid.snippet),
    defaultLanguage: 'en',
    defaultAudioLanguage: 'en-US',
  };

  const putRes = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id: videoId, snippet }),
  });
  return putRes.ok;
}

/**
 * Self-Healing Engine:
 * 1) Refreshes live channel + daily per-video + geo/device/traffic analytics
 * 2) Retries any pending custom thumbnails queued by YouTube's daily limit
 * 3) Audits SEO hygiene (optional auto-repair of metadata/category/language/dashes)
 * 4) Recalculates data-driven Pillar Weights so Daily Autopilot leans into winners
 * 5) Generates or refreshes the AI Weekly Performance & Improvement Report
 * 6) Records actions in assets/self-heal-log.json
 */
export async function runSelfHeal({
  rootDir = import.meta.dirname,
  autoApplySeo = false,
  retryThumbnails = true,
  forceReport = false,
} = {}) {
  console.log('\n[Self-Healer] Starting autonomous channel health & optimization pass...');
  const actions = [];

  // 1. Live analytics snapshot
  let snapshot = await collectChannelSnapshot(rootDir);
  actions.push(
    `Synced live analytics (${snapshot.videos.length} videos, ${snapshot.channel.watchHours365d}h 365d watch time)`
  );

  // 2. Retry pending thumbnails if any remain
  let thumbOutcome = { uploadedNow: 0, remainingCount: snapshot.thumbnailsStatus.pendingCount };
  if (retryThumbnails && snapshot.thumbnailsStatus.pendingCount > 0) {
    thumbOutcome = await uploadRemainingThumbnails(rootDir);
    if (thumbOutcome.uploadedNow > 0) {
      actions.push(`Uploaded ${thumbOutcome.uploadedNow} queued custom thumbnail(s)`);
      snapshot = await collectChannelSnapshot(rootDir);
    } else if (thumbOutcome.rateLimited) {
      actions.push(
        `Thumbnails check: ${thumbOutcome.remainingCount} waiting for YouTube daily upload cooldown`
      );
    }
  } else {
    actions.push(`Thumbnails healthy (${snapshot.thumbnailsStatus.liveCount} custom thumbnails live)`);
  }

  // 3. SEO hygiene audit (+ optional safe metadata repair)
  const publicVideos = snapshot.videos.filter((v) => v.privacyStatus === 'public');
  const metadataIssues = publicVideos.filter((v) =>
    v.seoIssues.some((iss) => !/thumbnail queued/i.test(iss))
  );
  let repairedCount = 0;

  if (autoApplySeo && metadataIssues.length > 0) {
    const token = await getAuthorizedAccessToken();
    for (const v of metadataIssues) {
      const ok = await repairVideoTitleAndMeta(token, v.id).catch(() => false);
      if (ok) repairedCount += 1;
    }
    if (repairedCount > 0) {
      actions.push(`Auto-repaired metadata/hygiene on ${repairedCount} video(s)`);
      snapshot = await collectChannelSnapshot(rootDir);
    }
  } else {
    actions.push(
      metadataIssues.length === 0
        ? `SEO hygiene clean (0 metadata/em-dash issues across ${publicVideos.length} public videos)`
        : `Found ${metadataIssues.length} video(s) with minor SEO issues ready for review`
    );
  }

  // 4. Recompute data-driven pillar performance weights
  const pillarWeights = await computePillarWeights(rootDir, snapshot);
  actions.push(`Updated pillar weights (top performer: ${pillarWeights.topPillar})`);

  // 5. Generate/refresh Weekly AI Report if forced, missing, or older than 24h
  const latestReportPath = path.join(rootDir, 'assets', 'reports', 'weekly-latest.json');
  let shouldGenerateReport = forceReport || !fsSync.existsSync(latestReportPath);
  if (!shouldGenerateReport) {
    try {
      const st = await fs.stat(latestReportPath);
      if (Date.now() - st.mtimeMs > 24 * 3600 * 1000) shouldGenerateReport = true;
    } catch {
      shouldGenerateReport = true;
    }
  }

  let weeklyReport = null;
  if (shouldGenerateReport) {
    weeklyReport = await generateWeeklyReport(rootDir, snapshot);
    actions.push(
      `Generated Weekly Report (${weeklyReport.plannerMode}, health score ${weeklyReport.channelHealthScore}/100)`
    );
  } else {
    weeklyReport = JSON.parse(await fs.readFile(latestReportPath, 'utf8'));
    actions.push(`Verified fresh Weekly Report (${weeklyReport.weekLabel})`);
  }

  // 6. Append to assets/self-heal-log.json
  const logPath = path.join(rootDir, 'assets', 'self-heal-log.json');
  let history = [];
  if (fsSync.existsSync(logPath)) {
    try {
      const parsed = JSON.parse(await fs.readFile(logPath, 'utf8'));
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      history = [];
    }
  }

  const entry = {
    ranAtUtc: new Date().toISOString(),
    healthScore: weeklyReport.channelHealthScore,
    topPillar: pillarWeights.topPillar,
    thumbnailsUploadedNow: thumbOutcome.uploadedNow || 0,
    thumbnailsPending: thumbOutcome.remainingCount || 0,
    repairedVideos: repairedCount,
    actions,
  };
  const updatedLog = [entry, ...history].slice(0, 50);
  await fs.writeFile(logPath, JSON.stringify(updatedLog, null, 2) + '\n', 'utf8');

  console.log('[Self-Healer] Complete:');
  for (const a of actions) console.log(`  - ${a}`);

  return { entry, snapshot, weeklyReport, pillarWeights };
}
