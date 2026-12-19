import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { isVideoInTitleCooldown, loadAppliedActions, recordTitleAction } from './action-tracker.mjs';
import { appendActivity } from './activity-logger.mjs';
import { inspectRealRankingBlockers } from './ranking-diagnostics.mjs';
import { runStage1Research } from './stage1-research.mjs';
import { runStage2SeoPlan } from './stage2-seo-planner.mjs';
import { slugify } from './sanitizer.mjs';
import { AUTO_VOICE_ROTATION, VOICE_SHORTS_TRACKS } from './voice-shorts-catalog.mjs';

export const LONG_FORM_COMFORT_POOL = [
  { day: 1, label: 'Rain on Window & Soft Piano for Emotional Healing', topic: 'gentle rain on window and soft piano for deep sleep and emotional healing' },
  { day: 2, label: 'Midnight Rain & Warm Piano for Heavy Heart', topic: 'late night soft piano rain sounds to calm a heavy heart and sleep' },
  { day: 3, label: 'Peaceful Rain Piano for Grief & Rest', topic: 'peaceful midnight rain and warm piano for grief comfort and rest' },
  { day: 4, label: 'Rain Sounds to Calm Overthinking Tonight', topic: 'healing ambient rain and piano music for overthinking and deep sleep' },
  { day: 5, label: 'Dark Screen Cozy Rain for Crying & Sleep', topic: 'dark screen rain on window soft piano for emotional relief and sleep' },
  { day: 6, label: 'Soothing Felt Piano in Quiet Evening Rain', topic: 'soft felt piano with gentle rain sounds for stress relief and sleep' },
  { day: 7, label: 'Warm Candlelight Rain Ambience for Peace', topic: 'cozy rain sounds soft piano candlelight calm deep sleep music' },
  { day: 8, label: 'Overnight Healing Piano for Broken Heart', topic: 'relaxing night rain and soft piano music for healing a broken heart' },
  { day: 9, label: 'Slow Breathing Rain & Ambient Chords', topic: 'slow gentle rain and soft ambient piano music for bedtime calm' },
  { day: 10, label: 'Quiet Storm & Warm Piano Sleep Mix', topic: 'distant soft thunder and warm piano rain music for deep sleep' },
  { day: 11, label: 'Early Morning Rain for Peaceful Mind', topic: 'gentle morning rain sounds and soft acoustic piano for calm focus' },
  { day: 12, label: 'Letting Go Night Rain & Piano', topic: 'calming night rain sounds and warm piano music to unwind and rest' },
  { day: 13, label: 'Insomnia Relief Gentle Rain & Piano', topic: 'insomnia relief soft piano and steady rain sounds dark screen sleep' },
  { day: 14, label: 'Faithful Peace Evening Rain & Keys', topic: 'peaceful evening rain with gentle piano keys for deep sleep calm' },
];

const EMPTY_LEARNING = () => ({
  version: 1,
  updatedAtUtc: null,
  lastWeeklyUpgradeUtc: null,
  winningSignals: {
    bestShortDurationSec: 48,
    bestVoice: 'Sulafat',
    bestShortTopicCluster: 'Heartbreak & Emotional Comfort',
    bestLongTopicCluster: 'Rain Sounds & Soft Piano Sleep',
    topDiscoveredKeywords: [],
  },
  rankingDiagnostics: [],
  experiments: [],
  publishedTopicHistory: [],
  dailyJournal: [],
  weeklyEvolution: [],
  nextPlannedPair: null,
});

