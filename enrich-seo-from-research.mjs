import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = 'UCPSD9bwe8V55OrLxt4K2LRw';
const REPORT_PATH = path.join(import.meta.dirname, 'seo-enrichment-report.json');

const SLEEP_IDS = new Set(['PVKWwF-c-kc', 'zlZ3bbX_kP0', '66IcEmHl0ak', 'HhYh3aOJQ9E', 'ee3bJI8jdp8', 'XmHyjEVBLDk']);
const NATURE_IDS = new Set([
  'cfhMLDOs1uE',
  'Y2JsmJBje-M',
  'DiFatc4QRXs',
  'fTS7_A8zsF4',
  'Ra6A_qf0GWY',
  'GhdRoDS-i1Q',
  'r8ttewRx4Rc',
  'EQvWIy_S6ZQ',
  '2ckZT-uQKr4',
]);
const STUDY_IDS = new Set(['W_sQDa4P3nQ', 'VwDKCHABP4s', 'YBKDxS8e0iA', 'kJOBWX4TPnw']);
const MEDITATION_IDS = new Set(['4YbYWNQFCgo', '7m1o-_DmWQE', 'DgHyeVfdcuA', 'Wawkdxm6cwY', 'PKJOCemW96M']);

const SLEEP_TAGS = [
  'rain sounds for sleeping',
  'sleep sounds',
  'soothing music',
  'piano music for sleeping',
  'calming sleep music',
];
const NATURE_TAGS = ['4k video', 'relaxation film', 'scenic relaxation', 'nature 4k', 'spa music', 'calming music'];
const STUDY_TAGS = [
  'ambient study music',
  'concentration music',
  'music for studying',
  'focus music',
  'study music for concentration',
];
const MEDITATION_TAGS = ['meditation music', 'soothing music', 'peaceful music', 'relaxing music', 'stress relief music'];

const ENRICHED_CHANNEL_KEYWORDS =
  '"relaxing music" "sleep music" "4k nature relaxation" "scenic relaxation" "relaxation film" "nature 4k" "meditation music" "study focus music" "ambient study music" "concentration music" "rain sounds for sleeping" "deep sleep music" "piano rain sounds" "stress relief music" "yoga music" "calming nature sounds" "peaceful instrumental music" "mindfulness meditation" "ambient sleep sounds" "random stars"';

