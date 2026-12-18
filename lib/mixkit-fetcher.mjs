import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractAssetKey } from './asset-history.mjs';

const execFileAsync = promisify(execFile);
const CURL_BIN = process.platform === 'win32' ? 'curl.exe' : 'curl';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const VIDEO_PAGE_MAP = {
  sleep: ['rain', 'forest', 'nature', 'night-sky'],
  ocean: ['sea', 'beach', 'water', 'nature'],
  study: ['forest', 'autumn', 'rain', 'nature'],
  meditation: ['sunrise', 'sunset', 'lake', 'nature'],
  yoga: ['yoga', 'sunrise', 'nature', 'forest'],
  healing: ['sunset', 'clouds', 'water', 'nature'],
  nature: ['nature', 'forest', 'mountains', 'waterfall'],
};

const MUSIC_PAGE_MAP = {
  sleep: { slugs: ['mood/calm', 'ambient'], offset: 0 },
  ocean: { slugs: ['ambient', 'mood/calm'], offset: 4 },
  study: { slugs: ['mood/calm', 'ambient'], offset: 8 },
  meditation: { slugs: ['ambient', 'mood/calm'], offset: 12 },
  yoga: { slugs: ['mood/calm', 'acoustic', 'ambient'], offset: 16 },
  healing: { slugs: ['ambient', 'mood/calm'], offset: 20 },
  nature: { slugs: ['mood/calm', 'ambient'], offset: 24 },
};

// Known Mixkit tracks falsely claimed via YouTube Content ID hijacking
const CLAIMED_MUSIC_BLACKLIST = new Set(['mixkit-683', 'mixkit-324', 'mixkit-815']);

async function fetchText(url, maxTimeSec = 30) {
  try {
    const { stdout } = await execFileAsync(
      CURL_BIN,
      ['-4', '-fsSL', '--connect-timeout', '15', '--max-time', String(maxTimeSec), '-A', USER_AGENT, url],
      { maxBuffer: 12 * 1024 * 1024 }
    );
    return stdout;
  } catch (curlErr) {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(maxTimeSec * 1000),
    });
    if (!res.ok) {
      throw new Error(`curl failed (${curlErr?.code || curlErr?.message}) and fetch HTTP ${res.status}`);
    }
    return await res.text();
  }
}

async function probeContentLength(url) {
  try {
    const { stdout } = await execFileAsync(
      CURL_BIN,
      ['-4', '-sIL', '--connect-timeout', '10', '--max-time', '15', '-A', USER_AGENT, url],
      { maxBuffer: 1024 * 1024 }
    );
    const blocks = stdout
      .trim()
      .split(/\r?\n\r?\n/)
      .filter(Boolean);
    if (blocks.length) {
      const finalBlock = blocks[blocks.length - 1];
      const lines = finalBlock.split(/\r?\n/);
      const statusLine = lines[0] || '';
      if (/\s200(\s|$)/.test(statusLine)) {
        for (const line of lines) {
          const m = /^content-length:\s*(\d+)/i.exec(line.trim());
          if (m) return Number(m[1]);
        }
      }
    }
  } catch {
    // Fallback to Node fetch HEAD below
  }
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const cl = res.headers.get('content-length');
    return cl ? Number(cl) : null;
  } catch {
    return null;
  }
}

/**
 * Download binary media via curl (`curl.exe` on Windows, `curl` on Linux/macOS) with native Node fetch fallback.
 */
export async function downloadFileCurl(url, outPath, minBytes = 100 * 1024, maxTimeSec = 180) {
  const partPath = `${outPath}.part`;
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  let curlErrMsg = null;

  try {
    await execFileAsync(
      CURL_BIN,
      ['-4', '-fsSL', '--connect-timeout', '15', '--max-time', String(maxTimeSec), '-A', USER_AGENT, '-o', partPath, url],
      { maxBuffer: 1024 * 1024 }
    );
    const stat = await fs.stat(partPath);
    if (stat.size >= minBytes) {
      await fs.rename(partPath, outPath);
      return { path: outPath, bytes: stat.size };
    }
    curlErrMsg = `downloaded only ${stat.size} bytes (< ${minBytes})`;
    await fs.rm(partPath, { force: true }).catch(() => {});
  } catch (err) {
    curlErrMsg = err?.code || err?.message || 'curl error';
    await fs.rm(partPath, { force: true }).catch(() => {});
  }

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(maxTimeSec * 1000),
    });
    if (!res.ok) {
      console.warn(`[Download] Failed (${url}): curl=${curlErrMsg}; fetch HTTP ${res.status}`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes) {
      console.warn(`[Download] Too small (${buf.length}B < ${minBytes}B) for ${url}`);
      return null;
    }
    await fs.writeFile(partPath, buf);
    await fs.rename(partPath, outPath);
    return { path: outPath, bytes: buf.length };
  } catch (fetchErr) {
    await fs.rm(partPath, { force: true }).catch(() => {});
    console.warn(`[Download] Failed (${url}): curl=${curlErrMsg}; fetch=${fetchErr?.message}`);
    return null;
  }
}

