import { extractSeedKeywords } from './stage1-research.mjs';
import { sanitizeText } from './sanitizer.mjs';

function isoDateDaysAgo(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function parseIsoDurationSec(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''));
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function buildTargetSearchQuery(title, isShort) {
  const cleaned = sanitizeText(String(title || ''))
    .replace(/#shorts/gi, '')
    .replace(/#[a-z0-9_]+/gi, '')
    .replace(/\|.*$/, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  const seeds = extractSeedKeywords(cleaned || title, isShort ? 'short' : 'long');
  const words = cleaned.split(/\s+/).filter((w) => w.length > 2).slice(0, 6).join(' ');
  return (seeds[0] || words || 'relaxing healing music').trim();
}

async function fetchYouTubeSuggest(query) {
  const q = String(query || '').trim();
  if (!q) return { query: '', suggestions: [] };
  const url = `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=en&gl=US&q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RandomStarsSEO/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/^[^(]*\(([\s\S]*)\)\s*;?\s*$/);
      if (m) parsed = JSON.parse(m[1]);
    }
    const suggestions = Array.isArray(parsed?.[1])
      ? parsed[1].map((item) => (Array.isArray(item) ? String(item[0] || '') : String(item || ''))).filter(Boolean)
      : [];
    return { query: q, suggestions: suggestions.slice(0, 10) };
  } catch {
    return { query: q, suggestions: [] };
  }
}

async function fetchBatchVideoDetails(videoIds, token) {
  const map = new Map();
  if (!videoIds.length || !token) return map;
  for (let i = 0; i < videoIds.length; i += 45) {
    const batch = videoIds.slice(i, i + 45);
    const url = `https://www.googleapis.com/youtube/v3/videos?part=status,contentDetails,processingDetails,snippet,statistics&id=${encodeURIComponent(batch.join(','))}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) continue;
    const data = await res.json().catch(() => null);
    for (const item of data?.items || []) {
      map.set(item.id, item);
    }
  }
  return map;
}

async function fetchVideoTrafficAndRetention(videoId, token) {
  if (!videoId || !token) return null;
  const startDate = isoDateDaysAgo(28);
  const endDate = isoDateDaysAgo(0);
  const out = {
    windowDays: 28,
    views28d: 0,
    estimatedMinutesWatched28d: 0,
    avgViewDurationSec28d: 0,
    avgViewPercentage28d: 0,
    likes28d: 0,
    comments28d: 0,
    shares28d: 0,
    subsGained28d: 0,
    trafficSources: {},
    ytSearchViews: 0,
    shortsViews: 0,
    suggestedViews: 0,
    browseViews: 0,
    searchSharePct: 0,
  };

  try {
    const summaryUrl = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
    summaryUrl.searchParams.set('ids', 'channel==MINE');
    summaryUrl.searchParams.set('startDate', startDate);
    summaryUrl.searchParams.set('endDate', endDate);
    summaryUrl.searchParams.set(
      'metrics',
      'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained'
    );
    summaryUrl.searchParams.set('filters', `video==${videoId}`);

    const summaryRes = await fetch(summaryUrl.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (summaryRes.ok) {
      const sJson = await summaryRes.json().catch(() => null);
      const row = sJson?.rows?.[0];
      if (Array.isArray(row)) {
        out.views28d = Number(row[0] || 0);
        out.estimatedMinutesWatched28d = Number(row[1] || 0);
        out.avgViewDurationSec28d = Math.round(Number(row[2] || 0));
        out.avgViewPercentage28d = Number(Number(row[3] || 0).toFixed(1));
        out.likes28d = Number(row[4] || 0);
        out.comments28d = Number(row[5] || 0);
        out.shares28d = Number(row[6] || 0);
        out.subsGained28d = Number(row[7] || 0);
      }
    }
  } catch {
    // Non-fatal: newly uploaded videos may have 0 rows
  }

  try {
    const trafficUrl = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
    trafficUrl.searchParams.set('ids', 'channel==MINE');
    trafficUrl.searchParams.set('startDate', startDate);
    trafficUrl.searchParams.set('endDate', endDate);
    trafficUrl.searchParams.set('dimensions', 'insightTrafficSourceType');
    trafficUrl.searchParams.set('metrics', 'views,estimatedMinutesWatched');
    trafficUrl.searchParams.set('sort', '-views');
    trafficUrl.searchParams.set('filters', `video==${videoId}`);

    const tRes = await fetch(trafficUrl.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (tRes.ok) {
      const tJson = await tRes.json().catch(() => null);
      let totalTViews = 0;
      for (const row of tJson?.rows || []) {
        const src = String(row[0] || 'OTHER');
        const v = Number(row[1] || 0);
        out.trafficSources[src] = v;
        totalTViews += v;
      }
      out.ytSearchViews = Number(out.trafficSources.YT_SEARCH || 0);
      out.shortsViews = Number(out.trafficSources.SHORTS || 0);
      out.suggestedViews = Number(out.trafficSources.RELATED_VIDEO || 0);
      out.browseViews = Number(out.trafficSources.BROWSE || 0);
      const denom = Math.max(1, totalTViews || out.views28d);
      out.searchSharePct = Number(((out.ytSearchViews / denom) * 100).toFixed(1));
    }
  } catch {
    // Non-fatal
  }

  return out;
}

async function fetchLiveSearchAndCompetitors(videoId, query, token) {
  if (!query || !token) return null;
  try {
    const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    searchUrl.searchParams.set('part', 'snippet');
    searchUrl.searchParams.set('type', 'video');
    searchUrl.searchParams.set('maxResults', '25');
    searchUrl.searchParams.set('q', query);
    searchUrl.searchParams.set('relevanceLanguage', 'en');

    const res = await fetch(searchUrl.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      return {
        query,
        rank: null,
        checkedTopN: 25,
        searchError: `YouTube search API HTTP ${res.status}`,
        competitorBenchmark: null,
      };
    }

    const data = await res.json().catch(() => null);
    const items = Array.isArray(data?.items) ? data.items : [];
    let rank = null;
    const competitorIds = [];
    for (let i = 0; i < items.length; i += 1) {
      const id = items[i]?.id?.videoId;
      if (!id) continue;
      if (id === videoId && rank === null) rank = i + 1;
      if (id !== videoId && competitorIds.length < 5) competitorIds.push(id);
    }

    let competitorBenchmark = null;
    if (competitorIds.length > 0) {
      const compRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet,contentDetails&id=${encodeURIComponent(competitorIds.join(','))}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) }
      );
      if (compRes.ok) {
        const compData = await compRes.json().catch(() => null);
        const comps = (compData?.items || []).map((it) => ({
          id: it.id,
          title: it.snippet?.title || '',
          channelTitle: it.snippet?.channelTitle || '',
          views: Number(it.statistics?.viewCount || 0),
          tagsCount: Array.isArray(it.snippet?.tags) ? it.snippet.tags.length : 0,
          durationSec: parseIsoDurationSec(it.contentDetails?.duration),
        }));
        if (comps.length > 0) {
          const sortedViews = comps.map((c) => c.views).sort((a, b) => a - b);
          const sortedTags = comps.map((c) => c.tagsCount).sort((a, b) => a - b);
          const mid = Math.floor(comps.length / 2);
          competitorBenchmark = {
            sampleSize: comps.length,
            medianViews: sortedViews[mid] || 0,
            medianTagCount: sortedTags[mid] || 0,
            topCompetitors: comps.slice(0, 3),
          };
        }
      }
    }

    return {
      query,
      rank,
      checkedTopN: 25,
      resultCount: items.length,
      competitorBenchmark,
    };
  } catch (err) {
    return {
      query,
      rank: null,
      checkedTopN: 25,
      searchError: err?.message || 'Live search check failed',
      competitorBenchmark: null,
    };
  }
}

function selectVideosForAudit(snapshot, maxVideos) {
  const publicVideos = (snapshot?.videos || []).filter((v) => v.privacyStatus === 'public');
  const nowMs = Date.now();
  return [...publicVideos]
    .sort((a, b) => {
      const aBroken = Number(a.durationSeconds || 0) === 0 ? 1 : 0;
      const bBroken = Number(b.durationSeconds || 0) === 0 ? 1 : 0;
      if (aBroken !== bBroken) return bBroken - aBroken;
      const aAge = (nowMs - Date.parse(a.publishedAt || 0)) / 86_400_000;
      const bAge = (nowMs - Date.parse(b.publishedAt || 0)) / 86_400_000;
      const aScore = (Number(a.viewsTotal || 0) < 100 ? -5000 : 0) + Number(a.viewsTotal || 0) - aAge * 2;
      const bScore = (Number(b.viewsTotal || 0) < 100 ? -5000 : 0) + Number(b.viewsTotal || 0) - bAge * 2;
      return aScore - bScore;
    })
    .slice(0, Math.max(1, maxVideos));
}

/**
 * Inspects public channel videos with real YouTube Data API, Analytics API,
 * live Search Top-25 ranking + top-5 competitor benchmarks, and YouTube Suggest demand.
 */
export async function inspectRealRankingBlockers({ snapshot, token, maxVideos = 8 } = {}) {
  const candidates = selectVideosForAudit(snapshot, maxVideos);
  if (!candidates.length) return [];

  const detailsMap = await fetchBatchVideoDetails(
    candidates.map((v) => v.id).filter(Boolean),
    token
  );

  const nowMs = Date.now();
  const diagnostics = [];

  for (const v of candidates) {
    const apiItem = detailsMap.get(v.id);
    const snippet = apiItem?.snippet || {};
    const status = apiItem?.status || {};
    const contentDetails = apiItem?.contentDetails || {};
    const processing = apiItem?.processingDetails || {};

    const durationSec = parseIsoDurationSec(contentDetails.duration) || Number(v.durationSeconds || 0);
    const isShort = durationSec > 0 && durationSec <= 180;
    const viewsTotal = Number(apiItem?.statistics?.viewCount ?? v.viewsTotal ?? 0);
    const ageDays = Math.max(0, Math.round((nowMs - Date.parse(v.publishedAt || snippet.publishedAt || '')) / 86_400_000));

    const actualTags = Array.isArray(snippet.tags) ? snippet.tags : [];
    const tagsCount = actualTags.length || Number(v.tagCount ?? v.tagsCount ?? 0);
    const descriptionText = String(snippet.description || v.description || '');
    const descriptionLen = descriptionText.length;
    const hashtagsCount = (descriptionText.match(/#[A-Za-z0-9_]+/g) || []).length;

    const targetQuery = buildTargetSearchQuery(snippet.title || v.title, isShort);

    const [analytics, suggestData, searchRankData] = await Promise.all([
      fetchVideoTrafficAndRetention(v.id, token),
      fetchYouTubeSuggest(targetQuery),
      fetchLiveSearchAndCompetitors(v.id, targetQuery, token),
    ]);

    const retPct = analytics?.views28d > 0 ? analytics.avgViewPercentage28d : Number(v.avgViewPercentage || 0);
    const titleLower = String(snippet.title || v.title || '').toLowerCase();
    const matchedSuggestTerms = suggestData.suggestions.filter((s) =>
      titleLower.includes(s.toLowerCase()) || s.toLowerCase().split(/\s+/).every((tok) => tok.length < 3 || titleLower.includes(tok))
    );

    const blockers = [];
    const fixes = [];

    if (durationSec === 0 || processing.processingStatus === 'failed') {
      blockers.push(`Broken media upload (${durationSec}s duration, processing=${processing.processingStatus || 'unknown'})`);
      fixes.push('Delete this corrupted video and re-upload a verified render');
    }

    if (status.uploadStatus && status.uploadStatus !== 'processed') {
      blockers.push(`YouTube upload status is "${status.uploadStatus}" (not fully processed)`);
    }

    if (status.madeForKids === true) {
      blockers.push('Marked Made for Kids (comments, miniplayer, and personalized recommendations disabled)');
      fixes.push('Set Audience to Not Made for Kids in YouTube Studio');
    }

    if (Array.isArray(contentDetails.regionRestriction?.blocked) && contentDetails.regionRestriction.blocked.length > 0) {
      blockers.push(`Region blocked in ${contentDetails.regionRestriction.blocked.length} countries (${contentDetails.regionRestriction.blocked.slice(0, 4).join(', ')})`);
    }

    if (contentDetails.licensedContent === true) {
      blockers.push('Content ID / Licensed audio claim active on upload (restricts monetization & lowers reach priority)');
      fixes.push('Replace claimed track with royalty-free Mixkit/local procedural audio or voice track');
    }

    if (searchRankData && searchRankData.rank === null && !searchRankData.searchError) {
      const compTags = searchRankData.competitorBenchmark?.medianTagCount;
      const compViews = searchRankData.competitorBenchmark?.medianViews;
      blockers.push(
        `Not in Top 25 YouTube Search results for "${targetQuery}"${compViews != null ? ` (top-5 competitor median: ${compViews.toLocaleString()} views, ${compTags} tags)` : ''}`
      );
      fixes.push(`Front-load exact YouTube Suggest keyword "${suggestData.suggestions[0] || targetQuery}" at start of title & tags`);
    } else if (searchRankData?.rank != null && searchRankData.rank > 10) {
      blockers.push(`Ranking low at #${searchRankData.rank} of 25 for "${targetQuery}"`);
    }

    if (analytics) {
      if (analytics.ytSearchViews === 0 && ageDays >= 3) {
        blockers.push(`0 views from YouTube Search in last 28d (total 28d views: ${analytics.views28d})`);
      } else if (analytics.views28d >= 20 && analytics.searchSharePct < 5) {
        blockers.push(`Search traffic share is only ${analytics.searchSharePct}% (${analytics.ytSearchViews}/${analytics.views28d} views in 28d)`);
      }

      if (isShort && ageDays >= 3 && analytics.shortsViews < 25) {
        blockers.push(`Shorts shelf pickup stalled (${analytics.shortsViews} Shorts-feed views in 28d; avg retention ${retPct}%)`);
      }

      if (isShort && durationSec > 35 && retPct > 0 && retPct < 75) {
        blockers.push(`Short is ${durationSec}s with ${retPct}% retention (${analytics.avgViewDurationSec28d}s watched; target 20-26s loop >= 85% retention)`);
        fixes.push('Tighten future Shorts to 22-26s with 0.25s instant voice/text hook');
      } else if (!isShort && analytics.views28d >= 10 && retPct > 0 && retPct < 25) {
        blockers.push(`Low long-form retention: ${retPct}% (${analytics.avgViewDurationSec28d}s of ${durationSec}s watched in 28d)`);
        fixes.push('Improve opening 15s calm audio + visual crossfades so viewers stay past intro');
      }

      if (analytics.views28d > 0 && analytics.likes28d === 0 && analytics.comments28d === 0 && analytics.shares28d === 0) {
        blockers.push('Zero 28d engagement signals (0 likes, 0 comments, 0 shares)');
        fixes.push('Pin a warm reflective question in the first comment to trigger replies');
      }
    }

    if (tagsCount < 15) {
      blockers.push(`Under-tagged: ${tagsCount} tags vs YouTube 18-22 tag target${searchRankData?.competitorBenchmark?.medianTagCount ? ` (competitor median: ${searchRankData.competitorBenchmark.medianTagCount})` : ''}`);
      fixes.push('Expand tags to 18-22 live YouTube Suggest keywords (under 480 chars)');
    }

    if (descriptionLen > 0 && descriptionLen < 250) {
      blockers.push(`Short SEO description (${descriptionLen} chars; target 500+ chars with chapter timestamps & keyword summary)`);
    }

    if (hashtagsCount === 0) {
      blockers.push('Missing #hashtags in description');
    }

    if (suggestData.suggestions.length > 0 && matchedSuggestTerms.length === 0) {
      blockers.push(`Title does not match top live YouTube Suggest queries (e.g. "${suggestData.suggestions[0]}")`);
      if (!fixes.length) {
        fixes.push(`Rewrite title around "${suggestData.suggestions[0]}"`);
      }
    }

    if (titleLower.length > 78 && isShort) {
      blockers.push(`Shorts title truncated on mobile (${titleLower.length} chars; keep <= 72 chars)`);
    }

    if (!blockers.length && viewsTotal < 80 && ageDays >= 4) {
      blockers.push(
        `Low velocity (${viewsTotal} views in ${ageDays}d; rank #${searchRankData?.rank || 'N/A'}, 28d search ${analytics?.ytSearchViews || 0})`
      );
      fixes.push('Run A/B title & thumbnail refresh and schedule next upload in higher-velocity pillar');
    }

    if (!blockers.length) continue;

    const severity =
      durationSec === 0 || contentDetails.licensedContent || (isShort && durationSec > 35 && viewsTotal < 100) || (ageDays >= 7 && viewsTotal < 30)
        ? 'high'
        : 'medium';

    const evidence = {
      targetQuery,
      liveSearchRank: searchRankData?.rank ?? null,
      checkedTopN: searchRankData?.checkedTopN || 25,
      autocompleteCount: suggestData.suggestions.length,
      autocompleteMatchedCount: matchedSuggestTerms.length,
      topAutocomplete: suggestData.suggestions.slice(0, 4),
      views28d: analytics?.views28d ?? viewsTotal,
      ytSearchViews28d: analytics?.ytSearchViews ?? 0,
      shortsViews28d: analytics?.shortsViews ?? 0,
      suggestedViews28d: analytics?.suggestedViews ?? 0,
      searchSharePct28d: analytics?.searchSharePct ?? 0,
      avgViewPercentage28d: retPct,
      avgViewDurationSec28d: analytics?.avgViewDurationSec28d ?? 0,
      likes28d: analytics?.likes28d ?? Number(v.likesTotal || 0),
      comments28d: analytics?.comments28d ?? Number(v.commentsTotal || 0),
      tagsCount,
      descriptionLen,
      hashtagsCount,
      contentIdClaimed: Boolean(contentDetails.licensedContent),
      madeForKids: Boolean(status.madeForKids),
      regionBlocked: Array.isArray(contentDetails.regionRestriction?.blocked) ? contentDetails.regionRestriction.blocked : [],
      competitorMedianViews: searchRankData?.competitorBenchmark?.medianViews ?? null,
      competitorMedianTags: searchRankData?.competitorBenchmark?.medianTagCount ?? null,
      topCompetitors: searchRankData?.competitorBenchmark?.topCompetitors ?? [],
    };

    diagnostics.push({
      videoId: v.id,
      title: snippet.title || v.title,
      severity,
      blockers,
      whyNotRanking: blockers.join(' | '),
      exactFix: fixes[0] || 'Refresh title/tags with top live YouTube Suggest keywords & re-measure over 14 days',
      recommendedFix: fixes[0] || 'Refresh title/tags with top live YouTube Suggest keywords & re-measure over 14 days',
      evidence,
      autoFixed: false,
    });
  }

  return diagnostics;
}
