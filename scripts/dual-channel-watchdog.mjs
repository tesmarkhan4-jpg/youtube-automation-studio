import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from '../lib/env.mjs';
import { getAuthorizedAccessToken, getMyChannel, youtubeApi } from '../youtube-client.mjs';
import { getDataRoot, readCloudJson, writeCloudJson } from '../lib/cloud-state.mjs';
import { appendActivity } from '../lib/activity-logger.mjs';
import { CH2_PSYCHOLOGY_TOPICS } from '../lib/ch2-psychology-catalog.mjs';
import { huntNicheTrendOutliers } from '../lib/trend-outlier-hunter.mjs';
import { sanitizeText } from '../lib/sanitizer.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const REPORT_REL = 'assets/watchdog-report.json';

function parseIsoDur(iso) {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

function inferCh1Category(snippet = {}) {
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
  return snippet.categoryId === '22' || isSpokenVoice ? '22' : snippet.categoryId || '10';
}

async function fetchRecentVideosWithAnalytics(channelKey, maxItems = 25) {
  const chs = await getMyChannel(channelKey);
  const ch = chs[0];
  if (!ch) throw new Error(`No YouTube channel found for ${channelKey}`);

  const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsId) return { channel: ch, videos: [] };

  const pl = await youtubeApi(
    `playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsId)}&maxResults=${Math.min(50, maxItems)}`,
    {},
    channelKey
  );
  const ids = (pl?.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return { channel: ch, videos: [] };

  const vidsRes = await youtubeApi(
    `videos?part=snippet,contentDetails,statistics,status&id=${ids.join(',')}`,
    {},
    channelKey
  );
  const vids = (vidsRes?.items || []).sort(
    (a, b) => Date.parse(b.snippet?.publishedAt || 0) - Date.parse(a.snippet?.publishedAt || 0)
  );

  // Pull 14-day per-video analytics (non-fatal if quota/lag)
  const aMap = new Map();
  try {
    const token = await getAuthorizedAccessToken(channelKey);
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    const aRes = await fetch(
      `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${startDate}&endDate=${endDate}&metrics=views,averageViewDuration,averageViewPercentage,subscribersGained&dimensions=video&sort=-views&maxResults=50`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) }
    );
    if (aRes.ok) {
      const aData = await aRes.json().catch(() => null);
      for (const r of aData?.rows || []) {
        aMap.set(r[0], {
          aViews: Number(r[1] || 0),
          avgDur: Number(r[2] || 0),
          avgPct: Number(r[3] || 0),
          subsGained: Number(r[4] || 0),
        });
      }
    }
  } catch {
    // Analytics lag or unavailable is non-fatal
  }

  return {
    channel: ch,
    videos: vids.map((v) => {
      const a = aMap.get(v.id) || {};
      return {
        id: v.id,
        title: v.snippet?.title || '',
        description: v.snippet?.description || '',
        tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags : [],
        categoryId: v.snippet?.categoryId || '',
        defaultLanguage: v.snippet?.defaultLanguage || 'en',
        defaultAudioLanguage: v.snippet?.defaultAudioLanguage || 'en-US',
        publishedAt: v.snippet?.publishedAt || '',
        pubHourUtc: v.snippet?.publishedAt ? new Date(v.snippet.publishedAt).getUTCHours() : null,
        privacyStatus: v.status?.privacyStatus || 'public',
        publishAt: v.status?.publishAt || null,
        durSec: parseIsoDur(v.contentDetails?.duration),
        views: Number(v.statistics?.viewCount || 0),
        likes: Number(v.statistics?.likeCount || 0),
        comments: Number(v.statistics?.commentCount || 0),
        avgDur: a.avgDur ?? null,
        avgPct: a.avgPct ?? null,
        subsGained: a.subsGained ?? null,
      };
    }),
  };
}

