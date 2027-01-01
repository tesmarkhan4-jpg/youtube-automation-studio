import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken, getMyChannel, youtubeApi } from '../youtube-client.mjs';
import { getDataRoot, readCloudJson, writeCloudJson } from './cloud-state.mjs';
import { sanitizeText } from './sanitizer.mjs';

const OUTLIERS_REL = 'assets/live-trend-outliers.json';
const QUEUE_REL = 'assets/trend-queue.json';

const NICHE_QUERIES = {
  ch2: [
    'human psychology facts',
    'body language signs people',
    'dark psychology power dynamics',
    'life lessons older wisdom',
    'emotional intelligence social skills',
  ],
  ch1: [
    'healing words after betrayal women',
    'emotional comfort overthinking night',
    'self worth after heartbreak',
    'for the woman tired of being strong',
  ],
};

const STOP_WORDS = new Set([
  'that', 'with', 'from', 'your', 'this', 'what', 'when', 'make', 'more', 'into',
  'they', 'their', 'about', 'people', 'quiet', 'real', 'signs', 'sign', 'body',
  'language', 'psychology', 'human', 'behavior', 'truth', 'power', 'never', 'will',
  'how', 'why', 'the', 'and', 'for', 'you', 'are', 'not', 'can', 'someone', 'shorts',
  'women', 'woman', 'healing', 'tonight', 'heart', 'calm', 'peace', 'life',
]);

function significantWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/#\S+/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
}

function isTooSimilarToList(candidateTitle, existingTitles = []) {
  const candNorm = String(candidateTitle || '').toLowerCase().replace(/#\S+/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const candWords = significantWords(candidateTitle);
  for (const ex of existingTitles) {
    const exNorm = String(ex || '').toLowerCase().replace(/#\S+/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (!exNorm) continue;
    if (candNorm === exNorm || exNorm.includes(candNorm) || candNorm.includes(exNorm)) return true;
    const exWords = new Set(significantWords(ex));
    if (candWords.length >= 2) {
      const overlap = candWords.filter((w) => exWords.has(w)).length;
      if (overlap >= Math.max(2, Math.ceil(candWords.length * 0.65))) return true;
    }
  }
  return false;
}

function parseIsoDur(iso) {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

async function fetchLiveOwnTitles(channelKey) {
  try {
    const chs = await getMyChannel(channelKey);
    const uploadsId = chs?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploadsId) return [];
    const pl = await youtubeApi(
      `playlistItems?part=snippet&playlistId=${encodeURIComponent(uploadsId)}&maxResults=50`,
      {},
      channelKey
    );
    return (pl?.items || []).map((i) => String(i.snippet?.title || '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

async function callGeminiJson(prompt, temperature = 0.85, timeoutMs = 22000) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const rawText = (data?.candidates?.[0]?.content?.parts || [])
        .filter((p) => !p.thought && p.text)
        .map((p) => p.text)
        .join('');
      if (!rawText) continue;
      return JSON.parse(rawText);
    } catch {
      // try next Gemini model
    }
  }
  return null;
}

async function fetchYoutubeOutliers(channelKey, queries) {
  const token = await getAuthorizedAccessToken(channelKey).catch(() => null);
  if (!token) return [];

  const publishedAfter = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const seenIds = new Set();
  const rawIds = [];

  for (const q of queries) {
    try {
      const params = new URLSearchParams({
        part: 'snippet',
        type: 'video',
        videoDuration: 'short',
        order: 'viewCount',
        regionCode: 'US',
        relevanceLanguage: 'en',
        publishedAfter,
        maxResults: '12',
        q,
      });
      const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (/quotaExceeded/i.test(errText)) {
          console.warn(`[TrendHunter:${channelKey}] YouTube Search quota reached; stopping extra queries.`);
          break;
        }
        continue;
      }
      const data = await res.json().catch(() => null);
      for (const item of data?.items || []) {
        const vid = item?.id?.videoId;
        if (vid && !seenIds.has(vid)) {
          seenIds.add(vid);
          rawIds.push(vid);
        }
      }
    } catch {
      // non-fatal query skip
    }
  }

  if (!rawIds.length) return [];

  const videos = [];
  for (let i = 0; i < rawIds.length; i += 45) {
    const batch = rawIds.slice(i, i + 45);
    const vRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${batch.join(',')}`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) }
    ).catch(() => null);
    if (!vRes || !vRes.ok) continue;
    const vData = await vRes.json().catch(() => null);
    videos.push(...(vData?.items || []));
  }

  const chIds = [...new Set(videos.map((v) => v.snippet?.channelId).filter(Boolean))];
  const subsMap = new Map();
  for (let i = 0; i < chIds.length; i += 45) {
    const batch = chIds.slice(i, i + 45);
    const cRes = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${batch.join(',')}`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) }
    ).catch(() => null);
    if (!cRes || !cRes.ok) continue;
    const cData = await cRes.json().catch(() => null);
    for (const c of cData?.items || []) {
      subsMap.set(c.id, Number(c.statistics?.subscriberCount || 0));
    }
  }

  const nowMs = Date.now();
  return videos
    .map((v) => {
      const views = Number(v.statistics?.viewCount || 0);
      const likes = Number(v.statistics?.likeCount || 0);
      const comments = Number(v.statistics?.commentCount || 0);
      const subs = subsMap.get(v.snippet?.channelId) || 0;
      const ageDays = Math.max(1, Math.round((nowMs - Date.parse(v.snippet?.publishedAt || nowMs)) / 86_400_000));
      const durSec = parseIsoDur(v.contentDetails?.duration);
      const outlierMultiplier = Number((views / Math.max(subs, 500)).toFixed(1));
      const viewsPerDay = Math.round(views / ageDays);
      return {
        id: v.id,
        title: sanitizeText(v.snippet?.title || ''),
        channelTitle: sanitizeText(v.snippet?.channelTitle || ''),
        channelSubscribers: subs,
        views,
        likes,
        comments,
        durSec,
        ageDays,
        viewsPerDay,
        outlierMultiplier,
        publishedAt: (v.snippet?.publishedAt || '').slice(0, 10),
      };
    })
    .filter((x) => x.durSec > 0 && x.durSec <= 90 && x.views >= 10000 && x.outlierMultiplier >= 2.5)
    .sort((a, b) => b.outlierMultiplier - a.outlierMultiplier)
    .slice(0, 10);
}

