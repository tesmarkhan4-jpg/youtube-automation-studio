import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const STOP_WORDS = new Set([
  'for', 'the', 'and', 'with', 'your', 'who', 'that', 'when', 'from', 'into', 'this',
  'are', 'was', 'were', 'been', 'you', 'her', 'his', 'him', 'she', 'make', 'words',
  'video', 'music', 'sounds', 'hours', 'hour', 'minutes', 'minute', 'seconds', 'second',
]);

export function extractSeedKeywords(topic, format = 'short') {
  const lower = String(topic || '').toLowerCase().trim();
  const words = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const seeds = [];
  const addSeed = (s) => {
    const clean = String(s || '').trim().toLowerCase();
    if (clean && !seeds.includes(clean)) seeds.push(clean);
  };

  if (words.length >= 2) addSeed(words.slice(0, 3).join(' '));
  if (words.length >= 3) addSeed(words.slice(0, 2).join(' '));
  if (words.length >= 4) addSeed(words.slice(1, 4).join(' '));

  const isPsych = /\b(psychology|body language|social intelligence|emotional control|quiet people|true intentions|read a room|human behavior|too available|confidence|boundaries)\b/.test(lower);
  if (isPsych) {
    addSeed('human psychology');
    addSeed('body language signs');
    addSeed('dark psychology facts');
    addSeed('social intelligence');
    addSeed('quiet confidence');
  } else if (/\b(betray|cheat|infidel|unfaith|husband|wife|heartbreak|broken heart|divorce)\b/.test(lower)) {
    addSeed('betrayal trauma healing');
    addSeed('cheating husband comfort');
    addSeed('healing after betrayal');
    addSeed('broken heart words');
    addSeed('self worth after cheating');
    addSeed('infidelity recovery');
  } else if (/\b(rain|piano|sleep|night|insomnia|heavy heart|overthink)\b/.test(lower)) {
    addSeed('rain sounds for sleeping');
    addSeed('soft piano rain');
    addSeed('sleep music rain');
    addSeed('calm overthinking at night');
  } else if (/\b(pain|relief|heal|calm|anxiety|stress|focus|yoga|meditat)\b/.test(lower)) {
    addSeed('emotional healing words');
    addSeed('calming voice anxiety');
    addSeed('stress relief music');
  }

  const baseModifiers = isPsych
    ? format === 'short'
      ? ['shorts', 'human behavior', 'mindset', 'psychology', 'explained']
      : ['psychology', 'explained', 'video essay', 'human behavior', 'deep dive']
    : format === 'short'
    ? ['shorts', 'healing', 'for women', 'at night', 'comfort']
    : ['1 hour', 'sleep', 'rain sounds', 'dark screen', 'stress relief'];

  const queries = [];
  const addQ = (q) => {
    const clean = String(q || '').trim();
    if (clean && !queries.includes(clean) && queries.length < 12) queries.push(clean);
  };

  for (const s of seeds) addQ(s);
  if (seeds[0]) {
    for (const m of baseModifiers) addQ(`${seeds[0]} ${m}`);
  }
  if (seeds[1]) {
    addQ(`${seeds[1]} ${baseModifiers[0]}`);
  }
  if (queries.length < 6 && lower) {
    addQ(lower.split(/\s+/).slice(0, 4).join(' '));
  }
  return queries.slice(0, 12);
}