async function patchVideoCategory(channelKey, video, targetCatId) {
  const snippet = {
    title: sanitizeText(video.title).slice(0, 96),
    description: sanitizeText(video.description),
    tags: video.tags,
    categoryId: String(targetCatId),
    defaultLanguage: video.defaultLanguage || 'en',
    defaultAudioLanguage: video.defaultAudioLanguage || 'en-US',
  };
  await youtubeApi(
    'videos?part=snippet',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: video.id, snippet }),
    },
    channelKey
  );
  return true;
}

function summarizeRecentShorts(videos, days = 7) {
  const cutoff = Date.now() - days * 86_400_000;
  const shorts = videos.filter(
    (v) =>
      v.privacyStatus === 'public' &&
      v.durSec > 0 &&
      v.durSec <= 90 &&
      Date.parse(v.publishedAt || 0) >= cutoff
  );
  const viewsArr = shorts.map((v) => v.views);
  const durArr = shorts.map((v) => v.durSec);
  const retArr = shorts.map((v) => v.avgPct).filter((x) => x !== null && x > 0);
  const avg = (a) => (a.length ? Number((a.reduce((s, n) => s + n, 0) / a.length).toFixed(1)) : 0);
  return {
    count: shorts.length,
    avgViews: avg(viewsArr),
    avgDurSec: avg(durArr),
    avgRetentionPct: retArr.length ? avg(retArr) : null,
    stalled: shorts.filter((v) => Date.now() - Date.parse(v.publishedAt || 0) > 48 * 3_600_000 && v.views < 15),
  };
}