export async function loadAutonomousLearning(rootDir) {
  const filePath = path.join(rootDir, 'assets', 'autonomous-learning.json');
  if (!fsSync.existsSync(filePath)) return EMPTY_LEARNING();
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
    return {
      ...EMPTY_LEARNING(),
      ...parsed,
      winningSignals: { ...EMPTY_LEARNING().winningSignals, ...(parsed?.winningSignals || {}) },
      rankingDiagnostics: Array.isArray(parsed?.rankingDiagnostics) ? parsed.rankingDiagnostics : [],
      experiments: Array.isArray(parsed?.experiments) ? parsed.experiments : [],
      publishedTopicHistory: Array.isArray(parsed?.publishedTopicHistory) ? parsed.publishedTopicHistory : [],
      dailyJournal: Array.isArray(parsed?.dailyJournal) ? parsed.dailyJournal : [],
      weeklyEvolution: Array.isArray(parsed?.weeklyEvolution) ? parsed.weeklyEvolution : [],
    };
  } catch {
    return EMPTY_LEARNING();
  }
}

export async function recordPublishedTopic(rootDir, entry = {}) {
  if (!entry?.topic) return null;
  const learning = await loadAutonomousLearning(rootDir);
  const item = {
    format: entry.format === 'long' ? 'long' : 'short',
    topic: String(entry.topic),
    dayLabel: String(entry.dayLabel || ''),
    videoId: entry.videoId || null,
    jobSlug: entry.jobSlug || null,
    publishedAtUtc: entry.publishedAtUtc || new Date().toISOString(),
  };
  learning.publishedTopicHistory = [
    item,
    ...learning.publishedTopicHistory.filter(
      (p) => !(p.jobSlug && item.jobSlug && p.jobSlug === item.jobSlug) && !(p.videoId && item.videoId && p.videoId === item.videoId)
    ),
  ].slice(0, 80);
  await saveAutonomousLearning(rootDir, learning);
  return item;
}

async function saveAutonomousLearning(rootDir, state) {
  const filePath = path.join(rootDir, 'assets', 'autonomous-learning.json');
  const tmpPath = `${filePath}.tmp`;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, filePath);
  return state;
}

