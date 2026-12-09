import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const OUTPUT_PATH =
  'C:\\Users\\Faheem\\.gemini\\antigravity\\brain\\bf2b3933-4c08-4621-bc9a-5275242b25d3\\scratch\\audit_data.json';

let capturedServerDate = null;

async function fetchJson(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!capturedServerDate) {
    const dateHeader = res.headers.get('date');
    if (dateHeader) {
      const parsed = new Date(dateHeader);
      if (!Number.isNaN(parsed.getTime())) {
        capturedServerDate = parsed.toISOString().slice(0, 10);
      }
    }
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    err.details = data?.error;
    throw err;
  }
  return data;
}

function parseIsoDurationSeconds(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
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

function countHashtags(text) {
  if (!text) return 0;
  const matches = text.match(/#[\p{L}\p{N}_]+/gu);
  return matches ? matches.length : 0;
}

function minusDays(yyyyMmDd, days) {
  const d = new Date(`${yyyyMmDd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function queryAnalytics(token, paramsObj) {
  const qs = new URLSearchParams({
    ids: 'channel==MINE',
    ...paramsObj,
  });
  return fetchJson(`https://youtubeanalytics.googleapis.com/v2/reports?${qs.toString()}`, token);
}

async function main() {
  const token = await getAuthorizedAccessToken();

  // 1. Channel details
  const channelResp = await fetchJson(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails,status,brandingSettings,topicDetails&mine=true',
    token
  );
  const channel = channelResp?.items?.[0] || null;
  if (!channel) {
    throw new Error('No YouTube channel found for mine=true.');
  }

  const serverDate = capturedServerDate || new Date().toISOString().slice(0, 10);
  const start365 = minusDays(serverDate, 365);

  // 2. Playlists
  const playlistsResp = await fetchJson(
    'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails,status&mine=true&maxResults=50',
    token
  );
  const playlists = playlistsResp?.items || [];

  // 3. Uploads playlist items (paginated)
  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  const uploadItems = [];
  if (uploadsPlaylistId) {
    let pageToken = '';
    do {
      const qs = new URLSearchParams({
        part: 'snippet,contentDetails',
        playlistId: uploadsPlaylistId,
        maxResults: '50',
      });
      if (pageToken) qs.set('pageToken', pageToken);
      const page = await fetchJson(`https://www.googleapis.com/youtube/v3/playlistItems?${qs.toString()}`, token);
      if (page?.items?.length) uploadItems.push(...page.items);
      pageToken = page?.nextPageToken || '';
    } while (pageToken);
  }

  // 4. Full video details in batches of 50
  const videoIds = uploadItems
    .map((it) => it.contentDetails?.videoId || it.snippet?.resourceId?.videoId)
    .filter(Boolean);

  const rawVideos = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const qs = new URLSearchParams({
      part: 'snippet,contentDetails,statistics,status,topicDetails',
      id: batch.join(','),
    });
    const vResp = await fetchJson(`https://www.googleapis.com/youtube/v3/videos?${qs.toString()}`, token);
    if (vResp?.items?.length) rawVideos.push(...vResp.items);
  }

  const videos = rawVideos.map((v) => {
    const snippet = v.snippet || {};
    const stats = v.statistics || {};
    const content = v.contentDetails || {};
    const status = v.status || {};
    const durationSeconds = parseIsoDurationSeconds(content.duration);
    const views = Number(stats.viewCount || 0);
    const likes = Number(stats.likeCount || 0);
    const comments = Number(stats.commentCount || 0);
    const description = snippet.description || '';
    const tags = Array.isArray(snippet.tags) ? snippet.tags : [];

    return {
      id: v.id,
      url: `https://youtu.be/${v.id}`,
      publishedAt: snippet.publishedAt || null,
      title: snippet.title || '',
      titleLength: (snippet.title || '').length,
      description,
      descriptionLength: description.length,
      hashtagCount: countHashtags(description),
      tags,
      tagCount: tags.length,
      categoryId: snippet.categoryId || null,
      defaultLanguage: snippet.defaultLanguage || null,
      defaultAudioLanguage: snippet.defaultAudioLanguage || null,
      durationIso: content.duration || null,
      durationSeconds,
      durationFormatted: formatDuration(durationSeconds),
      definition: content.definition || null,
      caption: content.caption || null,
      licensedContent: Boolean(content.licensedContent),
      views,
      likes,
      comments,
      likeRatePercent: views > 0 ? Number(((likes / views) * 100).toFixed(2)) : 0,
      commentRatePercent: views > 0 ? Number(((comments / views) * 100).toFixed(2)) : 0,
      privacyStatus: status.privacyStatus || null,
      madeForKids: Boolean(status.madeForKids),
      selfDeclaredMadeForKids: Boolean(status.selfDeclaredMadeForKids),
      embeddable: status.embeddable ?? null,
      license: status.license || null,
      topicCategories: v.topicDetails?.topicCategories || [],
    };
  });

  // 5. YouTube Analytics API v2
  let analytics = null;
  let analyticsError = null;
  const safeQueryAnalytics = async (label, paramsObj) => {
    try {
      return await queryAnalytics(token, paramsObj);
    } catch (err) {
      return { error: `${label}: ${err.message}` };
    }
  };

  try {
    const commonMetrics =
      'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost';
    const monthEndDate = `${serverDate.slice(0, 7)}-01`;

    const [
      lifetimeTotals,
      last365DaysTotals,
      perVideo,
      trafficSources,
      topCountries,
      deviceTypes,
      playbackLocations,
      demographics,
      monthlyTrend,
    ] = await Promise.all([
      queryAnalytics(token, {
        startDate: '2021-10-18',
        endDate: serverDate,
        metrics: commonMetrics,
      }),
      queryAnalytics(token, {
        startDate: start365,
        endDate: serverDate,
        metrics: commonMetrics,
      }),
      queryAnalytics(token, {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'video',
        metrics:
          'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained',
        sort: '-estimatedMinutesWatched',
        maxResults: '50',
      }),
      queryAnalytics(token, {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'insightTrafficSourceType',
        metrics: 'views,estimatedMinutesWatched',
        sort: '-views',
      }),
      queryAnalytics(token, {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'country',
        metrics: 'views,estimatedMinutesWatched,averageViewPercentage',
        sort: '-views',
        maxResults: '15',
      }),
      safeQueryAnalytics('deviceTypes', {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'deviceType',
        metrics: 'views,estimatedMinutesWatched',
        sort: '-views',
      }),
      safeQueryAnalytics('playbackLocations', {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'insightPlaybackLocationType',
        metrics: 'views,estimatedMinutesWatched',
        sort: '-views',
      }),
      safeQueryAnalytics('demographics', {
        startDate: '2021-10-18',
        endDate: serverDate,
        dimensions: 'ageGroup,gender',
        metrics: 'viewerPercentage',
        sort: 'gender,ageGroup',
      }),
      safeQueryAnalytics('monthlyTrend', {
        startDate: '2021-10-01',
        endDate: monthEndDate,
        dimensions: 'month',
        metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
        sort: 'month',
      }),
    ]);

    analytics = {
      dateRange: {
        lifetimeStart: '2021-10-18',
        last365Start: start365,
        endDate: serverDate,
        monthEndDate,
      },
      lifetimeTotals,
      last365DaysTotals,
      perVideo,
      trafficSources,
      topCountries,
      deviceTypes,
      playbackLocations,
      demographics,
      monthlyTrend,
    };
  } catch (err) {
    analyticsError = err.message;
  }

  const output = {
    generatedAtUtc: new Date().toISOString(),
    serverDate,
    channel,
    playlists,
    videoCount: videos.length,
    videos,
    analytics,
    analyticsError,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');

  console.log(`Audit data written to ${OUTPUT_PATH}`);
  console.log(`Server Date (UTC): ${serverDate}`);
  console.log(`Channel: ${channel.snippet?.title} (${channel.snippet?.customUrl || channel.id})`);
  console.log(`Videos fetched: ${videos.length}`);
  console.log(`Playlists fetched: ${playlists.length}`);
  if (analyticsError) {
    console.log(`Analytics API Error: ${analyticsError}`);
  } else {
    console.log('Analytics API: SUCCESS');
  }
}

main().catch((err) => {
  console.error(`Audit failed: ${err.message}`);
  process.exit(1);
});