async function auditChannel({ rootDir, channelKey, autoFix = true }) {
  const dataRoot = getDataRoot(rootDir);
  const result = {
    channelKey,
    title: channelKey === 'ch2' ? 'Quiet Signal' : 'Quiet Heart Healing',
    ok: true,
    subscribers: 0,
    totalViews: 0,
    recentShorts7d: null,
    categoryFixed: [],
    configFixes: [],
    stateFixes: [],
    stalledShorts: [],
    warnings: [],
    recommendations: [],
  };

  let fetched;
  try {
    fetched = await fetchRecentVideosWithAnalytics(channelKey, 28);
  } catch (err) {
    result.ok = false;
    result.warnings.push(`OAuth / API check failed: ${err.message}`);
    return result;
  }

  result.title = fetched.channel.snippet?.title || result.title;
  result.subscribers = Number(fetched.channel.statistics?.subscriberCount || 0);
  result.totalViews = Number(fetched.channel.statistics?.viewCount || 0);

  const videos = fetched.videos;
  const stats7d = summarizeRecentShorts(videos, 7);
  result.recentShorts7d = {
    count: stats7d.count,
    avgViews: stats7d.avgViews,
    avgDurSec: stats7d.avgDurSec,
    avgRetentionPct: stats7d.avgRetentionPct,
  };
  result.stalledShorts = stats7d.stalled.map((v) => ({
    id: v.id,
    title: v.title,
    durSec: v.durSec,
    views: v.views,
    avgPct: v.avgPct,
    pubHourUtc: v.pubHourUtc,
    categoryId: v.categoryId,
  }));

  // 1) Category integrity check & auto-fix
  for (const v of videos.slice(0, 22)) {
    if (v.privacyStatus !== 'public') continue;
    const desiredCat = channelKey === 'ch2' ? '27' : inferCh1Category(v);
    if (String(v.categoryId) !== String(desiredCat)) {
      if (autoFix) {
        try {
          await patchVideoCategory(channelKey, v, desiredCat);
          result.categoryFixed.push({ id: v.id, from: v.categoryId, to: desiredCat, title: v.title });
        } catch (err) {
          result.warnings.push(`Category fix failed on ${v.id}: ${err.message}`);
        }
      } else {
        result.categoryFixed.push({ id: v.id, from: v.categoryId, to: desiredCat, title: v.title, dryRun: true });
      }
    }
  }

  // 2) Config drift & retention auto-tuning + 3) State/episode duplicate prevention
  if (channelKey === 'ch1') {
    const cfg = (await readCloudJson(dataRoot, 'assets/autonomous-master.json', {}, { fallbackReadRoot: rootDir })) || {};
    let cfgDirty = false;
    if (Number(cfg.shortDuration || 26) > 30 && (stats7d.avgViews < 40 || (stats7d.avgRetentionPct !== null && stats7d.avgRetentionPct < 55))) {
      result.configFixes.push(`Reset Ch1 shortDuration from ${cfg.shortDuration}s -> 25s (low recent retention/views)`);
      cfg.shortDuration = 25;
      cfgDirty = true;
    } else if (
      stats7d.count >= 3 &&
      stats7d.avgRetentionPct !== null &&
      stats7d.avgRetentionPct < 50 &&
      Number(cfg.shortDuration || 26) > 23
    ) {
      const nextDur = Math.max(23, Number(cfg.shortDuration || 26) - 2);
      result.configFixes.push(`Tightened Ch1 shortDuration ${cfg.shortDuration}s -> ${nextDur}s (7d retention ${stats7d.avgRetentionPct}%)`);
      cfg.shortDuration = nextDur;
      cfgDirty = true;
    }
    if (cfg.privacy === 'scheduled' && stats7d.count >= 3 && stats7d.avgViews < 40) {
      result.configFixes.push('Switched Ch1 privacy from scheduled -> public (direct publish outperformed scheduled)');
      cfg.privacy = 'public';
      cfgDirty = true;
    }
    if (cfgDirty && autoFix) {
      await writeCloudJson(dataRoot, 'assets/autonomous-master.json', cfg, { syncToGist: false });
    }

    // Sync episodeCounters from live YouTube titles so duplicate Episode numbers never occur
    const learning = (await readCloudJson(dataRoot, 'assets/autonomous-learning.json', null, { fallbackReadRoot: rootDir })) || null;
    if (learning) {
      let maxStory = 0;
      let maxMed = 0;
      for (const v of videos) {
        const medM = v.title.match(/\bMeditation Episode\s+(\d+)\b/i);
        if (medM) maxMed = Math.max(maxMed, Number(medM[1] || 0));
        else {
          const epM = v.title.match(/\bEpisode\s+(\d+)\b/i);
          if (epM) maxStory = Math.max(maxStory, Number(epM[1] || 0));
        }
      }
      learning.episodeCounters = learning.episodeCounters || {};
      let lDirty = false;
      if (maxStory > Number(learning.episodeCounters.storyLong || 0)) {
        result.stateFixes.push(`Synced storyLong counter -> ${maxStory}`);
        learning.episodeCounters.storyLong = maxStory;
        lDirty = true;
      }
      if (maxMed > Number(learning.episodeCounters.meditationLong || 0)) {
        result.stateFixes.push(`Synced meditationLong counter -> ${maxMed}`);
        learning.episodeCounters.meditationLong = maxMed;
        lDirty = true;
      }
      if (lDirty && autoFix) {
        await writeCloudJson(dataRoot, 'assets/autonomous-learning.json', learning, { syncToGist: false });
      }
    }

    // Flag duplicate titles on live channel
    const seenTitleNorm = new Map();
    for (const v of videos.filter((x) => x.privacyStatus === 'public')) {
      const norm = v.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (seenTitleNorm.has(norm)) {
        result.warnings.push(`Duplicate title detected: "${v.title}" (${seenTitleNorm.get(norm)} & ${v.id})`);
      } else {
        seenTitleNorm.set(norm, v.id);
      }
    }
  } else {
    const cfg = (await readCloudJson(dataRoot, 'assets/ch2-config.json', {}, { fallbackReadRoot: rootDir })) || {};
    let cfgDirty = false;
    if (Number(cfg.shortDuration || 27) > 30) {
      result.configFixes.push(`Reset Ch2 shortDuration from ${cfg.shortDuration}s -> 27s (enforce loopable high-retention window)`);
      cfg.shortDuration = 27;
      cfgDirty = true;
    } else if (
      stats7d.count >= 3 &&
      stats7d.avgRetentionPct !== null &&
      stats7d.avgRetentionPct < 45 &&
      Number(cfg.shortDuration || 27) > 23
    ) {
      const nextDur = Math.max(23, Number(cfg.shortDuration || 27) - 2);
      result.configFixes.push(`Tightened Ch2 shortDuration ${cfg.shortDuration}s -> ${nextDur}s (7d retention ${stats7d.avgRetentionPct}%)`);
      cfg.shortDuration = nextDur;
      cfgDirty = true;
    }
    if (cfg.privacy === 'scheduled' && stats7d.count >= 3 && stats7d.avgViews < 35) {
      result.configFixes.push('Switched Ch2 privacy from scheduled -> public');
      cfg.privacy = 'public';
      cfgDirty = true;
    }
    if (cfgDirty && autoFix) {
      cfg.updatedAtUtc = new Date().toISOString();
      await writeCloudJson(dataRoot, 'assets/ch2-config.json', cfg, { syncToGist: false });
    }

    // Sync ch2-state usedTopicIds/usedLongTopicIds against live titles
    const ch2State = (await readCloudJson(dataRoot, 'assets/ch2-state.json', null, { fallbackReadRoot: rootDir })) || {
      usedTopicIds: [],
      usedLongTopicIds: [],
      publishedHistory: [],
    };
    const usedS = new Set(ch2State.usedTopicIds || []);
    const usedL = new Set(ch2State.usedLongTopicIds || []);
    let sDirty = false;
    for (const v of videos) {
      const vt = v.title.toLowerCase();
      for (const t of CH2_PSYCHOLOGY_TOPICS) {
        const keyWords = t.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter((w) => w.length >= 4).slice(0, 3);
        if (keyWords.length >= 2 && keyWords.every((w) => vt.includes(w))) {
          if (t.format === 'short' && !usedS.has(t.id)) {
            usedS.add(t.id);
            result.stateFixes.push(`Marked Ch2 Short topic "${t.id}" used (matched live video ${v.id})`);
            sDirty = true;
          } else if (t.format === 'long' && !usedL.has(t.id)) {
            usedL.add(t.id);
            result.stateFixes.push(`Marked Ch2 Long topic "${t.id}" used (matched live video ${v.id})`);
            sDirty = true;
          }
        }
      }
    }
    if (sDirty && autoFix) {
      ch2State.usedTopicIds = [...usedS];
      ch2State.usedLongTopicIds = [...usedL];
      ch2State.updatedAtUtc = new Date().toISOString();
      await writeCloudJson(dataRoot, 'assets/ch2-state.json', ch2State, { syncToGist: false });
    }

    if (result.subscribers >= 100 && !cfg.enableDailyLong) {
      result.recommendations.push('Quiet Signal crossed 100 subscribers! Safe to re-enable Long-Form psychology essays.');
    }
  }

  // 4) Live Niche Trend Outlier Hunter (100% original non-duplicate ideas)
  let trendSummary = null;
  try {
    trendSummary = await huntNicheTrendOutliers({ rootDir, channelKey, maxIdeas: 4 });
    result.trends = {
      queriesUsed: trendSummary.queriesUsed,
      outliersCount: trendSummary.outliersCount,
      addedIdeasCount: trendSummary.addedIdeasCount,
      topOutliers: (trendSummary.topOutliers || []).slice(0, 3).map((o) => ({
        title: o.title,
        outlierMultiplier: o.outlierMultiplier,
        views: o.views,
      })),
    };
  } catch (err) {
    result.warnings.push(`Trend hunter non-fatal skip: ${err.message}`);
  }

  // 5) Self-Thinking Reflection -> updates assets/self-thinking-playbook.json & auto-tunes Short duration
  try {
    const reflection = await runSelfThinkingReflection({
      rootDir,
      channelKey,
      videos,
      stats7d,
      outliers: trendSummary?.topOutliers || [],
    });
    if (reflection) {
      result.selfThinking = {
        diagnosis: reflection.diagnosis,
        recommendedDurationSec: reflection.recommendedDurationSec,
        scriptDirectivesCount: reflection.scriptDirectives.length,
      };
      if (autoFix && reflection.recommendedDurationSec) {
        if (channelKey === 'ch1') {
          const cfg = (await readCloudJson(dataRoot, 'assets/autonomous-master.json', {}, { fallbackReadRoot: rootDir })) || {};
          const clamped = Math.max(22, Math.min(28, Number(reflection.recommendedDurationSec)));
          if (Number(cfg.shortDuration) !== clamped) {
            result.configFixes.push(`Self-thinking tuned Ch1 shortDuration ${cfg.shortDuration}s -> ${clamped}s`);
            cfg.shortDuration = clamped;
            await writeCloudJson(dataRoot, 'assets/autonomous-master.json', cfg, { syncToGist: false });
          }
        } else {
          const cfg = (await readCloudJson(dataRoot, 'assets/ch2-config.json', {}, { fallbackReadRoot: rootDir })) || {};
          const clamped = Math.max(19, Math.min(26, Number(reflection.recommendedDurationSec)));
          if (Number(cfg.shortDuration) !== clamped) {
            result.configFixes.push(`Self-thinking tuned Ch2 shortDuration ${cfg.shortDuration}s -> ${clamped}s`);
            cfg.shortDuration = clamped;
            cfg.updatedAtUtc = new Date().toISOString();
            await writeCloudJson(dataRoot, 'assets/ch2-config.json', cfg, { syncToGist: false });
          }
        }
      }
    }
  } catch (err) {
    result.warnings.push(`Self-thinking reflection skip: ${err.message}`);
  }

  return result;
}