function readOptionalArr(fullPath) {
  try {
    if (!fsSync.existsSync(fullPath)) return [];
    const parsed = JSON.parse(fsSync.readFileSync(fullPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function evaluateExperiments(learning, snapshot) {
  const vidMap = new Map((snapshot?.videos || []).map((v) => [v.id, v]));
  for (const exp of learning.experiments) {
    const cur = vidMap.get(exp.videoId);
    if (!cur) continue;
    const latestViews = Number(cur.viewsTotal || 0);
    const baseline = Number(exp.baselineViews || 0);
    exp.latestViews = latestViews;
    exp.viewsLift = latestViews - baseline;
    exp.latestRetention = Number(cur.avgViewPercentage || 0);
    exp.checkedAtUtc = new Date().toISOString();
    const ageDays = (Date.now() - Date.parse(exp.appliedAtUtc || '')) / 86_400_000;
    if (exp.viewsLift >= 20 || (baseline === 0 && latestViews >= 15)) {
      exp.status = 'winner';
    } else if (ageDays >= 14 && exp.viewsLift <= 2) {
      exp.status = 'neutral';
    } else {
      exp.status = 'monitoring';
    }
  }
}

function computeWinningSignals(snapshot, cloudJobs, existingSignals, discoveredKeywords) {
  const publicVideos = (snapshot?.videos || []).filter((v) => v.privacyStatus === 'public');
  const shorts = publicVideos.filter((v) => v.durationSeconds > 0 && v.durationSeconds <= 180);
  const longs = publicVideos.filter((v) => v.durationSeconds > 180);

  // Measure Short performance by bucket: compact (<=32s) vs medium (33-60s) vs longShort (>60s)
  const buckets = {
    compact: shorts.filter((v) => v.durationSeconds <= 32),
    medium: shorts.filter((v) => v.durationSeconds > 32 && v.durationSeconds <= 60),
    longShort: shorts.filter((v) => v.durationSeconds > 60),
  };
  const avgBucketViews = (arr) =>
    arr.length ? arr.reduce((s, v) => s + Number(v.views28 || v.viewsTotal || 0), 0) / arr.length : 0;

  let bestShortDurationSec = 48;
  if (buckets.medium.length >= 2 && avgBucketViews(buckets.medium) > avgBucketViews(buckets.compact) * 1.1) {
    bestShortDurationSec = 52;
  }

  // Pick top performing female voice across guided voice jobs matched against live views
  const vidMap = new Map(publicVideos.map((v) => [v.id, v]));
  const voiceStats = new Map();
  for (const job of cloudJobs) {
    if (!job?.voiceName || !job?.youtubeUrl) continue;
    const vidId = String(job.youtubeUrl).split('/').pop();
    const live = vidMap.get(vidId);
    if (!live) continue;
    const prev = voiceStats.get(job.voiceName) || { sumScore: 0, count: 0 };
    prev.sumScore += Number(live.viewsTotal || 0) + Number(live.avgViewPercentage || 0) * 0.5;
    prev.count += 1;
    voiceStats.set(job.voiceName, prev);
  }
  let bestVoice = existingSignals?.bestVoice || 'Sulafat';
  if (voiceStats.size > 0) {
    const rankedVoices = [...voiceStats.entries()]
      .map(([name, st]) => ({ name, avg: st.sumScore / st.count }))
      .sort((a, b) => b.avg - a.avg);
    if (rankedVoices[0] && AUTO_VOICE_ROTATION.includes(rankedVoices[0].name)) {
      bestVoice = rankedVoices[0].name;
    }
  }

  // Top performing long-form cluster
  const sortedLongs = [...longs].sort((a, b) => Number(b.viewsTotal || 0) - Number(a.viewsTotal || 0));
  const bestLongTitle = sortedLongs[0]?.title || '';
  const bestLongTopicCluster = /\brain|sleep\b/i.test(bestLongTitle)
    ? 'Rain Sounds & Soft Piano Sleep'
    : sortedLongs[0]?.pillar
    ? `Scenic ${sortedLongs[0].pillar} Relaxation`
    : 'Rain Sounds & Soft Piano Sleep';

  return {
    bestShortDurationSec,
    bestVoice,
    bestShortTopicCluster: 'Heartbreak & Emotional Comfort (20-26s Loop)',
    bestLongTopicCluster,
    topDiscoveredKeywords: (discoveredKeywords || []).slice(0, 14),
    computedAtUtc: new Date().toISOString(),
  };
}

async function autoUpgradeStalledVideoSeo({ rootDir, video, format }) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-heal-seo-'));
  try {
    const cleanSeedTopic = String(video.title || '')
      .replace(/#shorts/gi, '')
      .replace(/\|.*$/, '')
      .trim() || 'emotional healing sleep calm';

    const research = await runStage1Research({
      topic: cleanSeedTopic,
      format,
      jobDir: workDir,
    });
    const seoPlan = await runStage2SeoPlan({
      topic: cleanSeedTopic,
      format,
      durationSeconds: Math.max(20, Number(video.durationSeconds || (format === 'short' ? 24 : 1800))),
      voiceMode: video.categoryId === '22' ? 'guided' : 'none',
      research,
      jobDir: workDir,
    });

    const newTitle = sanitizeText(seoPlan.title).slice(0, 92);
    assertCleanCopy('autoUpgrade.title', newTitle);

    const token = await getAuthorizedAccessToken();
    const getRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(video.id)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const getData = await getRes.json().catch(() => null);
    const current = getData?.items?.[0];
    if (!current?.snippet) return null;

    const mergedTags = [];
    const seen = new Set();
    let tagWeight = 0;
    for (const raw of [...(seoPlan.tags || []), ...(current.snippet.tags || [])]) {
      const clean = sanitizeText(String(raw)).replace(/[<>#]/g, '').trim();
      const k = clean.toLowerCase();
      if (!clean || clean.length < 2 || seen.has(k)) continue;
      const itemCost = (/\s/.test(clean) ? clean.length + 2 : clean.length) + (mergedTags.length > 0 ? 1 : 0);
      if (tagWeight + itemCost > 480) continue;
      seen.add(k);
      mergedTags.push(clean);
      tagWeight += itemCost;
      if (mergedTags.length >= 22) break;
    }

    const putRes = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: video.id,
        snippet: {
          ...current.snippet,
          title: newTitle,
          tags: mergedTags,
        },
      }),
    });
    if (!putRes.ok) return null;

    await recordTitleAction(rootDir, {
      videoId: video.id,
      appliedTitle: newTitle,
      status: 'applied',
      cooldownDays: 14,
    });

    return {
      videoId: video.id,
      oldTitle: video.title,
      newTitle,
      tagsCount: mergedTags.length,
      topKeywords: (research.rankingKeywords || []).slice(0, 5).map((k) => k.keyword),
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

function normalizeTopicTokens(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !['with', 'your', 'that', 'this', 'from', 'soft', 'gentle', 'music', 'deep', 'sleep'].includes(w));
}

function isTopicRecentlyUsed(candidateTopic, candidateLabel, recentStrings, recentSlugHints) {
  const tLow = String(candidateTopic || '').toLowerCase();
  const lLow = String(candidateLabel || '').toLowerCase();
  if (recentStrings.has(tLow) || (lLow && recentStrings.has(lLow))) return true;
  const slugHint = slugify(tLow).slice(0, 20);
  if (slugHint && recentSlugHints.some((s) => s.includes(slugHint))) return true;

  const candTokens = normalizeTopicTokens(`${candidateTopic} ${candidateLabel}`);
  if (candTokens.length >= 3) {
    for (const prev of recentStrings) {
      const prevTokens = new Set(normalizeTopicTokens(prev));
      const overlap = candTokens.filter((tok) => prevTokens.has(tok)).length;
      if (overlap >= Math.min(4, Math.ceil(candTokens.length * 0.65))) return true;
    }
  }
  return false;
}

export function pickNextDailyPair(learning, winningSignals, { cloudJobs = [], snapshot = null } = {}) {
  const recentShortStrings = new Set();
  const recentLongStrings = new Set();
  const recentShortSlugs = [];
  const recentLongSlugs = [];

  for (const h of (learning.publishedTopicHistory || []).filter((x) => x.format === 'short').slice(0, 14)) {
    if (h.topic) recentShortStrings.add(String(h.topic).toLowerCase());
    if (h.dayLabel) recentShortStrings.add(String(h.dayLabel).toLowerCase());
    if (h.jobSlug) recentShortSlugs.push(String(h.jobSlug).toLowerCase());
  }
  for (const h of (learning.publishedTopicHistory || []).filter((x) => x.format === 'long').slice(0, 14)) {
    if (h.topic) recentLongStrings.add(String(h.topic).toLowerCase());
    if (h.dayLabel) recentLongStrings.add(String(h.dayLabel).toLowerCase());
    if (h.jobSlug) recentLongSlugs.push(String(h.jobSlug).toLowerCase());
  }

  for (const d of (learning.dailyJournal || []).slice(0, 14)) {
    if (d.shortTopic) recentShortStrings.add(String(d.shortTopic).toLowerCase());
    if (d.longTopic) recentLongStrings.add(String(d.longTopic).toLowerCase());
  }

  for (const job of (Array.isArray(cloudJobs) ? cloudJobs : []).slice(0, 20)) {
    if (job.format === 'short') {
      if (job.title) recentShortStrings.add(String(job.title).toLowerCase());
      if (job.jobSlug) recentShortSlugs.push(String(job.jobSlug).toLowerCase());
    } else if (job.format === 'long') {
      if (job.title) recentLongStrings.add(String(job.title).toLowerCase());
      if (job.jobSlug) recentLongSlugs.push(String(job.jobSlug).toLowerCase());
    }
  }

  const twoWeeksAgoMs = Date.now() - 14 * 86_400_000;
  for (const v of snapshot?.videos || []) {
    const pubMs = Date.parse(v.publishedAt || '');
    if (!Number.isFinite(pubMs) || pubMs < twoWeeksAgoMs) continue;
    const isShort = Number(v.durationSeconds || 0) > 0 && Number(v.durationSeconds || 0) <= 180;
    if (v.title) {
      if (isShort) recentShortStrings.add(String(v.title).toLowerCase());
      else recentLongStrings.add(String(v.title).toLowerCase());
    }
  }

  const seenShortTopics = new Set();
  const shortPool = [
    ...VOICE_SHORTS_TRACKS['heartbreak-women'].topics,
    ...VOICE_SHORTS_TRACKS['all-emotional-calm'].topics,
  ].filter((it) => {
    const key = String(it.topic || '').toLowerCase();
    if (!key || seenShortTopics.has(key)) return false;
    seenShortTopics.add(key);
    return true;
  });
  const shortIdx = shortPool.findIndex(
    (it) => !isTopicRecentlyUsed(it.topic, it.label, recentShortStrings, recentShortSlugs)
  );
  const pickedShort =
    shortPool[shortIdx >= 0 ? shortIdx : (learning.publishedTopicHistory?.length || learning.dailyJournal.length) % shortPool.length];

  const longIdx = LONG_FORM_COMFORT_POOL.findIndex(
    (it) => !isTopicRecentlyUsed(it.topic, it.label, recentLongStrings, recentLongSlugs)
  );
  const pickedLong =
    LONG_FORM_COMFORT_POOL[longIdx >= 0 ? longIdx : (learning.publishedTopicHistory?.length || learning.dailyJournal.length) % LONG_FORM_COMFORT_POOL.length];

  return {
    short: {
      dayLabel: pickedShort.label,
      topic: pickedShort.topic,
      voiceName: winningSignals.bestVoice || 'Sulafat',
      duration: Math.max(45, winningSignals.bestShortDurationSec || 48),
      clips: 5,
      reason: `Deep 48s healing arc aligned to direct 1-on-1 emotional comfort (voice=${winningSignals.bestVoice})`,
    },
    long: {
      dayLabel: pickedLong.label,
      topic: pickedLong.topic,
      duration: 3600,
      clips: 6,
      reason: `1-hour ${winningSignals.bestLongTopicCluster} session with deep spoken presence intro for faster 4,000 watch hours`,
    },
  };
}

/**
 * Autonomous Learning & Ranking Diagnostics Brain:
 * 1) Evaluates past SEO A/B title/tag experiments
 * 2) Learns winning duration, voice & topic signals from real channel performance
 * 3) Diagnoses why stalled videos are not ranking
 * 4) Safely upgrades up to `maxDailyAutoFixes` stalled videos using fresh YouTube Suggest keywords
 * 5) Selects the optimal next (Short + Long-Form) pair and records daily & weekly evolution
 */
export async function runAutonomousLearningCycle({
  rootDir,
  snapshot,
  autoHealUnderperformers = true,
  maxDailyAutoFixes = 2,
  shortDurationOverride = null,
  longDurationOverride = null,
  recordDailyTopics = false,
} = {}) {
  console.log('\n[Strategy Brain] Running autonomous ranking analysis, self-healing & keyword discovery...');
  const learning = await loadAutonomousLearning(rootDir);
  const actionsTaken = [];

  // 1. Evaluate previous A/B experiments
  evaluateExperiments(learning, snapshot);

  // 2. Discover fresh YouTube Suggest keywords cleanly into temp dir
  const kwDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-kw-scan-'));
  let discoveredKeywords = [];
  try {
    const shortScan = await runStage1Research({
      topic: 'healing words for women hurt by husband betrayal',
      format: 'short',
      jobDir: kwDir,
    }).catch(() => null);
    const longScan = await runStage1Research({
      topic: 'gentle rain on window soft piano sleep',
      format: 'long',
      jobDir: kwDir,
    }).catch(() => null);

    discoveredKeywords = [
      ...((shortScan?.rankingKeywords || []).slice(0, 7).map((k) => k.keyword)),
      ...((longScan?.rankingKeywords || []).slice(0, 7).map((k) => k.keyword)),
    ];
    actionsTaken.push(`Mined ${discoveredKeywords.length} live YouTube Suggest ranking keywords`);
    if (discoveredKeywords.length > 0) {
      await appendActivity(rootDir, {
        type: 'keyword_mining',
        status: 'ok',
        title: `Mined ${discoveredKeywords.length} live YouTube Suggest keywords`,
        summary: `Top targets: ${discoveredKeywords.slice(0, 5).join(', ')}`,
      }).catch(() => {});
    }
  } finally {
    await fs.rm(kwDir, { recursive: true, force: true }).catch(() => {});
  }

  // 3. Compute adaptive winning signals
  const cloudJobs = readOptionalArr(path.join(rootDir, 'assets', 'recent-cloud-jobs.json'));
  const winningSignals = computeWinningSignals(snapshot, cloudJobs, learning.winningSignals, discoveredKeywords);
  learning.winningSignals = winningSignals;
  actionsTaken.push(
    `Learned winning Short target=${winningSignals.bestShortDurationSec}s, top voice=${winningSignals.bestVoice}`
  );

  // 4. Measure real ranking blockers via YouTube Data API, Analytics API, Live Search Top-25 & Suggest
  const ytToken = await getAuthorizedAccessToken().catch(() => null);
  const diagnostics = await inspectRealRankingBlockers({
    snapshot,
    token: ytToken,
    maxVideos: 8,
  });
  learning.rankingDiagnostics = diagnostics;
  actionsTaken.push(`Measured real ranking blockers across ${diagnostics.length} audited video(s)`);
  await appendActivity(rootDir, {
    type: 'ranking_audit',
    status: 'ok',
    title: `Audited ${diagnostics.length} video(s) with Live Search & Analytics`,
    summary: diagnostics[0]
      ? `Top blocker (${diagnostics[0].videoId}): ${diagnostics[0].blockers?.[0] || diagnostics[0].whyNotRanking}`
      : 'No severe ranking blockers detected across top audited videos',
    meta: { auditedCount: diagnostics.length, hasYouTubeToken: Boolean(ytToken) },
  }).catch(() => {});

  // 5. Auto-upgrade up to `maxDailyAutoFixes` stalled videos respecting 14-day cooldown
  if (autoHealUnderperformers && diagnostics.length > 0) {
    const applied = await loadAppliedActions(rootDir);
    const vidMap = new Map((snapshot?.videos || []).map((v) => [v.id, v]));
    let fixedNow = 0;

    for (const diag of diagnostics) {
      if (fixedNow >= maxDailyAutoFixes) break;
      const vid = vidMap.get(diag.videoId);
      if (!vid || vid.durationSeconds === 0) continue;
      if (isVideoInTitleCooldown(applied, vid.id)) continue;

      const format = vid.durationSeconds <= 180 ? 'short' : 'long';
      const upgraded = await autoUpgradeStalledVideoSeo({ rootDir, video: vid, format }).catch(() => null);
      if (upgraded) {
        diag.autoFixed = true;
        fixedNow += 1;
        learning.experiments.unshift({
          ...upgraded,
          appliedAtUtc: new Date().toISOString(),
          baselineViews: Number(vid.viewsTotal || 0),
          latestViews: Number(vid.viewsTotal || 0),
          viewsLift: 0,
          status: 'monitoring',
        });
        learning.experiments = learning.experiments.slice(0, 30);
        actionsTaken.push(`Auto-upgraded SEO title & ${upgraded.tagsCount} tags on ${vid.id} ("${upgraded.newTitle}")`);
        await appendActivity(rootDir, {
          type: 'seo_upgrade',
          status: 'ok',
          title: `Upgraded SEO title & ${upgraded.tagsCount} tags`,
          summary: `"${upgraded.oldTitle}" -> "${upgraded.newTitle}"`,
          videoId: vid.id,
          meta: { topKeywords: upgraded.topKeywords, blockerFixed: diag.blockers?.[0] || null },
        }).catch(() => {});
      }
    }
  }

  // 6. Plan optimal daily pair (1 Short + 1 Long-Form) excluding already-published topics
  const plannedPair = pickNextDailyPair(learning, winningSignals, { cloudJobs, snapshot });
  if (shortDurationOverride) plannedPair.short.duration = Number(shortDurationOverride);
  if (longDurationOverride) plannedPair.long.duration = Number(longDurationOverride);
  learning.nextPlannedPair = plannedPair;

  // 7. Record daily journal entry without overwriting published topics during learn-only runs
  const todayKey = new Date().toISOString().slice(0, 10);
  const existingToday = learning.dailyJournal.find((d) => d.date === todayKey) || null;
  const dailyEntry = {
    date: todayKey,
    ranAtUtc: new Date().toISOString(),
    views28d: Number(snapshot?.channel?.last28d?.views || snapshot?.channel?.last30d?.views || 0),
    watchHours365d: Number(snapshot?.channel?.watchHours365d || 0),
    subscribers: Number(snapshot?.channel?.subscribers || 0),
    shortTopic: recordDailyTopics ? plannedPair.short.topic : existingToday?.shortTopic || null,
    longTopic: recordDailyTopics ? plannedPair.long.topic : existingToday?.longTopic || null,
    discoveredKeywords: discoveredKeywords.slice(0, 8),
    actionsTaken,
  };
  learning.dailyJournal = [
    dailyEntry,
    ...learning.dailyJournal.filter((d) => d.date !== todayKey),
  ].slice(0, 30);

  // 8. Record weekly evolution summary every 7 days (or first run)
  const lastWeeklyMs = Date.parse(learning.lastWeeklyUpgradeUtc || '');
  if (!Number.isFinite(lastWeeklyMs) || Date.now() - lastWeeklyMs >= 7 * 86_400_000) {
    const prevWeekly = learning.weeklyEvolution[0] || null;
    const curViews30 = Number(snapshot?.channel?.last30d?.views || 0);
    const curWatch365 = Number(snapshot?.channel?.watchHours365d || 0);
    const winnersCount = learning.experiments.filter((e) => e.status === 'winner').length;
    learning.weeklyEvolution.unshift({
      weekEnding: todayKey,
      recordedAtUtc: new Date().toISOString(),
      views30d: curViews30,
      watchHours365d: curWatch365,
      viewsDeltaVsPrevWeek: prevWeekly ? curViews30 - Number(prevWeekly.views30d || 0) : curViews30,
      watchHoursDelta: prevWeekly ? Number((curWatch365 - Number(prevWeekly.watchHours365d || 0)).toFixed(2)) : curWatch365,
      winningExperiments: winnersCount,
      winningSignalsSnapshot: winningSignals,
      nextWeekFocus: `Double down on ${winningSignals.bestShortDurationSec}s ${winningSignals.bestVoice} Voice Shorts + 30m ${winningSignals.bestLongTopicCluster}`,
    });
    learning.weeklyEvolution = learning.weeklyEvolution.slice(0, 12);
    learning.lastWeeklyUpgradeUtc = new Date().toISOString();
    actionsTaken.push(`Recorded weekly strategy evolution (${todayKey})`);
  }

  learning.updatedAtUtc = new Date().toISOString();
  await saveAutonomousLearning(rootDir, learning);

  console.log('[Strategy Brain] Complete:');
  for (const a of actionsTaken) console.log(`  - ${a}`);

  return { learning, plannedPair, actionsTaken };
}
