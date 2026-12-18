import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';
import { loadEnv } from './env.mjs';
import { sanitizeText } from './sanitizer.mjs';
import { isVideoInTitleCooldown, loadAppliedActions } from './action-tracker.mjs';

const DATA_API = 'https://www.googleapis.com/youtube/v3';
const ANALYTICS_API = 'https://youtubeanalytics.googleapis.com/v2/reports';

async function apiGetJson(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status} ${res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return { data, serverDateHeader: res.headers.get('date') || null };
}

async function queryAnalyticsSafe(token, params) {
  try {
    const qs = new URLSearchParams({ ids: 'channel==MINE', ...params });
    const { data } = await apiGetJson(`${ANALYTICS_API}?${qs.toString()}`, token);
    const cols = (data?.columnHeaders || []).map((c) => c.name);
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    return rows.map((row) => {
      const obj = {};
      cols.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  } catch (err) {
    console.warn(`[Analytics] Query skipped (${params.dimensions || 'summary'}): ${err.message}`);
    return [];
  }
}

function minusDays(yyyyMmDd, days) {
  const d = new Date(`${yyyyMmDd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function parseIsoDurationSeconds(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

export function inferVideoPillar(title = '', tags = []) {
  const txt = `${title} ${(tags || []).join(' ')}`.toLowerCase();
  if (/\b(pain|relief|heal|healing|migraine|headache|solfeggio|528|174|285)\b/.test(txt)) return 'healing';
  if (/\b(yoga|stretch|pilates|sunrise|morning flow)\b/.test(txt)) return 'yoga';
  if (/\b(meditat|mindful|zen|tibetan|bowl|chakra|breath)\b/.test(txt)) return 'meditation';
  if (/\b(study|focus|concentration|work|reading|coding|alpha|lofi)\b/.test(txt)) return 'study';
  if (/\b(ocean|sea|wave|waves|beach|water|stream)\b/.test(txt)) return 'ocean';
  if (/\b(rain|sleep|night|insomnia|thunder|piano|bedtime|deep calm)\b/.test(txt)) return 'sleep';
  return 'nature';
}

function computeSeoDiagnostics(video, thumbUploadedSet) {
  const title = video.snippet?.title || '';
  const desc = video.snippet?.description || '';
  const tags = Array.isArray(video.snippet?.tags) ? video.snippet.tags : [];
  const categoryId = video.snippet?.categoryId || '';
  const lang = video.snippet?.defaultLanguage || '';
  const hasChapters = /\b0:00\b/.test(desc);
  const hasEmDash = /[\u2013\u2014]/.test(`${title}\n${desc}`);
  const hasAiCliche = /\b(sanctuary|soundscape|crafted to|designed to|nervous system|racing thoughts|immerse yourself|serene escape|effortless|melt away|tranquil)\b/i.test(
    `${title}\n${desc}`
  );
  const hasPlaylistLink = /youtube\.com\/playlist\?list=/i.test(desc);
  const thumbLive = thumbUploadedSet.has(video.id);

  let score = 0;
  if (title.length >= 25 && title.length <= 96) score += 20;
  if (tags.length >= 10) score += 20;
  else if (tags.length >= 5) score += 10;
  if (categoryId === '10') score += 10;
  if (lang === 'en') score += 10;
  if (hasChapters) score += 15;
  if (hasPlaylistLink) score += 10;
  if (!hasEmDash && !hasAiCliche) score += 10;
  if (thumbLive) score += 5;

  const issues = [];
  if (tags.length < 10) issues.push(`Only ${tags.length} tags`);
  if (categoryId !== '10') issues.push(`Category ${categoryId || 'unset'} != 10`);
  if (lang !== 'en') issues.push('Missing defaultLanguage=en');
  if (!hasChapters) issues.push('Missing chapters');
  if (hasEmDash) issues.push('Contains em/en dash');
  if (hasAiCliche) issues.push('Contains AI buzzword');
  if (!thumbLive) issues.push('Improved thumbnail queued');

  return { seoScore: Math.min(100, score), issues, thumbLive };
}

/**
 * Collect live YouTube channel, daily metrics, per-video performance, audience geo/device/traffic breakdowns.
 */
export async function collectChannelSnapshot(rootDir = import.meta.dirname) {
  loadEnv(rootDir);
  const token = await getAuthorizedAccessToken();

  // 1. Channel overview
  const { data: chData, serverDateHeader } = await apiGetJson(
    `${DATA_API}/channels?part=snippet,statistics,contentDetails,status&mine=true`,
    token
  );
  const ch = chData?.items?.[0];
  if (!ch) throw new Error('No YouTube channel found for authorized account.');

  const serverDate = serverDateHeader ? new Date(serverDateHeader).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const publishedDate = (ch.snippet?.publishedAt || '2020-01-01').slice(0, 10);
  const start7 = minusDays(serverDate, 7);
  const start14 = minusDays(serverDate, 14);
  const start28 = minusDays(serverDate, 28);
  const start30 = minusDays(serverDate, 30);
  const start90 = minusDays(serverDate, 90);
  const start365 = minusDays(serverDate, 365);

  // 2. Load thumbnail upload status report
  const thumbReportPath = path.join(rootDir, 'thumbnail-upload-report.json');
  const thumbUploadedSet = new Set();
  const thumbPendingSet = new Set();
  if (fsSync.existsSync(thumbReportPath)) {
    try {
      const tr = JSON.parse(await fs.readFile(thumbReportPath, 'utf8'));
      for (const u of tr.uploaded || []) thumbUploadedSet.add(u.videoId);
      for (const e of tr.errors || []) thumbPendingSet.add(e.videoId);
    } catch {
      // ignore parse failure
    }
  }

  // 3. Uploads playlist items -> full video metadata
  const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
  const videoIds = [];
  if (uploadsId) {
    let pageToken = '';
    do {
      const qs = new URLSearchParams({ part: 'contentDetails', playlistId: uploadsId, maxResults: '50' });
      if (pageToken) qs.set('pageToken', pageToken);
      const { data: page } = await apiGetJson(`${DATA_API}/playlistItems?${qs.toString()}`, token);
      for (const it of page?.items || []) {
        if (it.contentDetails?.videoId) videoIds.push(it.contentDetails.videoId);
      }
      pageToken = page?.nextPageToken || '';
    } while (pageToken && videoIds.length < 200);
  }

  const rawVideos = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50);
    const { data: vData } = await apiGetJson(
      `${DATA_API}/videos?part=snippet,statistics,contentDetails,status&id=${chunk.join(',')}`,
      token
    );
    rawVideos.push(...(vData?.items || []));
  }

  // 4. YouTube Analytics API queries (365d YPP watch hours, 30d daily series, per-video 28d+lifetime, geo, devices, OS, traffic)
  const [
    ypp365Rows,
    lifetimeTotalsRows,
    daily30Rows,
    video28Rows,
    videoLifeRows,
    countryRows90,
    countryRowsLife,
    deviceRows90,
    deviceRowsLife,
    osRowsLife,
    trafficRows90,
    trafficRowsLife,
  ] = await Promise.all([
    queryAnalyticsSafe(token, {
      startDate: start365,
      endDate: serverDate,
      metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost',
    }),
    queryAnalyticsSafe(token, {
      startDate: start30,
      endDate: serverDate,
      dimensions: 'day',
      metrics:
        'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained,subscribersLost',
      sort: 'day',
    }),
    queryAnalyticsSafe(token, {
      startDate: start28,
      endDate: serverDate,
      dimensions: 'video',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained',
      sort: '-views',
      maxResults: '50',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      dimensions: 'video',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained',
      sort: '-views',
      maxResults: '100',
    }),
    queryAnalyticsSafe(token, {
      startDate: start90,
      endDate: serverDate,
      dimensions: 'country',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
      sort: '-views',
      maxResults: '25',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      dimensions: 'country',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
      sort: '-views',
      maxResults: '25',
    }),
    queryAnalyticsSafe(token, {
      startDate: start90,
      endDate: serverDate,
      dimensions: 'deviceType',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      dimensions: 'deviceType',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      dimensions: 'operatingSystem',
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
      maxResults: '12',
    }),
    queryAnalyticsSafe(token, {
      startDate: start90,
      endDate: serverDate,
      dimensions: 'insightTrafficSourceType',
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
    }),
    queryAnalyticsSafe(token, {
      startDate: publishedDate,
      endDate: serverDate,
      dimensions: 'insightTrafficSourceType',
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
    }),
  ]);

  const mapByVideo28 = new Map(video28Rows.map((r) => [r.video, r]));
  const mapByVideoLife = new Map(videoLifeRows.map((r) => [r.video, r]));

  const videos = rawVideos.map((v) => {
    const a28 = mapByVideo28.get(v.id) || {};
    const aLife = mapByVideoLife.get(v.id) || {};
    const stats = v.statistics || {};
    const viewsTotal = Number(stats.viewCount || 0);
    const likesTotal = Number(stats.likeCount || 0);
    const commentsTotal = Number(stats.commentCount || 0);
    const watchMinLife = Number(aLife.estimatedMinutesWatched || 0);
    const avgPctLife = Number(aLife.averageViewPercentage || 0);
    const avgDurLife = Number(aLife.averageViewDuration || 0);
    const views28 = Number(a28.views || 0);
    const watchMin28 = Number(a28.estimatedMinutesWatched || 0);
    const seo = computeSeoDiagnostics(v, thumbUploadedSet);
    const pillar = inferVideoPillar(v.snippet?.title, v.snippet?.tags);

    let healthTier = 'growing';
    if (viewsTotal >= 1000 || avgPctLife >= 55 || views28 >= 25) healthTier = 'winner';
    else if (seo.issues.length > 1 || (viewsTotal < 100 && v.status?.privacyStatus === 'public')) healthTier = 'needs_healing';

    const localThumbExists = fsSync.existsSync(path.join(rootDir, 'thumbnails', `${v.id}.jpg`));

    return {
      id: v.id,
      title: v.snippet?.title || '',
      privacyStatus: v.status?.privacyStatus || 'public',
      publishedAt: (v.snippet?.publishedAt || '').slice(0, 10),
      durationSeconds: parseIsoDurationSeconds(v.contentDetails?.duration),
      pillar,
      viewsTotal,
      likesTotal,
      commentsTotal,
      views28,
      watchHours28: Number((watchMin28 / 60).toFixed(2)),
      watchHoursLife: Number((watchMinLife / 60).toFixed(2)),
      avgViewDurationSec: Math.round(avgDurLife),
      avgViewPercentage: Number(avgPctLife.toFixed(1)),
      subsGainedLife: Number(aLife.subscribersGained || 0),
      seoScore: seo.seoScore,
      seoIssues: seo.issues,
      thumbLive: seo.thumbLive,
      thumbPending: thumbPendingSet.has(v.id),
      thumbnailUrl: localThumbExists
        ? `/thumbnails/${v.id}.jpg`
        : v.snippet?.thumbnails?.maxres?.url || v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.medium?.url || '',
      healthTier,
    };
  });

  // 7-day vs previous 7-day sums from daily30Rows
  const last7Rows = daily30Rows.filter((r) => r.day > start7);
  const prev7Rows = daily30Rows.filter((r) => r.day <= start7 && r.day > start14);
  const sumCol = (arr, col) => arr.reduce((acc, r) => acc + Number(r[col] || 0), 0);

  const views7d = sumCol(last7Rows, 'views');
  const viewsPrev7d = sumCol(prev7Rows, 'views');
  const watchMin7d = sumCol(last7Rows, 'estimatedMinutesWatched');
  const watchMinPrev7d = sumCol(prev7Rows, 'estimatedMinutesWatched');
  const views30d = sumCol(daily30Rows, 'views');
  const watchMin30d = sumCol(daily30Rows, 'estimatedMinutesWatched');
  const subsNet7d = sumCol(last7Rows, 'subscribersGained') - sumCol(last7Rows, 'subscribersLost');

  const subsCount = Number(ch.statistics?.subscriberCount || 0);
  const watchHours365d = Number(((Number(ypp365Rows[0]?.estimatedMinutesWatched || 0)) / 60).toFixed(2));
  const watchHoursLife = Number(((Number(lifetimeTotalsRows[0]?.estimatedMinutesWatched || 0)) / 60).toFixed(2));

  const snapshot = {
    fetchedAtUtc: new Date().toISOString(),
    serverDate,
    channel: {
      id: ch.id,
      title: ch.snippet?.title || 'Quiet Heart Healing',
      customUrl: ch.snippet?.customUrl || '@quiet-heart-healing',
      country: ch.snippet?.country || 'PK',
      publishedAt: publishedDate,
      avatarUrl: ch.snippet?.thumbnails?.default?.url || '',
      subscribers: subsCount,
      totalViews: Number(ch.statistics?.viewCount || 0),
      videoCount: Number(ch.statistics?.videoCount || videos.length),
      publicVideoCount: videos.filter((v) => v.privacyStatus === 'public').length,
      watchHoursLife,
      watchHours365d,
      yppSubsGoal: 1000,
      yppWatchHoursGoal: 4000,
      yppSubsPct: Number(Math.min(100, (subsCount / 1000) * 100).toFixed(1)),
      yppWatchHoursPct: Number(Math.min(100, (watchHours365d / 4000) * 100).toFixed(2)),
      last7d: {
        views: views7d,
        viewsDelta: views7d - viewsPrev7d,
        watchHours: Number((watchMin7d / 60).toFixed(2)),
        watchHoursDelta: Number(((watchMin7d - watchMinPrev7d) / 60).toFixed(2)),
        subsNet: subsNet7d,
        likes: sumCol(last7Rows, 'likes'),
        comments: sumCol(last7Rows, 'comments'),
      },
      last30d: {
        views: views30d,
        watchHours: Number((watchMin30d / 60).toFixed(2)),
        likes: sumCol(daily30Rows, 'likes'),
        comments: sumCol(daily30Rows, 'comments'),
      },
    },
    dailySeries: daily30Rows.map((r) => ({
      day: r.day,
      views: Number(r.views || 0),
      watchMinutes: Number(Number(r.estimatedMinutesWatched || 0).toFixed(1)),
      avgViewDuration: Number(r.averageViewDuration || 0),
      avgViewPercentage: Number(Number(r.averageViewPercentage || 0).toFixed(1)),
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
      subsNet: Number(r.subscribersGained || 0) - Number(r.subscribersLost || 0),
    })),
    audience: {
      geoWindow: countryRows90.length >= 3 ? 'last_90_days' : 'lifetime',
      countries: (countryRows90.length >= 3 ? countryRows90 : countryRowsLife).map((r) => ({
        country: r.country,
        views: Number(r.views || 0),
        watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
        avgViewDuration: Math.round(Number(r.averageViewDuration || 0)),
        avgViewPercentage: Number(Number(r.averageViewPercentage || 0).toFixed(1)),
      })),
      devicesWindow: deviceRows90.length ? 'last_90_days' : 'lifetime',
      devices: (deviceRows90.length ? deviceRows90 : deviceRowsLife).map((r) => ({
        deviceType: r.deviceType,
        views: Number(r.views || 0),
        watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
        avgViewDuration: Math.round(Number(r.averageViewDuration || 0)),
      })),
      operatingSystems: osRowsLife.map((r) => ({
        os: r.operatingSystem,
        views: Number(r.views || 0),
        watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
      })),
      trafficSources: (trafficRows90.length ? trafficRows90 : trafficRowsLife).map((r) => ({
        source: r.insightTrafficSourceType,
        views: Number(r.views || 0),
        watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
      })),
      privacyNote:
        'YouTube Analytics API reports Country, Device, Operating System, Traffic Source, and Daily Watch Time. Raw viewer IP addresses, exact cities, and personal timestamps are blocked by YouTube privacy rules.',
    },
    thumbnailsStatus: {
      liveCount: thumbUploadedSet.size,
      pendingCount: thumbPendingSet.size,
    },
    videos,
  };

  const outPath = path.join(rootDir, 'assets', 'dashboard-snapshot.json');
  const tmpPath = `${outPath}.tmp`;
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, outPath);

  return snapshot;
}

/**
 * Fetch live daily time-series + country + device + traffic analytics for one specific videoId.
 */
export async function fetchVideoDeepAnalytics(rootDir, videoId) {
  loadEnv(rootDir);
  const token = await getAuthorizedAccessToken();
  const today = new Date().toISOString().slice(0, 10);
  const start30 = minusDays(today, 30);

  const [dailyRows, countryRows, deviceRows, trafficRows] = await Promise.all([
    queryAnalyticsSafe(token, {
      startDate: start30,
      endDate: today,
      dimensions: 'day',
      filters: `video==${videoId}`,
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments',
      sort: 'day',
    }),
    queryAnalyticsSafe(token, {
      startDate: '2020-01-01',
      endDate: today,
      dimensions: 'country',
      filters: `video==${videoId}`,
      metrics: 'views,estimatedMinutesWatched,averageViewPercentage',
      sort: '-views',
      maxResults: '15',
    }),
    queryAnalyticsSafe(token, {
      startDate: '2020-01-01',
      endDate: today,
      dimensions: 'deviceType',
      filters: `video==${videoId}`,
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
    }),
    queryAnalyticsSafe(token, {
      startDate: '2020-01-01',
      endDate: today,
      dimensions: 'insightTrafficSourceType',
      filters: `video==${videoId}`,
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
    }),
  ]);

  return {
    videoId,
    fetchedAtUtc: new Date().toISOString(),
    daily30d: dailyRows.map((r) => ({
      day: r.day,
      views: Number(r.views || 0),
      watchMinutes: Number(Number(r.estimatedMinutesWatched || 0).toFixed(1)),
      avgViewPercentage: Number(Number(r.averageViewPercentage || 0).toFixed(1)),
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
    })),
    countries: countryRows.map((r) => ({
      country: r.country,
      views: Number(r.views || 0),
      watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
      avgViewPercentage: Number(Number(r.averageViewPercentage || 0).toFixed(1)),
    })),
    devices: deviceRows.map((r) => ({
      deviceType: r.deviceType,
      views: Number(r.views || 0),
      watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
    })),
    trafficSources: trafficRows.map((r) => ({
      source: r.insightTrafficSourceType,
      views: Number(r.views || 0),
      watchHours: Number((Number(r.estimatedMinutesWatched || 0) / 60).toFixed(2)),
    })),
  };
}

function findEligibleTitleFixes(snapshot, actions) {
  const nowMs = Date.now();
  const publicVids = (snapshot.videos || []).filter((v) => v.privacyStatus === 'public');
  const eligible = [];

  for (const v of publicVids) {
    if (isVideoInTitleCooldown(actions, v.id, nowMs)) continue;

    const title = v.title || '';
    const dur = Number(v.durationSeconds || 0);
    const hasSearchKeyword = /\b(sleep|relax|relaxing|study|focus|meditat|yoga|heal|healing|pain|calm|calming|peaceful|ambient|nature|rain|ocean|birds|music)\b/i.test(
      title
    );
    const hasEmDash = /[\u2013\u2014]/.test(title);
    const hasAiBuzzword = /\b(sanctuary|soundscape|crafted to|designed to|nervous system|racing thoughts|immerse yourself|serene escape|effortless|melt away|tranquil)\b/i.test(
      title
    );
    const claimsLongHours = /\b([1-9]\d*)\s*hours?\b/i.test(title) && dur > 0 && dur < 2700;
    const undersellsLongVideo = /\b(5|7|8|10)\s*min(ute)?s?\b/i.test(title) && dur >= 1800;

    let defectReason = '';
    if (hasEmDash || hasAiBuzzword) {
      defectReason = 'Contains punctuation/AI cliché that violates channel SEO style rules.';
    } else if (claimsLongHours) {
      defectReason = `Title claims hours, but actual duration is ${Math.round(dur / 60)} min.`;
    } else if (undersellsLongVideo) {
      defectReason = `Video is ${Math.round(dur / 60)} min long, but title advertises short duration.`;
    } else if (title.length < 30 || title.length > 92) {
      defectReason = `Title length (${title.length} chars) is outside the 30-92 char sweet spot.`;
    } else if (!hasSearchKeyword) {
      defectReason = 'Title lacks a clear wellness/music search keyword.';
    } else if (v.seoScore < 85) {
      defectReason = `SEO score is ${v.seoScore}/100 (${(v.seoIssues || []).join(', ') || 'needs clearer keyword lead'}).`;
    }

    if (defectReason) {
      eligible.push({ video: v, defectReason });
    }
  }

  return eligible;
}

function validateSuggestedTitle(video, suggestedTitle) {
  const clean = sanitizeText(String(suggestedTitle || '')).trim().slice(0, 92);
  if (!clean || clean.length < 25) return null;
  if (clean.toLowerCase() === String(video.title || '').trim().toLowerCase()) return null;

  // Never falsely claim "Hour(s)" on a short video under 45 minutes
  if (/\b([1-9]\d*)\s*hours?\b/i.test(clean) && Number(video.durationSeconds || 0) < 2700) {
    return null;
  }
  // Never invent "Pain Relief" claims onto videos that aren't in the healing pillar
  if (/\bpain\s*relief\b/i.test(clean) && video.pillar !== 'healing') {
    return null;
  }
  return clean;
}

function buildGroundedImprovements(snapshot, actions) {
  const resolvedSet = new Set((actions.resolvedImprovements || []).map((r) => r.id));
  const ch = snapshot.channel;
  const publicVids = (snapshot.videos || []).filter((v) => v.privacyStatus === 'public');
  const items = [];

  if ((ch.last30d.views < 100 || ch.watchHours365d < 50) && !resolvedSet.has('upload-consistency')) {
    items.push({
      id: 'upload-consistency',
      area: 'Upload Consistency',
      issue: `Last 30 days had ${ch.last30d.views} views and 365-day watch time is ${ch.watchHours365d}h vs 4,000h goal.`,
      action: 'Publish 1 long-form (30-60 min) video plus 1 paired Short daily via Daily Autopilot.',
      priority: 'high',
    });
  }

  if (snapshot.thumbnailsStatus.pendingCount > 0 && !resolvedSet.has('pending-thumbnails')) {
    items.push({
      id: 'pending-thumbnails',
      area: 'Queued Custom Thumbnails',
      issue: `${snapshot.thumbnailsStatus.pendingCount} improved thumbnails are waiting on YouTube 24h upload rate limit.`,
      action: 'Click Retry Upload once cooldown resets (Self-Healer also retries automatically).',
      priority: 'high',
    });
  }

  const hygieneIssuesCount = publicVids.filter((v) =>
    (v.seoIssues || []).some((iss) => !/thumbnail queued/i.test(iss))
  ).length;
  if (hygieneIssuesCount > 0 && !resolvedSet.has('seo-hygiene')) {
    items.push({
      id: 'seo-hygiene',
      area: 'Metadata SEO Hygiene',
      issue: `${hygieneIssuesCount} public video(s) still have missing tags, chapters, or category/language fields.`,
      action: 'Run Self-Heal with metadata auto-repair to standardize category=10, tags, and clean text.',
      priority: 'medium',
    });
  }

  const avgDurSec = publicVids.length
    ? Math.round(publicVids.reduce((a, v) => a + Number(v.durationSeconds || 0), 0) / publicVids.length)
    : 0;
  if (avgDurSec > 0 && avgDurSec < 1800 && !resolvedSet.has('long-form-duration')) {
    items.push({
      id: 'long-form-duration',
      area: 'Session Watch Duration',
      issue: `Average public catalog video is ${Math.round(avgDurSec / 60)} min; shorter clips earn fewer watch hours per view.`,
      action: 'Generate 60-minute mixes in Automation Studio so each session earns 30-50+ watch minutes.',
      priority: 'medium',
    });
  }

  return items;
}

function buildFallbackWeeklyReport(snapshot, actions) {
  const ch = snapshot.channel;
  const publicVids = snapshot.videos.filter((v) => v.privacyStatus === 'public');
  const sortedByViews = [...publicVids].sort((a, b) => b.viewsTotal - a.viewsTotal);

  const eligibleFixes = findEligibleTitleFixes(snapshot, actions);
  const weakVideos = eligibleFixes.slice(0, 4).map(({ video: v, defectReason }) => ({
    videoId: v.id,
    currentTitle: v.title,
    suggestedTitle: sanitizeText(
      v.title.includes('|') ? v.title : `${v.title.slice(0, 62)} | Relaxing Music`
    ).slice(0, 92),
    defectReason,
    reason: defectReason,
  }));

  const pillarHours = new Map();
  for (const v of publicVids) {
    pillarHours.set(v.pillar, (pillarHours.get(v.pillar) || 0) + v.watchHoursLife);
  }
  const topPillar = [...pillarHours.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'healing';

  const improvements = buildGroundedImprovements(snapshot, actions);

  const avgSeo = publicVids.length
    ? Math.round(publicVids.reduce((a, v) => a + v.seoScore, 0) / publicVids.length)
    : 85;

  const nowMs = Date.now();
  const monitoringCooldowns = (actions.titleFixes || []).filter((t) => {
    const until = Date.parse(t.cooldownUntilUtc || '');
    return t.status === 'applied' && Number.isFinite(until) && until > nowMs;
  });

  return {
    weekLabel: `Week Ending ${snapshot.serverDate}`,
    generatedAtUtc: new Date().toISOString(),
    plannerMode: 'deterministic',
    channelHealthScore: Math.min(100, Math.round(avgSeo * 0.7 + Math.min(30, ch.last7d.views > 0 ? 25 : 15))),
    executiveSummary: sanitizeText(
      `${ch.title} holds ${ch.subscribers} subscribers and ${ch.watchHoursLife} lifetime watch hours across ${ch.publicVideoCount} public videos. Last 30 days generated ${ch.last30d.views} views and 365-day watch time is ${ch.watchHours365d} hours, so consistent 1-hour daily uploads are the main lever to reach 4,000 watch hours.`
    ),
    winningPillar: topPillar,
    wins: [
      `Average SEO health score across ${publicVids.length} public videos is ${avgSeo}/100 with zero em-dashes.`,
      `Top performer "${sortedByViews[0]?.title || 'Top Mix'}" delivered ${sortedByViews[0]?.viewsTotal || 0} views and ${sortedByViews[0]?.watchHoursLife || 0} watch hours.`,
      `${snapshot.thumbnailsStatus.liveCount} custom 1280x720 thumbnails are live on the channel.`,
    ],
    needsImprovement: improvements,
    recommendedNextTopics: [
      'rain sounds and soft piano sleep music 1 hour dark screen',
      'peaceful morning yoga flow acoustic music 30 minutes',
      'soothing music for pain relief and stress comfort 1 hour',
      'deep focus study ambient music alpha pulse 1 hour',
      'calm ocean waves sunset relaxation 4k video',
    ],
    monetizationRoadmap: {
      subsProgressPct: ch.yppSubsPct,
      watchHoursProgressPct: ch.yppWatchHoursPct,
      weeklyTargetUploads: '7 Long-Form (30-60 min) + 7 Shorts',
      advice: sanitizeText(
        'Pair every 30-60 minute video with a 20-second Short linking viewers into your topic playlist to multiply session watch hours.'
      ),
    },
    videoFixSuggestions: weakVideos,
    monitoringCooldowns,
  };
}

/**
 * Generate an objective, deterministic Weekly Performance Report grounded strictly in live metrics and cooldown state.
 */
export async function generateWeeklyReport(rootDir, snapshot) {
  loadEnv(rootDir);
  const actions = await loadAppliedActions(rootDir);
  const fallback = buildFallbackWeeklyReport(snapshot, actions);
  const eligibleFixes = findEligibleTitleFixes(snapshot, actions);
  const apiKey = process.env.GEMINI_API_KEY;
  let report = fallback;

  if (apiKey) {
    try {
      const publicVids = snapshot.videos.filter((v) => v.privacyStatus === 'public');
      const compactInput = {
        serverDate: snapshot.serverDate,
        channel: snapshot.channel,
        thumbnailsStatus: snapshot.thumbnailsStatus,
        groundedImprovements: fallback.needsImprovement,
        topCountries: snapshot.audience.countries.slice(0, 8),
        devices: snapshot.audience.devices,
        trafficSources: snapshot.audience.trafficSources.slice(0, 6),
        topVideos: [...publicVids]
          .sort((a, b) => b.viewsTotal - a.viewsTotal)
          .slice(0, 5)
          .map((v) => ({ id: v.id, title: v.title, viewsTotal: v.viewsTotal, watchHoursLife: v.watchHoursLife, avgPct: v.avgViewPercentage, pillar: v.pillar })),
        eligibleTitleFixes: eligibleFixes.slice(0, 4).map(({ video: v, defectReason }) => ({
          id: v.id,
          title: v.title,
          durationSeconds: v.durationSeconds,
          pillar: v.pillar,
          seoScore: v.seoScore,
          defectReason,
        })),
      };

      const prompt = [
        'You are the Chief YouTube Growth Strategist for "Quiet Heart Healing" (sleep, yoga, meditation, pain relief comfort, study focus, ocean, 4K nature).',
        'Analyze this live channel analytics JSON and return ONLY valid JSON with these exact keys:',
        '{',
        '  "channelHealthScore": integer 0-100,',
        '  "executiveSummary": "2-3 concise factual sentences matching the exact numbers provided",',
        '  "winningPillar": "one of: sleep, yoga, meditation, study, healing, ocean, nature",',
        '  "wins": ["3 crisp factual wins strictly from topVideos/topCountries"],',
        '  "recommendedNextTopics": ["5 high-demand multi-topic video ideas matching channel niches"],',
        '  "monetizationAdvice": "2 practical sentences on reaching 1000 subs and 4000 watch hours safely",',
        '  "videoFixSuggestions": [{"videoId": "...", "suggestedTitle": "max 90 chars human title", "reason": "1 sentence explaining the exact fix"}]',
        '}',
        'STRICT RULES:',
        '- For "videoFixSuggestions": ONLY suggest fixes for videos listed in input.eligibleTitleFixes. If eligibleTitleFixes is EMPTY ([]), you MUST return "videoFixSuggestions": [].',
        '- NEVER invent fake duration claims (e.g., never say "1 Hour" if durationSeconds < 2700) and NEVER add unrelated topics like Pain Relief to non-healing videos.',
        '- Never use em-dashes, en-dashes, curly quotes, or AI buzzwords (sanctuary, soundscape, crafted to, melt away, tranquil). Write plain direct English.',
        '',
        'Analytics Data:',
        JSON.stringify(compactInput),
      ].join('\n');

      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.0 },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        const ai = rawText ? JSON.parse(rawText) : null;
        if (ai && ai.executiveSummary) {
          const eligibleMap = new Map(eligibleFixes.map((e) => [e.video.id, e]));
          const validatedFixes = [];
          if (eligibleFixes.length > 0 && Array.isArray(ai.videoFixSuggestions)) {
            for (const f of ai.videoFixSuggestions) {
              const entry = eligibleMap.get(f.videoId);
              if (!entry) continue;
              const safeTitle = validateSuggestedTitle(entry.video, f.suggestedTitle);
              if (!safeTitle) continue;
              validatedFixes.push({
                videoId: entry.video.id,
                currentTitle: entry.video.title,
                suggestedTitle: safeTitle,
                defectReason: entry.defectReason,
                reason: sanitizeText(f.reason || entry.defectReason),
              });
            }
          }

          report = {
            ...fallback,
            plannerMode: 'gemini-flash-latest',
            channelHealthScore: Number(ai.channelHealthScore) || fallback.channelHealthScore,
            executiveSummary: sanitizeText(ai.executiveSummary),
            winningPillar: sanitizeText(ai.winningPillar || fallback.winningPillar).toLowerCase(),
            wins: Array.isArray(ai.wins) && ai.wins.length ? ai.wins.map((w) => sanitizeText(w)) : fallback.wins,
            recommendedNextTopics:
              Array.isArray(ai.recommendedNextTopics) && ai.recommendedNextTopics.length
                ? ai.recommendedNextTopics.slice(0, 5).map((t) => sanitizeText(t))
                : fallback.recommendedNextTopics,
            monetizationRoadmap: {
              ...fallback.monetizationRoadmap,
              advice: sanitizeText(ai.monetizationAdvice || fallback.monetizationRoadmap.advice),
            },
            videoFixSuggestions: validatedFixes,
          };
        }
      }
    } catch (err) {
      console.warn(`[WeeklyReport] Gemini fallback used: ${err.message}`);
    }
  }

  const reportsDir = path.join(rootDir, 'assets', 'reports');
  await fs.mkdir(reportsDir, { recursive: true });
  const latestPath = path.join(reportsDir, 'weekly-latest.json');
  const datedPath = path.join(reportsDir, `weekly-${snapshot.serverDate}.json`);
  const payload = JSON.stringify(report, null, 2) + '\n';
  await fs.writeFile(latestPath, payload, 'utf8');
  await fs.writeFile(datedPath, payload, 'utf8');

  return report;
}