async function runSelfThinkingReflection({ rootDir, channelKey, videos, stats7d, outliers = [] }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const recentShorts = videos
    .filter((v) => v.privacyStatus === 'public' && v.durSec > 0 && v.durSec <= 90)
    .slice(0, 14);
  if (!recentShorts.length) return null;

  const sortedByViews = [...recentShorts].sort((a, b) => b.views - a.views);
  const top3 = sortedByViews.slice(0, 3).map((v) => `"${v.title}" (${v.durSec}s, ${v.views} views, ${v.likes} likes, ${v.subsGained ?? 0} subs, ret=${v.avgPct ?? 'n/a'}%)`);
  const bottom3 = sortedByViews.slice(-3).map((v) => `"${v.title}" (${v.durSec}s, ${v.views} views, ${v.likes} likes, ret=${v.avgPct ?? 'n/a'}%)`);
  const outlierLines = outliers.slice(0, 5).map((o) => `"${o.title}" (${o.outlierMultiplier}x, ${o.views} views, ${o.durSec}s)`);

  const chName = channelKey === 'ch2' ? 'Quiet Signal (Human Psychology & Life Wisdom)' : 'Quiet Heart Healing (Emotional Support & Healing for Women)';
  const durRange = channelKey === 'ch2' ? '19 to 26' : '22 to 28';

  const prompt = [
    `You are the autonomous self-thinking growth director for the YouTube channel "${chName}".`,
    `Analyze these REAL performance metrics from the last 14 days (7d avg=${stats7d.avgViews} views, avgDur=${stats7d.avgDurSec}s, avgRet=${stats7d.avgRetentionPct ?? 'n/a'}%):`,
    'TOP PERFORMING SHORTS:',
    ...top3.map((x) => `- ${x}`),
    'LOWEST PERFORMING SHORTS:',
    ...bottom3.map((x) => `- ${x}`),
    outlierLines.length ? 'LIVE NICHE BREAKOUT OUTLIERS:' : '',
    ...outlierLines.map((x) => `- ${x}`),
    '',
    'Write an honest, concrete, self-improving playbook to maximize completion rate, emotional resonance, shares, and subscribers WITHOUT copying any competitor.',
    `Choose recommendedDurationSec strictly as an integer between ${durRange}.`,
    'ZERO em-dashes, ZERO en-dashes, ZERO curly quotes, ZERO AI cliches (sanctuary, soundscape, tapestry, crafted to, designed to, melt away, tranquil).',
    'Return STRICT JSON only:',
    '{"diagnosis": "1-2 sentences", "winningPatterns": ["3 short items"], "avoidPatterns": ["2 short items"], "scriptDirectives": ["4 concrete writing rules applied to every future script"], "recommendedDurationSec": 21}',
  ].filter(Boolean).join('\n');

  const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
  let parsed = null;
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.45 },
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const rawText = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join('');
      if (!rawText) continue;
      parsed = JSON.parse(rawText);
      break;
    } catch {
      // try next model
    }
  }
  if (!parsed || !Array.isArray(parsed.scriptDirectives)) return null;

  const minD = channelKey === 'ch2' ? 19 : 22;
  const maxD = channelKey === 'ch2' ? 26 : 28;
  const recDur = Math.max(minD, Math.min(maxD, Math.round(Number(parsed.recommendedDurationSec || (channelKey === 'ch2' ? 20 : 24)))));

  const entry = {
    updatedAtUtc: new Date().toISOString(),
    diagnosis: sanitizeText(parsed.diagnosis || ''),
    winningPatterns: (parsed.winningPatterns || []).slice(0, 4).map((x) => sanitizeText(String(x))),
    avoidPatterns: (parsed.avoidPatterns || []).slice(0, 3).map((x) => sanitizeText(String(x))),
    scriptDirectives: (parsed.scriptDirectives || []).slice(0, 5).map((x) => sanitizeText(String(x))),
    recommendedDurationSec: recDur,
  };

  const dataRoot = getDataRoot(rootDir);
  const pbDoc = (await readCloudJson(dataRoot, 'assets/self-thinking-playbook.json', {}, { fallbackReadRoot: rootDir })) || {};
  pbDoc[channelKey] = entry;
  await writeCloudJson(dataRoot, 'assets/self-thinking-playbook.json', pbDoc, { syncToGist: false });
  return entry;
}

