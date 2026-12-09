import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from '../youtube-client.mjs';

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
}) {
  const effectivePrivacy = publishAt ? 'private' : privacyStatus;
  console.log(
    `\n[Stage 6] Uploading video to YouTube (privacy=${effectivePrivacy}${publishAt ? `, publishAt=${publishAt}` : ''})...`
  );
  const token = await getAuthorizedAccessToken();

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

  const commentResult = postComment && seoPlan.pinnedComment
    ? await postEngagementComment({ token, videoId, commentText: seoPlan.pinnedComment })
    : { status: 'skipped' };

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
    uploadedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '06-upload.json'), JSON.stringify(uploadResult, null, 2) + '\n', 'utf8');
  return uploadResult;
}