function buildRankingKeywords({ autocompleteSuggestions, topRecurringTags, competitors }) {
  const scoreMap = new Map();
  const REGIONAL_LANG_RE = /\b(hindi|urdu|tamil|telugu|malayalam|bangla|bengali|marathi|punjabi|gujarati|arabic)\b/i;
  const bump = (raw, pts, source) => {
    const clean = String(raw || '').replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!clean || clean.length < 4 || clean.length > 62) return;
    if (REGIONAL_LANG_RE.test(clean)) return;
    const prev = scoreMap.get(clean) || { keyword: clean, score: 0, sources: new Set() };
    prev.score += pts;
    prev.sources.add(source);
    scoreMap.set(clean, prev);
  };

  autocompleteSuggestions.forEach((s, idx) => {
    const wc = String(s || '').trim().split(/\s+/).filter(Boolean).length;
    const longTailBonus = wc >= 4 && wc <= 7 ? 8 : 0;
    bump(s, Math.max(4, 16 - idx) + longTailBonus, longTailBonus > 0 ? 'long-tail-4-7w' : 'youtube-suggest');
  });
  topRecurringTags.forEach((t) => bump(t.tag, Number(t.count || 1) * 4, 'competitor-tag'));
  for (const c of competitors) {
    if (Number(c.outlierScore || 0) >= 3) {
      for (const t of (c.tags || []).slice(0, 6)) {
        bump(t, 8, 'viral-outlier-3x');
      }
    } else if (Number(c.outlierScore || 0) >= 2) {
      for (const t of (c.tags || []).slice(0, 6)) {
        bump(t, 5, 'low-comp-outlier');
      }
    }
    if (Number(c.viewsPerDay || 0) >= 500) {
      for (const t of (c.tags || []).slice(0, 4)) {
        bump(t, 5, 'high-velocity-tag');
      }
    }
  }

  return [...scoreMap.values()]
    .map((entry) => ({
      keyword: entry.keyword,
      wordCount: entry.keyword.split(/\s+/).filter(Boolean).length,
      score: entry.score,
      sources: [...entry.sources],
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 22);
}

function parseIsoDurationSeconds(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function median(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

async function fetchAutocomplete(query) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&gl=US&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  return Array.isArray(data?.[1]) ? data[1] : [];
}

async function ytGet(apiPath, token) {
  const res = await fetch(`${YOUTUBE_API_BASE}/${apiPath}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status} ${res.statusText}`);
  }
  return data;
}

/**
 * Stage 1: Deep Multi-Step YouTube Keyword Research & Competitor Outlier Analysis.
 */
export async function runStage1Research({ topic, format = 'short', jobDir, channelKey = 'ch1' }) {
  console.log(`\n[Stage 1] Running deep keyword & competitor research for: "${topic}" (channel=${channelKey})`);
  let token;
  try {
    token = await getAuthorizedAccessToken(channelKey);
  } catch {
    token = await getAuthorizedAccessToken('ch1');
  }

  // Step 1A: Live YouTube Autocomplete across smart extracted 2-4 word seed queries
  const queries = extractSeedKeywords(topic, format);
  const groups = await Promise.all(queries.map((q) => fetchAutocomplete(q).catch(() => [])));
  const seenSug = new Set();
  const autocompleteSuggestions = [];
  for (const g of groups) {
    for (const s of g) {
      const clean = String(s).trim();
      const key = clean.toLowerCase();
      if (clean && !seenSug.has(key)) {
        seenSug.add(key);
        autocompleteSuggestions.push(clean);
      }
    }
  }

  // Step 1B: Top 15 ranking competitor videos -> video details -> channel subscriber counts
  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    order: 'relevance',
    maxResults: '15',
    regionCode: 'US',
    relevanceLanguage: 'en',
    q: topic,
  });
  const searchData = await ytGet(`search?${searchParams.toString()}`, token);
  const videoIds = (searchData?.items || []).map((it) => it.id?.videoId).filter(Boolean);

  let rawVideos = [];
  if (videoIds.length) {
    const vidParams = new URLSearchParams({
      part: 'snippet,contentDetails,statistics',
      id: videoIds.join(','),
    });
    const vidData = await ytGet(`videos?${vidParams.toString()}`, token);
    rawVideos = vidData?.items || [];
  }

  const channelIds = [...new Set(rawVideos.map((v) => v.snippet?.channelId).filter(Boolean))];
  const channelSubsMap = new Map();
  if (channelIds.length) {
    const chParams = new URLSearchParams({
      part: 'statistics',
      id: channelIds.join(','),
    });
    const chData = await ytGet(`channels?${chParams.toString()}`, token);
    for (const ch of chData?.items || []) {
      channelSubsMap.set(ch.id, Number(ch.statistics?.subscriberCount || 0));
    }
  }

  const nowMs = Date.now();
  const competitors = rawVideos.map((v, idx) => {
    const durationSeconds = parseIsoDurationSeconds(v.contentDetails?.duration);
    const views = Number(v.statistics?.viewCount || 0);
    const likes = Number(v.statistics?.likeCount || 0);
    const comments = Number(v.statistics?.commentCount || 0);
    const channelId = v.snippet?.channelId || '';
    const channelSubscribers = channelSubsMap.get(channelId) || 0;
    const publishedAt = v.snippet?.publishedAt || null;
    const ageDays = publishedAt ? Math.max(1, Math.round((nowMs - Date.parse(publishedAt)) / 86_400_000)) : 365;
    const viewsPerDay = Number((views / ageDays).toFixed(1));
    const outlierScore = Number((views / Math.max(channelSubscribers, 100)).toFixed(2));
    const engagementRatePercent = views > 0 ? Number((((likes + comments) / views) * 100).toFixed(2)) : 0;

    return {
      rank: idx + 1,
      id: v.id,
      url: `https://youtu.be/${v.id}`,
      title: v.snippet?.title || '',
      channelId,
      channelTitle: v.snippet?.channelTitle || '',
      channelSubscribers,
      publishedAt: publishedAt ? publishedAt.slice(0, 10) : null,
      ageDays,
      durationSeconds,
      durationFormatted: formatDuration(durationSeconds),
      views,
      likes,
      comments,
      viewsPerDay,
      outlierScore,
      engagementRatePercent,
      tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags : [],
    };
  });

  // Step 1C: Tag frequency & low-competition outlier opportunities
  const tagCounts = new Map();
  for (const c of competitors) {
    const uniq = new Set(c.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean));
    for (const t of uniq) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }
  const topRecurringTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([tag, count]) => ({ tag, count }));

  const viewCounts = competitors.map((c) => c.views);
  const durations = competitors.map((c) => c.durationSeconds).filter((d) => d > 0);
  const longFormCount = competitors.filter((c) => c.durationSeconds >= 1800).length;

  const lowCompOpportunities = [...competitors]
    .filter((c) => c.views >= 10_000)
    .sort((a, b) => b.outlierScore - a.outlierScore)
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      title: c.title,
      channelTitle: c.channelTitle,
      channelSubscribers: c.channelSubscribers,
      views: c.views,
      outlierScore: c.outlierScore,
      viewsPerDay: c.viewsPerDay,
      durationFormatted: c.durationFormatted,
    }));

  const avgDurationSeconds = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const rankingKeywords = buildRankingKeywords({
    autocompleteSuggestions,
    topRecurringTags,
    competitors,
  });
  const longTailTargets = [
    ...new Set([
      ...rankingKeywords.filter((k) => k.wordCount >= 4 && k.wordCount <= 7).map((k) => k.keyword),
      ...autocompleteSuggestions
        .map((s) => String(s).trim().toLowerCase())
        .filter((s) => {
          const wc = s.split(/\s+/).filter(Boolean).length;
          return wc >= 4 && wc <= 7;
        }),
    ]),
  ].slice(0, 8);
  const medianViews = median(viewCounts);
  const lowCompetitionBucket =
    medianViews <= 150_000
      ? 'achievable-long-tail'
      : medianViews <= 800_000
      ? 'medium-competition'
      : 'high-authority-head-term';

  const research = {
    topic,
    format,
    researchedAtUtc: new Date().toISOString(),
    seedQueries: queries,
    summary: {
      autocompleteCount: autocompleteSuggestions.length,
      competitorCount: competitors.length,
      rankingKeywordsCount: rankingKeywords.length,
      longTailCount: longTailTargets.length,
      lowCompetitionBucket,
      avgViews: viewCounts.length ? Math.round(viewCounts.reduce((a, b) => a + b, 0) / viewCounts.length) : 0,
      medianViews,
      avgDurationSeconds,
      avgDurationFormatted: formatDuration(avgDurationSeconds),
      longForm30MinPlusShare: competitors.length ? `${longFormCount}/${competitors.length}` : '0/0',
      longFormDominates: competitors.length > 0 && longFormCount >= Math.ceil(competitors.length / 2),
    },
    longTailTargets,
    rankingKeywords,
    autocompleteSuggestions,
    topRecurringTags,
    lowCompOpportunities,
    competitors,
  };

  const outPath = path.join(jobDir, '01-research.json');
  await fs.writeFile(outPath, JSON.stringify(research, null, 2) + '\n', 'utf8');
  console.log(
    `[Stage 1] Done: ${research.summary.autocompleteCount} suggestions | ${rankingKeywords.length} ranking keywords | ${research.summary.competitorCount} competitors | Top keywords: ${rankingKeywords
      .slice(0, 5)
      .map((k) => k.keyword)
      .join(', ')}`
  );
  return research;
}