async function main() {
  const rootDir = path.resolve(import.meta.dirname, '..');
  loadEnv(rootDir);
  const autoFix = !process.argv.includes('--dry-run');

  console.log(`\n=== 48-Hour Dual-Channel Watchdog (autoFix=${autoFix}) ===`);
  const ch1 = await auditChannel({ rootDir, channelKey: 'ch1', autoFix });
  const ch2 = await auditChannel({ rootDir, channelKey: 'ch2', autoFix });

  const report = {
    checkedAtUtc: new Date().toISOString(),
    autoFix,
    channels: { ch1, ch2 },
    totals: {
      categoriesFixed: ch1.categoryFixed.length + ch2.categoryFixed.length,
      configFixes: ch1.configFixes.length + ch2.configFixes.length,
      stateFixes: ch1.stateFixes.length + ch2.stateFixes.length,
      stalledCount: ch1.stalledShorts.length + ch2.stalledShorts.length,
      warningsCount: ch1.warnings.length + ch2.warnings.length,
    },
  };

  const dataRoot = getDataRoot(rootDir);
  await fs.mkdir(path.join(dataRoot, 'assets'), { recursive: true });
  await writeCloudJson(dataRoot, REPORT_REL, report, { syncToGist: false });

  await appendActivity(rootDir, {
    type: 'watchdog_audit',
    status: ch1.ok && ch2.ok ? 'ok' : 'warning',
    title: `48h Watchdog: Fixed ${report.totals.categoriesFixed} categories, ${report.totals.configFixes} configs, ${report.totals.stateFixes} states`,
    summary: `Ch1 avg=${ch1.recentShorts7d?.avgViews ?? 0} views/${ch1.recentShorts7d?.avgDurSec ?? 0}s | Ch2 avg=${ch2.recentShorts7d?.avgViews ?? 0} views/${ch2.recentShorts7d?.avgDurSec ?? 0}s | Stalled=${report.totals.stalledCount}`,
  }).catch(() => {});

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(`[Watchdog] Fatal error: ${err.message}`);
  process.exit(1);
});
