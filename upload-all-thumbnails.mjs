import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const MAX_BYTES = 2 * 1024 * 1024;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMimeType(ext) {
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  return null;
}

/**
 * Upload all pending thumbnails in thumbnails/, skipping IDs already recorded as uploaded.
 */
export async function uploadRemainingThumbnails(rootDir = import.meta.dirname) {
  const localThumbDir = path.join(rootDir, 'thumbnails');
  const thumbDir = fsSync.existsSync(localThumbDir) ? localThumbDir : path.join(import.meta.dirname, 'thumbnails');
  const reportPath = path.join(rootDir, 'thumbnail-upload-report.json');
  const fallbackReportPath = path.join(import.meta.dirname, 'thumbnail-upload-report.json');

  const entries = await fs.readdir(thumbDir, { withFileTypes: true }).catch(() => []);
  const files = entries.filter((e) => e.isFile() && getMimeType(path.extname(e.name).toLowerCase()));
  if (!files.length) {
    return { uploadedNow: 0, totalUploaded: 0, remainingCount: 0, rateLimited: false, report: null };
  }

  let existingUploaded = [];
  const readReportPath = fsSync.existsSync(reportPath) ? reportPath : fallbackReportPath;
  if (fsSync.existsSync(readReportPath)) {
    try {
      const prev = JSON.parse(await fs.readFile(readReportPath, 'utf8'));
      if (Array.isArray(prev?.uploaded)) existingUploaded = prev.uploaded;
    } catch {
      existingUploaded = [];
    }
  }

  const uploadedMap = new Map(existingUploaded.map((it) => [it.videoId, it]));
  const pendingFiles = files.filter((e) => {
    const ext = path.extname(e.name).toLowerCase();
    const id = path.basename(e.name, ext);
    return !uploadedMap.has(id);
  });

  if (!pendingFiles.length) {
    const report = {
      uploadedAtUtc: new Date().toISOString(),
      uploaded: [...uploadedMap.values()],
      errors: [],
    };
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(`All ${report.uploaded.length} thumbnails are already uploaded.`);
    return { uploadedNow: 0, totalUploaded: report.uploaded.length, remainingCount: 0, rateLimited: false, report };
  }

  const token = await getAuthorizedAccessToken();
  const newlyUploaded = [];
  const errors = [];
  let rateLimited = false;
  let rateLimitMsg = '';

  for (let i = 0; i < pendingFiles.length; i++) {
    const entry = pendingFiles[i];
    const ext = path.extname(entry.name).toLowerCase();
    const videoId = path.basename(entry.name, ext);
    const fullPath = path.join(thumbDir, entry.name);
    const mimeType = getMimeType(ext);

    if (rateLimited) {
      errors.push({ videoId, file: entry.name, error: rateLimitMsg });
      continue;
    }

    const stat = await fs.stat(fullPath);
    if (stat.size > MAX_BYTES) {
      const msg = `Skipped ${entry.name}: ${(stat.size / (1024 * 1024)).toFixed(2)} MB exceeds 2 MB limit`;
      console.error(msg);
      errors.push({ videoId, file: entry.name, error: msg });
      continue;
    }

    const bytes = await fs.readFile(fullPath);
    const url = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(
      videoId
    )}&uploadType=media`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
        'Content-Length': String(bytes.length),
      },
      body: bytes,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
      console.error(`FAILED ${videoId} (${entry.name}): ${msg}`);
      errors.push({ videoId, file: entry.name, error: msg });
      if (/too many thumbnails/i.test(msg) || res.status === 429) {
        rateLimited = true;
        rateLimitMsg = msg;
      }
    } else {
      const thumbUrl = data?.items?.[0]?.maxres?.url || data?.items?.[0]?.high?.url || data?.items?.[0]?.default?.url;
      console.log(`UPLOADED ${videoId} (${entry.name}, ${(stat.size / 1024).toFixed(1)} KB) -> ${thumbUrl}`);
      const item = { videoId, file: entry.name, bytes: stat.size, url: thumbUrl };
      uploadedMap.set(videoId, item);
      newlyUploaded.push(item);
    }

    await sleep(450);
  }

  const report = {
    uploadedAtUtc: new Date().toISOString(),
    uploaded: [...uploadedMap.values()],
    errors,
  };
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(
    `\nThumbnail sync complete: ${newlyUploaded.length} uploaded now (${report.uploaded.length} total live), ${errors.length} pending.`
  );

  return {
    uploadedNow: newlyUploaded.length,
    totalUploaded: report.uploaded.length,
    remainingCount: errors.length,
    rateLimited,
    report,
  };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  uploadRemainingThumbnails(import.meta.dirname).catch((err) => {
    console.error(`Batch upload failed: ${err.message}`);
    process.exit(1);
  });
}