async function listCachedFiles(dir, ext, minBytes) {
  if (!fsSync.existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const extLower = ext.toLowerCase();
  const valid = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const nameLower = e.name.toLowerCase();
    if (!nameLower.endsWith(extLower) || nameLower.endsWith('.part')) continue;
    const fullPath = path.join(dir, e.name);
    try {
      const st = await fs.stat(fullPath);
      if (st.size >= minBytes) valid.push({ path: fullPath, mtimeMs: st.mtimeMs });
    } catch {
      // skip unreadable entry
    }
  }
  valid.sort((a, b) => a.mtimeMs - b.mtimeMs);
  return valid.map((v) => v.path);
}

/**
 * Fetch and locally cache up to `maxClips` unseen commercial-safe 1080p HD videos from Mixkit.
 */
export async function fetchMixkitVideos({ rootDir, topicFolder = 'nature', maxClips = 3, excludeKeys = new Set() }) {
  const folder = VIDEO_PAGE_MAP[topicFolder] ? topicFolder : 'nature';
  const cacheDir = path.join(rootDir, 'assets', 'cache', 'videos', folder);
  await fs.mkdir(cacheDir, { recursive: true });

  const minVideoBytes = 200 * 1024;
  const cached = await listCachedFiles(cacheDir, '.mp4', minVideoBytes);
  const results = [];
  const pickedKeys = new Set();

  // 1. Prefer cached clips in this topic folder that have NOT been used yet on the channel
  for (const p of cached) {
    if (results.length >= maxClips) break;
    const key = extractAssetKey(p);
    if (!key || excludeKeys.has(key) || pickedKeys.has(key)) continue;
    pickedKeys.add(key);
    results.push({
      kind: 'video',
      path: p,
      assetKey: key,
      source: 'mixkit-cache',
      license: 'https://mixkit.co/license/#videoFree',
    });
  }
  if (results.length >= maxClips) return results;

  const seenIds = new Set(
    [...cached.map((p) => extractAssetKey(p)), ...excludeKeys, ...pickedKeys]
      .filter((k) => k.startsWith('mixkit-'))
      .map((k) => k.replace(/^mixkit-/, ''))
  );

  const slugs = folder === 'nature' ? VIDEO_PAGE_MAP.nature : [...VIDEO_PAGE_MAP[folder], 'nature'];
  const uniqueSlugs = [...new Set(slugs)];

  for (const slug of uniqueSlugs) {
    if (results.length >= maxClips) break;
    let html = '';
    try {
      html = await fetchText(`https://mixkit.co/free-stock-video/${slug}/`);
    } catch {
      continue;
    }

    const byId = new Map();
    for (const m of html.matchAll(/https:\/\/assets\.mixkit\.co\/videos\/(\d+)\/\1-1080\.mp4/g)) {
      if (!seenIds.has(m[1]) && !byId.has(m[1])) {
        byId.set(m[1], { id: m[1], url: m[0] });
      }
    }
    const candidates = [...byId.values()].slice(0, 12);
    if (!candidates.length) continue;

    const probed = await Promise.all(
      candidates.map(async (c) => ({
        ...c,
        bytes: await probeContentLength(c.url),
      }))
    );

    const maxPreferred = 65 * 1024 * 1024;
    const maxFallback = 95 * 1024 * 1024;
    const valid = probed
      .filter((c) => c.bytes !== null && c.bytes >= minVideoBytes)
      .sort((a, b) => a.bytes - b.bytes);

    let selected = valid.filter((c) => c.bytes <= maxPreferred);
    if (!selected.length) {
      selected = valid.filter((c) => c.bytes <= maxFallback).slice(0, 1);
    }

    for (const cand of selected) {
      if (results.length >= maxClips) break;
      if (seenIds.has(cand.id)) continue;
      seenIds.add(cand.id);

      const assetKey = `mixkit-${cand.id}`;
      const outPath = path.join(cacheDir, `${assetKey}.mp4`);
      const dl = await downloadFileCurl(cand.url, outPath, minVideoBytes, 180);
      if (!dl) continue;

      pickedKeys.add(assetKey);
      console.log(`[Mixkit Video] Downloaded ${cand.id} (${(dl.bytes / (1024 * 1024)).toFixed(2)} MB, slug=${slug})`);
      results.push({
        kind: 'video',
        path: outPath,
        assetKey,
        source: 'mixkit',
        url: cand.url,
        license: 'https://mixkit.co/license/#videoFree',
      });
    }
  }

  // Fallback only if all unseen slugs failed/exhausted: top up from oldest cached files not yet in this video
  if (results.length < maxClips && cached.length) {
    for (const p of cached) {
      if (results.length >= maxClips) break;
      const key = extractAssetKey(p);
      if (!key || pickedKeys.has(key)) continue;
      pickedKeys.add(key);
      console.warn(`[Mixkit Video] Pool exhausted for ${folder}; reusing oldest cached clip ${key}`);
      results.push({
        kind: 'video',
        path: p,
        assetKey: key,
        source: 'mixkit-cache-fallback',
        license: 'https://mixkit.co/license/#videoFree',
      });
    }
  }

  return results;
}