async function ytRequest(token, method, apiPath, bodyObj = null) {
  const url = `${API_BASE}/${apiPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(bodyObj ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(bodyObj ? { body: JSON.stringify(bodyObj) } : {}),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

function getExtraTagsForVideo(videoId) {
  if (SLEEP_IDS.has(videoId)) return SLEEP_TAGS;
  if (NATURE_IDS.has(videoId)) return NATURE_TAGS;
  if (STUDY_IDS.has(videoId)) return STUDY_TAGS;
  if (MEDITATION_IDS.has(videoId)) return MEDITATION_TAGS;
  return NATURE_TAGS;
}

function estimateYouTubeTagLength(tags) {
  return tags.reduce((acc, t, idx) => {
    const quoted = /\s/.test(t) ? t.length + 2 : t.length;
    return acc + quoted + (idx > 0 ? 1 : 0);
  }, 0);
}

function mergeTagsSafely(existingTags, extraTags, maxWeight = 440) {
  const merged = [];
  const seen = new Set();

  for (const t of [...existingTags, ...extraTags]) {
    const cleaned = String(t).replace(/[<>]/g, '').trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;

    const candidate = [...merged, cleaned];
    if (estimateYouTubeTagLength(candidate) > maxWeight) continue;

    seen.add(key);
    merged.push(cleaned);
  }
  return merged;
}

async function main() {
  const token = await getAuthorizedAccessToken();

  // 1. Fetch channel uploads playlist & existing brandingSettings
  const chResp = await ytRequest(token, 'GET', 'channels?part=brandingSettings,contentDetails&mine=true');
  const channel = chResp?.items?.[0];
  if (!channel) throw new Error('No channel found for mine=true');

  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) throw new Error('Missing uploads playlist ID');

  // 2. Fetch all uploaded video IDs
  const videoIds = [];
  let pageToken = '';
  do {
    const qs = new URLSearchParams({
      part: 'contentDetails',
      playlistId: uploadsPlaylistId,
      maxResults: '50',
    });
    if (pageToken) qs.set('pageToken', pageToken);
    const page = await ytRequest(token, 'GET', `playlistItems?${qs.toString()}`);
    for (const item of page?.items || []) {
      if (item.contentDetails?.videoId) videoIds.push(item.contentDetails.videoId);
    }
    pageToken = page?.nextPageToken || '';
  } while (pageToken);

  // 3. Fetch full snippet + status for all videos
  const videos = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const qs = new URLSearchParams({
      part: 'snippet,status',
      id: batch.join(','),
    });
    const resp = await ytRequest(token, 'GET', `videos?${qs.toString()}`);
    if (resp?.items?.length) videos.push(...resp.items);
  }

  const publicVideos = videos.filter((v) => v.status?.privacyStatus === 'public');
  const report = {
    enrichedAtUtc: new Date().toISOString(),
    updatedVideos: 0,
    channelUpdated: false,
    videos: [],
    errors: [],
  };

  // 4. Enrich each public video with research-backed tags & audio language
  for (const v of publicVideos) {
    const snippet = v.snippet || {};
    const existingTags = Array.isArray(snippet.tags) ? snippet.tags : [];
    const extraTags = getExtraTagsForVideo(v.id);
    const mergedTags = mergeTagsSafely(existingTags, extraTags);

    try {
      await ytRequest(token, 'PUT', 'videos?part=snippet', {
        id: v.id,
        snippet: {
          title: snippet.title,
          description: snippet.description,
          tags: mergedTags,
          categoryId: '10',
          defaultLanguage: 'en',
          defaultAudioLanguage: 'en-US',
        },
      });
      report.updatedVideos++;
      report.videos.push({
        id: v.id,
        title: snippet.title,
        previousTagCount: existingTags.length,
        newTagCount: mergedTags.length,
        estimatedTagWeight: estimateYouTubeTagLength(mergedTags),
        tags: mergedTags,
      });
      console.log(`ENRICHED ${v.id} (${existingTags.length} -> ${mergedTags.length} tags) | ${snippet.title}`);
    } catch (err) {
      console.error(`FAILED enriching ${v.id}: ${err.message}`);
      report.errors.push({ step: 'video_update', id: v.id, error: err.message });
    }
  }

  // 5. Enrich channel keywords while preserving description, trailer, and country
  const existingBranding = channel.brandingSettings?.channel || {};
  try {
    const chRes = await ytRequest(token, 'PUT', 'channels?part=brandingSettings', {
      id: CHANNEL_ID,
      brandingSettings: {
        channel: {
          description: existingBranding.description,
          keywords: ENRICHED_CHANNEL_KEYWORDS,
          unsubscribedTrailer: existingBranding.unsubscribedTrailer || 'cfhMLDOs1uE',
          country: existingBranding.country || 'PK',
        },
      },
    });
    report.channelUpdated = true;
    report.channelKeywords = chRes?.brandingSettings?.channel?.keywords || ENRICHED_CHANNEL_KEYWORDS;
    console.log('UPDATED channel keywords with research-backed terms.');
  } catch (err) {
    console.error(`FAILED updating channel keywords: ${err.message}`);
    report.errors.push({ step: 'channel_update', error: err.message });
  }

  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\nEnrichment report saved to ${REPORT_PATH}`);
  console.log(`Summary: updatedVideos=${report.updatedVideos}, channelUpdated=${report.channelUpdated}, errors=${report.errors.length}`);
  if (report.errors.length) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
});
