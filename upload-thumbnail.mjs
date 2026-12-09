import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const MAX_BYTES = 2 * 1024 * 1024;

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  throw new Error(`Unsupported thumbnail format "${ext}". YouTube requires .jpg, .jpeg, or .png.`);
}

async function main() {
  const videoId = process.argv[2];
  const imagePath = process.argv[3];

  if (!videoId || !imagePath) {
    console.error('Usage: node upload-thumbnail.mjs <videoId> <imagePath>');
    process.exit(1);
  }

  const resolvedPath = path.resolve(imagePath);
  const stat = await fs.stat(resolvedPath).catch(() => null);
  if (!stat || !stat.isFile()) {
    throw new Error(`Image file not found: ${resolvedPath}`);
  }

  if (stat.size > MAX_BYTES) {
    const mb = (stat.size / (1024 * 1024)).toFixed(2);
    throw new Error(`File size (${mb} MB) exceeds YouTube's 2.00 MB thumbnail limit. Convert/compress to <= 2 MB JPEG first.`);
  }

  const mimeType = getMimeType(resolvedPath);
  const imageBytes = await fs.readFile(resolvedPath);
  const token = await getAuthorizedAccessToken();

  const url = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': mimeType,
      'Content-Length': String(imageBytes.length),
    },
    body: imageBytes,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
    throw new Error(`Thumbnail upload failed for ${videoId}: ${msg}`);
  }

  const item = data?.items?.[0];
  console.log(`Thumbnail uploaded successfully for video ${videoId}!`);
  console.log(`Default URL: ${item?.default?.url || 'N/A'}`);
  console.log(`Maxres/High URL: ${item?.maxres?.url || item?.high?.url || 'N/A'}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