/**
 * Fetch and locally cache up to `maxTracks` unseen commercial-safe MP3 music tracks from Mixkit.
 */
export async function fetchMixkitMusic({ rootDir, topicFolder = 'nature', maxTracks = 2, excludeKeys = new Set() }) {
  const cfg = MUSIC_PAGE_MAP[topicFolder] || MUSIC_PAGE_MAP.nature;
  const cacheDir = path.join(rootDir, 'assets', 'cache', 'music', topicFolder || 'nature');
  await fs.mkdir(cacheDir, { recursive: true });

  const minMusicBytes = 100 * 1024;
  const cached = await listCachedFiles(cacheDir, '.mp3', minMusicBytes);
  const results = [];
  const pickedKeys = new Set();

  for (const p of cached) {
    if (results.length >= maxTracks) break;
    const key = extractAssetKey(p);
    if (!key || CLAIMED_MUSIC_BLACKLIST.has(key) || excludeKeys.has(key) || pickedKeys.has(key)) continue;
    pickedKeys.add(key);
    results.push({
      path: p,
      assetKey: key,
      source: 'mixkit-cache',
      license: 'https://mixkit.co/license/#musicFree',
    });
  }
  if (results.length >= maxTracks) return results;

  const seenIds = new Set(
    [...cached.map((p) => extractAssetKey(p)), ...CLAIMED_MUSIC_BLACKLIST, ...excludeKeys, ...pickedKeys]
      .filter((k) => k.startsWith('mixkit-'))
      .map((k) => k.replace(/^mixkit-/, ''))
  );

  const allCandidates = [];
  const seenUrlIds = new Set();
  const musicSlugs = [...new Set([...cfg.slugs, 'ambient', 'mood/calm'])];

  for (const slug of musicSlugs) {
    let html = '';
    try {
      html = await fetchText(`https://mixkit.co/free-stock-music/${slug}/`);
    } catch {
      continue;
    }
    for (const m of html.matchAll(/https:\/\/assets\.mixkit\.co\/music\/(\d+)\/\1\.mp3/g)) {
      if (!seenIds.has(m[1]) && !seenUrlIds.has(m[1])) {
        seenUrlIds.add(m[1]);
        allCandidates.push({ id: m[1], url: m[0] });
      }
    }
  }

  if (allCandidates.length) {
    const start = cfg.offset % allCandidates.length;
    const rotated = [...allCandidates.slice(start), ...allCandidates.slice(0, start)];

    for (const cand of rotated) {
      if (results.length >= maxTracks) break;
      if (seenIds.has(cand.id)) continue;
      seenIds.add(cand.id);

      const assetKey = `mixkit-${cand.id}`;
      const outPath = path.join(cacheDir, `${assetKey}.mp3`);
      const dl = await downloadFileCurl(cand.url, outPath, minMusicBytes, 60);
      if (!dl) continue;

      pickedKeys.add(assetKey);
      console.log(`[Mixkit Music] Downloaded track ${cand.id} (${(dl.bytes / (1024 * 1024)).toFixed(2)} MB)`);
      results.push({
        path: outPath,
        assetKey,
        source: 'mixkit',
        url: cand.url,
        license: 'https://mixkit.co/license/#musicFree',
      });
    }
  }

  // Fallback only if unseen catalog is exhausted: pick oldest unused-in-this-job cached MP3
  if (results.length < maxTracks && cached.length) {
    for (const p of cached) {
      if (results.length >= maxTracks) break;
      const key = extractAssetKey(p);
      if (!key || pickedKeys.has(key)) continue;
      pickedKeys.add(key);
      console.warn(`[Mixkit Music] Pool exhausted for ${topicFolder}; reusing oldest cached track ${key}`);
      results.push({
        path: p,
        assetKey: key,
        source: 'mixkit-cache-fallback',
        license: 'https://mixkit.co/license/#musicFree',
      });
    }
  }

  return results;
}
