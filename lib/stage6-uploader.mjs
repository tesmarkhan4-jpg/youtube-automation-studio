import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';
import { getDataRoot } from './cloud-state.mjs';

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const UPLOAD_BASE = 'https://www.googleapis.com/upload/youtube/v3';
const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (multiple of 256 KB)

async function initResumableUpload({ token, videoBytesLength, seoPlan, privacyStatus, publishAt = null }) {
  const url = `${UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`;
  const effectivePrivacy = publishAt ? 'private' : privacyStatus;
  const statusBlock = {
    privacyStatus: effectivePrivacy,
    selfDeclaredMadeForKids: false,
  };
  if (publishAt) {
    statusBlock.publishAt = publishAt;
  }

  const metadata = {
    snippet: {
      title: seoPlan.title,
      description: seoPlan.description,
      tags: seoPlan.tags,
      categoryId: seoPlan.categoryId || '10',
      defaultLanguage: seoPlan.defaultLanguage || 'en',
      defaultAudioLanguage: seoPlan.defaultAudioLanguage || 'en-US',
    },
    status: statusBlock,
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(videoBytesLength),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify(metadata),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Resumable upload init failed (HTTP ${res.status}): ${errText}`);
  }

  const uploadUrl = res.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube did not return a resumable upload Location header.');
  }
  return uploadUrl;
}

async function uploadChunks({ uploadUrl, fileHandle, totalBytes }) {
  let offset = 0;
  while (offset < totalBytes) {
    const end = Math.min(offset + CHUNK_SIZE, totalBytes);
    const len = end - offset;
    const chunk = Buffer.allocUnsafe(len);
    const { bytesRead } = await fileHandle.read(chunk, 0, len, offset);
    const slice = bytesRead === len ? chunk : chunk.subarray(0, bytesRead);

    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': String(slice.length),
        'Content-Range': `bytes ${offset}-${offset + slice.length - 1}/${totalBytes}`,
        'Content-Type': 'video/mp4',
      },
      body: slice,
    });

    if (res.status === 200 || res.status === 201) {
      return res.json();
    }
    if (res.status !== 308) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Chunk upload failed at byte ${offset} (HTTP ${res.status}): ${errText}`);
    }

    offset += slice.length;
    const pct = ((offset / totalBytes) * 100).toFixed(0);
    console.log(`[Stage 6] Upload progress: ${pct}%`);
  }
  throw new Error('Upload reached EOF without completion response from YouTube.');
}

async function uploadThumbnailSafe({ token, videoId, thumbnailPath }) {
  const bytes = await fs.readFile(thumbnailPath);
  const url = `${UPLOAD_BASE}/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'image/jpeg',
      'Content-Length': String(bytes.length),
    },
    body: bytes,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { status: 'skipped_rate_limit', error: data?.error?.message || `HTTP ${res.status}` };
  }
  return { status: 'uploaded', url: data?.items?.[0]?.maxres?.url || data?.items?.[0]?.default?.url || null };
}

async function addToPlaylist({ token, videoId, playlistId }) {
  const res = await fetch(`${API_BASE}/playlistItems?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        playlistId,
        resourceId: { kind: 'youtube#video', videoId },
      },
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { status: 'failed', error: data?.error?.message || `HTTP ${res.status}` };
  }
  return { status: 'added', playlistItemId: data?.id || null };
}

async function queuePendingComment({ rootDir, videoId, commentText, publishAt, channelKey = 'ch1' }) {
  try {
    const dataRoot = getDataRoot(rootDir);
    const qPath = path.join(dataRoot, 'assets', 'pending-comments.json');
    let list = [];
    try {
      const existing = JSON.parse(await fs.readFile(qPath, 'utf8'));
      if (Array.isArray(existing)) list = existing;
    } catch {
      list = [];
    }
    if (!list.some((it) => it.videoId === videoId)) {
      list.unshift({
        videoId,
        channelKey: channelKey === 'ch2' ? 'ch2' : 'ch1',
        commentText,
        publishAt: publishAt || null,
        queuedAtUtc: new Date().toISOString(),
      });
    }
    await fs.mkdir(path.dirname(qPath), { recursive: true });
    await fs.writeFile(qPath, JSON.stringify(list.slice(0, 40), null, 2) + '\n', 'utf8');
    return { status: 'queued_for_publish', videoId, publishAt: publishAt || null };
  } catch (err) {
    return { status: 'failed', error: err?.message || 'queue write error' };
  }
}

