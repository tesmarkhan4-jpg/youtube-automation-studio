import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MODIFIERS = ['', '1 hour', '3 hours', '4k', 'no ads', 'study', 'sleep'];

function slugify(text) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'research'
  );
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
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function median(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

async function fetchAutocomplete(query) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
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

async function main() {
  const seedKeyword = process.argv.slice(2).join(' ').trim();
  if (!seedKeyword) {
    console.error('Usage: node seo-research.mjs "<seed keyword>"');
    process.exit(1);
  }

  const token = await getAuthorizedAccessToken();

  // 1. Live YouTube Search Autocomplete suggestions
  const suggestionQueries = MODIFIERS.map((mod) => (mod ? `${seedKeyword} ${mod}` : seedKeyword));
  const autocompleteGroups = await Promise.all(suggestionQueries.map((q) => fetchAutocomplete(q)));
  const seen = new Set();
  const autocompleteSuggestions = [];
  for (const group of autocompleteGroups) {
    for (const s of group) {
      const normalized = String(s).trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        autocompleteSuggestions.push(String(s).trim());
      }
    }
  }

  // 2. Top 10 ranking competitor videos via YouTube Data API v3
  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    order: 'relevance',
    maxResults: '10',
    q: seedKeyword,
  });
  const searchData = await ytGet(`search?${searchParams.toString()}`, token);
  const videoIds = (searchData?.items || []).map((item) => item.id?.videoId).filter(Boolean);

  let competitors = [];
  if (videoIds.length) {
    const vidParams = new URLSearchParams({
      part: 'snippet,contentDetails,statistics',
      id: videoIds.join(','),
    });
    const vidData = await ytGet(`videos?${vidParams.toString()}`, token);
    competitors = (vidData?.items || []).map((v, idx) => {
      const durationSeconds = parseIsoDurationSeconds(v.contentDetails?.duration);
      const views = Number(v.statistics?.viewCount || 0);
      const likes = Number(v.statistics?.likeCount || 0);
      const comments = Number(v.statistics?.commentCount || 0);
      return {
        rank: idx + 1,
        id: v.id,
        url: `https://youtu.be/${v.id}`,
        title: v.snippet?.title || '',
        channelTitle: v.snippet?.channelTitle || '',
        publishedAt: v.snippet?.publishedAt?.slice(0, 10) || null,
        durationSeconds,
        durationFormatted: formatDuration(durationSeconds),
        views,
        likes,
        comments,
        likeRatePercent: views > 0 ? Number(((likes / views) * 100).toFixed(2)) : 0,
        tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags : [],
      };
    });
  }

  // 3. Aggregate tag frequencies & format signals
  const tagCounts = new Map();
  for (const c of competitors) {
    const uniquePerVideo = new Set(c.tags.map((t) => t.trim().toLowerCase()).filter(Boolean));
    for (const t of uniquePerVideo) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }
  const topRecurringTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([tag, count]) => ({ tag, count }));

  const viewCounts = competitors.map((c) => c.views);
  const durations = competitors.map((c) => c.durationSeconds);
  const longFormCount = competitors.filter((c) => c.durationSeconds >= 1800).length;
  const avgViews = viewCounts.length ? Math.round(viewCounts.reduce((a, b) => a + b, 0) / viewCounts.length) : 0;
  const medianViews = median(viewCounts);
  const avgDurationSeconds = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  const summary = {
    autocompleteCount: autocompleteSuggestions.length,
    competitorCount: competitors.length,
    avgViews,
    medianViews,
    avgDurationSeconds,
    avgDurationFormatted: formatDuration(avgDurationSeconds),
    longForm30MinPlusShare: competitors.length ? `${longFormCount}/${competitors.length}` : '0/0',
    longFormDominatesTop10: competitors.length > 0 && longFormCount >= Math.ceil(competitors.length / 2),
  };

  const result = {
    seedKeyword,
    researchedAtUtc: new Date().toISOString(),
    summary,
    autocompleteSuggestions,
    topRecurringTags,
    competitors,
  };

  const outDir = path.join(import.meta.dirname, 'research');
  await fs.mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `${slugify(seedKeyword)}.json`);
  await fs.writeFile(outFile, JSON.stringify(result, null, 2) + '\n', 'utf8');

  console.log(`=== Keyword Research: "${seedKeyword}" ===`);
  console.log(`Saved to: ${outFile}`);
  console.log(
    `Autocomplete: ${summary.autocompleteCount} | Avg Views: ${summary.avgViews.toLocaleString()} | Median Views: ${summary.medianViews.toLocaleString()} | Avg Duration: ${summary.avgDurationFormatted} | >=30m Winners: ${summary.longForm30MinPlusShare}`
  );
  console.log('Top Suggestions:', autocompleteSuggestions.slice(0, 12).join(' | '));
  console.log(
    'Top Tags:',
    topRecurringTags
      .slice(0, 10)
      .map((t) => `${t.tag}(${t.count})`)
      .join(', ')
  );
}

main().catch((err) => {
  console.error(`Research failed: ${err.message}`);
  process.exit(1);
});