/**
 * Hunts live breakout Shorts in the channel's niche, studies why they resonated emotionally,
 * and synthesizes 100% ORIGINAL non-duplicate Short concepts saved into assets/trend-queue.json.
 */
export async function huntNicheTrendOutliers({ rootDir, channelKey = 'ch2', maxIdeas = 4 } = {}) {
  const chKey = channelKey === 'ch2' ? 'ch2' : 'ch1';
  const dataRoot = getDataRoot(rootDir);
  const pool = NICHE_QUERIES[chKey];
  const daySeed = Math.floor(Date.now() / 86_400_000);
  const pickCount = chKey === 'ch2' ? 3 : 2;
  const queries = [];
  for (let i = 0; i < pickCount; i += 1) {
    queries.push(pool[(daySeed + i) % pool.length]);
  }

  console.log(`[TrendHunter:${chKey}] Scanning US breakout Shorts for queries: ${queries.join(' | ')}`);
  const [outliers, liveTitles] = await Promise.all([
    fetchYoutubeOutliers(chKey, queries),
    fetchLiveOwnTitles(chKey),
  ]);

  const existingOutliers = (await readCloudJson(dataRoot, OUTLIERS_REL, {}, { fallbackReadRoot: rootDir })) || {};
  existingOutliers[chKey] = {
    updatedAtUtc: new Date().toISOString(),
    queriesUsed: queries,
    outliers,
  };
  await writeCloudJson(dataRoot, OUTLIERS_REL, existingOutliers, { syncToGist: false }).catch(() => {});

  const queueDoc = (await readCloudJson(dataRoot, QUEUE_REL, { ch1: [], ch2: [] }, { fallbackReadRoot: rootDir })) || {
    ch1: [],
    ch2: [],
  };
  const currentQueue = Array.isArray(queueDoc[chKey]) ? queueDoc[chKey] : [];
  const allAvoidTitles = [
    ...liveTitles,
    ...currentQueue.map((q) => q.title).filter(Boolean),
  ];

  let addedIdeas = [];
  if (outliers.length > 0 && process.env.GEMINI_API_KEY) {
    const channelDesc =
      chKey === 'ch2'
        ? '"Quiet Signal" (human psychology, body language, power dynamics, social intelligence, emotional maturity, high-RPM life wisdom for adults/50+)'
        : '"Quiet Heart Healing" (warm spoken emotional comfort for women, betrayal/heartbreak healing, self-worth, overthinking relief at night, sisterly strength)';
    const targetDur = chKey === 'ch2' ? 20 : 24;

    const prompt = [
      `You are a senior YouTube Shorts strategist for ${channelDesc}.`,
      `Here are REAL breakout Shorts from the last 45 days in this niche (with outlier view-to-subscriber multipliers):`,
      ...outliers.map((o, i) => `${i + 1}. "${o.title}" (${o.outlierMultiplier}x, ${o.views} views, ${o.viewsPerDay} views/day, ${o.durSec}s)`),
      '',
      `TASK: Study the underlying human emotion, curiosity gap, and why viewers watched, shared, and subscribed.`,
      `Then invent ${maxIdeas} 100% ORIGINAL, FRESH Short video concepts inspired by those psychological triggers.`,
      '',
      `STRICT ORIGINALITY RULES:`,
      `- NEVER copy, paraphrase closely, or translate any competitor title verbatim.`,
      `- NEVER repeat or overlap with any of these existing titles on our channel:`,
      ...allAvoidTitles.slice(0, 30).map((t) => `  * ${t}`),
      `- Keep each "title" punchy (under 58 chars, NO hashtags, NO filler pipe suffixes).`,
      `- Target duration is ${targetDur}s so viewers finish and loop easily.`,
      `- ZERO em-dashes, ZERO en-dashes, ZERO curly quotes, ZERO AI clichés (sanctuary, soundscape, tapestry, crafted to, designed to, melt away, tranquil).`,
      '',
      `Return STRICT JSON only:`,
      `{"ideas": [{"title": "...", "topic": "8-12 word search-friendly description", "cluster": "short-kebab-cluster", "whyItWorks": "1 short sentence", "emotionalTrigger": "1 short phrase", "visualQueries": ["6 short Pexels video search phrases"]}] }`,
    ].join('\n');

    const parsed = await callGeminiJson(prompt, 0.85, 25000);
    const rawIdeas = Array.isArray(parsed?.ideas) ? parsed.ideas : [];

    for (const raw of rawIdeas) {
      const cleanTitle = sanitizeText(String(raw?.title || '')).replace(/#\S+/g, '').trim();
      const cleanTopic = sanitizeText(String(raw?.topic || '')).trim();
      if (!cleanTitle || !cleanTopic) continue;
      if (isTooSimilarToList(cleanTitle, [...allAvoidTitles, ...outliers.map((o) => o.title)])) {
        continue;
      }
      const entry = {
        id: `trend-${chKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        topic: cleanTopic,
        cluster: sanitizeText(raw?.cluster || (chKey === 'ch2' ? 'power-dynamics' : 'heartbreak-healing')),
        whyItWorks: sanitizeText(raw?.whyItWorks || 'Inspired by high-multiplier live US Shorts outlier patterns'),
        emotionalTrigger: sanitizeText(raw?.emotionalTrigger || 'curiosity and recognition'),
        visualQueries: Array.isArray(raw?.visualQueries) && raw.visualQueries.length >= 4
          ? raw.visualQueries.slice(0, 6).map((q) => sanitizeText(String(q)))
          : chKey === 'ch2'
          ? ['confident portrait moody light', 'city night walking alone', 'coffee shop conversation', 'chess strategy closeup', 'calm eye contact', 'sunset horizon']
          : ['calm sunset ocean waves', 'rain window night warm', 'woman walking autumn path', 'quiet sunrise clouds', 'soft candlelight dark', 'peaceful forest morning'],
        duration: targetDur,
        discoveredAtUtc: new Date().toISOString(),
        used: false,
      };
      addedIdeas.push(entry);
      allAvoidTitles.push(cleanTitle);
      if (addedIdeas.length >= maxIdeas) break;
    }
  }

  if (addedIdeas.length > 0) {
    const keptUnused = currentQueue.filter((q) => !q.used).slice(0, 12);
    const keptUsed = currentQueue.filter((q) => q.used).slice(0, 6);
    queueDoc[chKey] = [...addedIdeas, ...keptUnused, ...keptUsed].slice(0, 20);
    await writeCloudJson(dataRoot, QUEUE_REL, queueDoc, { syncToGist: false }).catch(() => {});
  }

  console.log(
    `[TrendHunter:${chKey}] Found ${outliers.length} breakout outlier(s) | Added ${addedIdeas.length} original idea(s)`
  );
  return {
    channelKey: chKey,
    queriesUsed: queries,
    outliersCount: outliers.length,
    topOutliers: outliers.slice(0, 5),
    addedIdeasCount: addedIdeas.length,
    addedIdeas,
  };
}

/**
 * Safely pops the next unused original live-trend Short idea (verified against live YouTube titles).
 */
export async function popNextTrendIdea(rootDir, channelKey = 'ch2', liveTitles = [], { markUsed = true } = {}) {
  const chKey = channelKey === 'ch2' ? 'ch2' : 'ch1';
  const dataRoot = getDataRoot(rootDir);
  const queueDoc = (await readCloudJson(dataRoot, QUEUE_REL, { ch1: [], ch2: [] }, { fallbackReadRoot: rootDir })) || {
    ch1: [],
    ch2: [],
  };
  const list = Array.isArray(queueDoc[chKey]) ? queueDoc[chKey] : [];
  let picked = null;
  let dirty = false;

  for (const item of list) {
    if (item.used) continue;
    if (liveTitles.length && isTooSimilarToList(item.title, liveTitles)) {
      item.used = true;
      dirty = true;
      continue;
    }
    picked = item;
    if (markUsed) {
      item.used = true;
      item.usedAtUtc = new Date().toISOString();
      dirty = true;
    }
    break;
  }

  if (dirty) {
    queueDoc[chKey] = list.slice(0, 20);
    await writeCloudJson(dataRoot, QUEUE_REL, queueDoc, { syncToGist: false }).catch(() => {});
  }
  return picked;
}