async function postEngagementComment({ token, videoId, commentText }) {
  const res = await fetch(`${API_BASE}/commentThreads?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        videoId,
        topLevelComment: {
          snippet: { textOriginal: commentText },
        },
      },
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { status: 'failed', error: data?.error?.message || `HTTP ${res.status}` };
  }
  return { status: 'posted', commentId: data?.id || null };
}

function formatSrtTimestamp(sec) {
  const msTotal = Math.max(0, Math.round(Number(sec || 0) * 1000));
  const hrs = Math.floor(msTotal / 3_600_000);
  const mins = Math.floor((msTotal % 3_600_000) / 60_000);
  const secs = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtFromSpokenLines(lines, voiceDurationSec = 20, startOffsetSec = 0.25) {
  const cleanLines = (Array.isArray(lines) ? lines : []).map((l) => String(l || '').trim()).filter(Boolean);
  if (!cleanLines.length) return '';
  const totalChars = cleanLines.reduce((acc, l) => acc + Math.max(8, l.length), 0);
  const span = Math.max(cleanLines.length * 2.5, Number(voiceDurationSec || cleanLines.length * 4));
  let cursor = Number(startOffsetSec || 0.25);
  const blocks = [];

  for (let i = 0; i < cleanLines.length; i += 1) {
    const line = cleanLines[i];
    const dur = (Math.max(8, line.length) / totalChars) * span;
    const start = cursor;
    const end = cursor + dur;
    cursor = end;
    blocks.push(`${i + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${line}`);
  }
  return `${blocks.join('\n\n')}\n`;
}

export async function uploadCaptionsSafe({ token, videoId, srtText, language = 'en', name = 'English' }) {
  if (!videoId || !srtText || !srtText.trim()) return { status: 'skipped_empty' };
  const boundary = `rs_srt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metaJson = JSON.stringify({
    snippet: {
      videoId,
      language,
      name,
      isDraft: false,
    },
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metaJson}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/x-subrip; charset=UTF-8\r\n\r\n` +
    `${srtText}\r\n` +
    `--${boundary}--\r\n`;

  try {
    const res = await fetch(`${UPLOAD_BASE}/captions?part=snippet&uploadType=multipart`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { status: 'failed', error: data?.error?.message || `HTTP ${res.status}` };
    }
    return { status: 'uploaded', captionId: data?.id || null };
  } catch (err) {
    return { status: 'failed', error: err?.message || 'caption upload error' };
  }
}

/**
 * Stage 6: Resumable YouTube upload with full SEO, custom thumbnail, playlist assignment, and optional comment.
 */
export async function runStage6Uploader({
  jobDir,
  seoPlan,
  renderInfo,
  privacyStatus = 'unlisted',
  publishAt = null,
  postComment = false,
  channelKey = 'ch1',
}) {
  const effectiveChannel = channelKey || seoPlan?.channelKey || 'ch1';
  const effectivePrivacy = publishAt ? 'private' : privacyStatus;
  console.log(
    `\n[Stage 6] Uploading video to YouTube (${effectiveChannel}, privacy=${effectivePrivacy}${publishAt ? `, publishAt=${publishAt}` : ''})...`
  );
  const token = await getAuthorizedAccessToken(effectiveChannel);

  const stat = await fs.stat(renderInfo.finalVideoPath);
  const uploadUrl = await initResumableUpload({
    token,
    videoBytesLength: stat.size,
    seoPlan,
    privacyStatus,
    publishAt,
  });

  const fileHandle = await fs.open(renderInfo.finalVideoPath, 'r');
  let uploadedVideo;
  try {
    uploadedVideo = await uploadChunks({ uploadUrl, fileHandle, totalBytes: stat.size });
  } finally {
    await fileHandle.close();
  }

  const videoId = uploadedVideo.id;
  console.log(`[Stage 6] Video uploaded! https://youtu.be/${videoId}`);

  const thumbnailResult = renderInfo.thumbnailPath
    ? await uploadThumbnailSafe({ token, videoId, thumbnailPath: renderInfo.thumbnailPath })
    : { status: 'none' };
  console.log(`[Stage 6] Thumbnail status: ${thumbnailResult.status}`);

  const playlistResult = seoPlan.targetPlaylist?.id
    ? await addToPlaylist({ token, videoId, playlistId: seoPlan.targetPlaylist.id })
    : { status: 'none' };
  console.log(`[Stage 6] Playlist (${seoPlan.targetPlaylist?.label || 'none'}): ${playlistResult.status}`);

  let commentResult = { status: 'skipped' };
  if (postComment && seoPlan.pinnedComment) {
    if (publishAt) {
      commentResult = await queuePendingComment({
        rootDir: path.resolve(jobDir, '..', '..'),
        videoId,
        commentText: seoPlan.pinnedComment,
        publishAt,
        channelKey: effectiveChannel,
      });
    } else {
      commentResult = await postEngagementComment({ token, videoId, commentText: seoPlan.pinnedComment });
      if (commentResult.status === 'failed' && /403|forbidden|private|comments|disabled/i.test(String(commentResult.error || ''))) {
        commentResult = await queuePendingComment({
          rootDir: path.resolve(jobDir, '..', '..'),
          videoId,
          commentText: seoPlan.pinnedComment,
          publishAt: new Date(Date.now() + 5 * 60_000).toISOString(),
          channelKey: effectiveChannel,
        });
      }
    }
  }

  let captionResult = { status: 'none' };
  try {
    let voiceMeta = null;
    try {
      voiceMeta = JSON.parse(await fs.readFile(path.join(jobDir, '04-voice.json'), 'utf8'));
    } catch {
      voiceMeta = null;
    }
    const spokenLines = Array.isArray(voiceMeta?.lines) && voiceMeta.lines.length
      ? voiceMeta.lines
      : Array.isArray(seoPlan.spokenLines)
      ? seoPlan.spokenLines
      : [];
    if (spokenLines.length > 0) {
      const voiceDur = Number(voiceMeta?.voiceDurationSec || (seoPlan.format === 'short' ? 20 : 60));
      const offset = seoPlan.format === 'long' ? 1.2 : 0.25;
      const srtText = buildSrtFromSpokenLines(spokenLines, voiceDur, offset);
      await fs.writeFile(path.join(jobDir, 'captions.srt'), srtText, 'utf8');
      captionResult = await uploadCaptionsSafe({ token, videoId, srtText });
      console.log(`[Stage 6] Captions (.srt): ${captionResult.status}${captionResult.error ? ` (${captionResult.error})` : ''}`);
    }
  } catch (err) {
    captionResult = { status: 'failed', error: err?.message };
  }

  const uploadResult = {
    videoId,
    url: `https://youtu.be/${videoId}`,
    studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
    privacyStatus: effectivePrivacy,
    publishAt: publishAt || null,
    title: seoPlan.title,
    thumbnailResult,
    playlistResult,
    commentResult,
    captionResult,
    uploadedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '06-upload.json'), JSON.stringify(uploadResult, null, 2) + '\n', 'utf8');
  return uploadResult;
}
