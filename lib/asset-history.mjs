import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const EMPTY_HISTORY = () => ({
  version: 1,
  videos: [],
  music: [],
});

/**
 * Load persistent channel asset usage history so clips and songs are never repeated.
 */
export async function loadAssetHistory(rootDir) {
  const historyPath = path.join(rootDir, 'assets', 'used-history.json');
  if (!fsSync.existsSync(historyPath)) return EMPTY_HISTORY();
  try {
    const raw = await fs.readFile(historyPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      version: Number(parsed?.version || 1),
      videos: Array.isArray(parsed?.videos) ? parsed.videos : [],
      music: Array.isArray(parsed?.music) ? parsed.music : [],
    };
  } catch {
    return EMPTY_HISTORY();
  }
}

/**
 * Return a Set of canonical keys already used for `kind` ("videos" or "music").
 */
export function getUsedKeySet(history, kind) {
  const rows = Array.isArray(history?.[kind]) ? history[kind] : [];
  return new Set(rows.map((r) => String(r?.key || '')).filter(Boolean));
}

/**
 * Normalize an asset item or file path into a canonical deduplication key.
 */
export function extractAssetKey(itemOrPath) {
  if (!itemOrPath) return '';
  if (typeof itemOrPath === 'object' && itemOrPath.assetKey) {
    return String(itemOrPath.assetKey);
  }
  const filePath = typeof itemOrPath === 'string' ? itemOrPath : itemOrPath.path || '';
  if (!filePath) return '';
  const base = path.basename(filePath, path.extname(filePath)).trim();
  if (/^(mixkit|pexels|pixabay)-\d+$/i.test(base)) {
    return base.toLowerCase();
  }
  return `local-${base.toLowerCase()}`;
}

/**
 * Record video & music asset keys used by a rendered job atomically in assets/used-history.json.
 */
export async function recordJobAssets(rootDir, { jobSlug, topic, videoKeys = [], musicKeys = [] }) {
  const assetsDir = path.join(rootDir, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });
  const historyPath = path.join(assetsDir, 'used-history.json');
  const tmpPath = `${historyPath}.tmp`;

  const history = await loadAssetHistory(rootDir);
  const now = new Date().toISOString();

  const existingVideoPairs = new Set(history.videos.map((v) => `${v.key}::${v.jobSlug}`));
  for (const key of videoKeys) {
    if (!key) continue;
    const pair = `${key}::${jobSlug}`;
    if (existingVideoPairs.has(pair)) continue;
    existingVideoPairs.add(pair);
    history.videos.push({ key, jobSlug, topic, usedAtUtc: now });
  }

  const existingMusicPairs = new Set(history.music.map((m) => `${m.key}::${m.jobSlug}`));
  for (const key of musicKeys) {
    if (!key) continue;
    const pair = `${key}::${jobSlug}`;
    if (existingMusicPairs.has(pair)) continue;
    existingMusicPairs.add(pair);
    history.music.push({ key, jobSlug, topic, usedAtUtc: now });
  }

  await fs.writeFile(tmpPath, JSON.stringify(history, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, historyPath);
  return history;
}
