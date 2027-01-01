import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const GIST_API_BASE = 'https://api.github.com/gists';
let gistCache = { id: null, fetchedAt: 0, files: null };

export function isCloudEnv() {
  return Boolean(process.env.VERCEL || process.env.CLOUD_DASHBOARD_MODE === '1');
}

export function getDataRoot(rootDir) {
  return isCloudEnv() ? '/tmp/yt-studio-data' : rootDir;
}

export function getGitHubToken() {
  return process.env.GH_CLOUD_TOKEN || process.env.GITHUB_TOKEN || '';
}

export function isGistConfigured() {
  return Boolean(process.env.STATE_GIST_ID && getGitHubToken());
}

export function relPathToGistFile(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const map = {
    'token.json': 'youtube-token.json',
    'thumbnail-upload-report.json': 'thumbnail-upload-report.json',
    'assets/dashboard-snapshot.json': 'dashboard-snapshot.json',
    'assets/reports/weekly-latest.json': 'weekly-latest.json',
    'assets/pillar-weights.json': 'pillar-weights.json',
    'assets/self-heal-log.json': 'self-heal-log.json',
    'assets/applied-actions.json': 'applied-actions.json',
    'assets/autopilot-config.json': 'autopilot-config.json',
    'assets/voice-shorts-autopilot.json': 'voice-shorts-autopilot.json',
    'assets/voice-shorts-state.json': 'voice-shorts-state.json',
    'assets/daily-schedule-state.json': 'daily-schedule-state.json',
    'assets/used-history.json': 'used-history.json',
    'assets/recent-cloud-jobs.json': 'recent-cloud-jobs.json',
    'assets/autonomous-master.json': 'autonomous-master.json',
    'assets/autonomous-learning.json': 'autonomous-learning.json',
    'assets/autonomous-status.json': 'autonomous-status.json',
    'assets/autonomous-activity.json': 'autonomous-activity.json',
    'assets/comment-replies.json': 'comment-replies.json',
    'assets/used-hooks.json': 'used-hooks.json',
    'assets/used-hashtags.json': 'used-hashtags.json',
    'assets/live-trend-outliers.json': 'live-trend-outliers.json',
    'assets/trend-queue.json': 'trend-queue.json',
    'assets/self-thinking-playbook.json': 'self-thinking-playbook.json',
    'assets/fb-config.json': 'fb-config.json',
    'assets/fb-state.json': 'fb-state.json',
    'assets/community-state.json': 'community-state.json',
    'assets/pending-comments.json': 'pending-comments.json',
    'assets/ch2-config.json': 'ch2-config.json',
    'assets/ch2-state.json': 'ch2-state.json',
    'assets/ch2-jobs.json': 'ch2-jobs.json',
    'assets/watchdog-report.json': 'watchdog-report.json',
    'assets/comment-replies-ch2.json': 'comment-replies-ch2.json',
    'token-ch2.json': 'youtube-token-ch2.json',
  };
  return map[norm] || path.posix.basename(norm);
}

export const SYNCED_STATE_FILES = [
  'assets/dashboard-snapshot.json',
  'assets/reports/weekly-latest.json',
  'assets/pillar-weights.json',
  'assets/self-heal-log.json',
  'assets/applied-actions.json',
  'assets/autopilot-config.json',
  'assets/voice-shorts-autopilot.json',
  'assets/voice-shorts-state.json',
  'assets/daily-schedule-state.json',
  'assets/used-history.json',
  'assets/recent-cloud-jobs.json',
  'assets/autonomous-master.json',
  'assets/autonomous-learning.json',
  'assets/autonomous-status.json',
  'assets/autonomous-activity.json',
  'assets/comment-replies.json',
  'assets/used-hooks.json',
  'assets/used-hashtags.json',
  'assets/live-trend-outliers.json',
  'assets/trend-queue.json',
  'assets/self-thinking-playbook.json',
  'assets/fb-config.json',
  'assets/fb-state.json',
  'assets/community-state.json',
  'assets/pending-comments.json',
  'assets/ch2-config.json',
  'assets/ch2-state.json',
  'assets/ch2-jobs.json',
  'assets/watchdog-report.json',
  'assets/comment-replies-ch2.json',
  'thumbnail-upload-report.json',
  'token.json',
  'token-ch2.json',
];

export async function loadGistState(force = false) {
  if (!isGistConfigured()) return null;
  const gistId = process.env.STATE_GIST_ID;
  const now = Date.now();
  if (!force && gistCache.id === gistId && gistCache.files && now - gistCache.fetchedAt < 4000) {
    return gistCache.files;
  }
  const token = getGitHubToken();
  const res = await fetch(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'youtube-automation-studio',
    },
  });
  if (!res.ok) {
    throw new Error(`State Gist fetch HTTP ${res.status}`);
  }
  const data = await res.json();
  gistCache = {
    id: gistId,
    fetchedAt: Date.now(),
    files: data?.files || {},
  };
  return gistCache.files;
}

export async function patchGistFiles(filesObj) {
  if (!isGistConfigured()) return false;
  const gistId = process.env.STATE_GIST_ID;
  const token = getGitHubToken();
  const entries = Object.entries(filesObj || {}).filter(([, val]) => val && typeof val.content === 'string');
  if (!entries.length) return true;

  const payloadFiles = {};
  for (const [k, v] of entries) {
    payloadFiles[k] = { content: v.content };
  }

  const res = await fetch(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'youtube-automation-studio',
    },
    body: JSON.stringify({ files: payloadFiles }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`State Gist update HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const updated = await res.json().catch(() => null);
  if (updated?.files) {
    gistCache = { id: gistId, fetchedAt: Date.now(), files: updated.files };
  } else {
    gistCache.fetchedAt = 0;
  }
  return true;
}

export async function readCloudJson(dataRoot, relPath, fallback = null, { fallbackReadRoot = null } = {}) {
  const localTarget = path.join(dataRoot, relPath);
  if (fsSync.existsSync(localTarget)) {
    try {
      return JSON.parse(await fs.readFile(localTarget, 'utf8'));
    } catch {
      // fall through
    }
  }

  if (isGistConfigured()) {
    try {
      const files = await loadGistState();
      const key = relPathToGistFile(relPath);
      const raw = files?.[key]?.content;
      if (raw) {
        const parsed = JSON.parse(raw);
        await fs.mkdir(path.dirname(localTarget), { recursive: true });
        await fs.writeFile(localTarget, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
        return parsed;
      }
    } catch {
      // non-fatal Gist fallback
    }
  }

  if (fallbackReadRoot && fallbackReadRoot !== dataRoot) {
    const bundledTarget = path.join(fallbackReadRoot, relPath);
    if (fsSync.existsSync(bundledTarget)) {
      try {
        return JSON.parse(await fs.readFile(bundledTarget, 'utf8'));
      } catch {
        // ignore parse failure
      }
    }
  }

  return fallback;
}

export async function writeCloudJson(dataRoot, relPath, data, { syncToGist = true } = {}) {
  const target = path.join(dataRoot, relPath);
  const tmpPath = `${target}.tmp`;
  const serialized = JSON.stringify(data, null, 2) + '\n';
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(tmpPath, serialized, 'utf8');
  await fs.rename(tmpPath, target);

  if (syncToGist && isGistConfigured()) {
    const key = relPathToGistFile(relPath);
    await patchGistFiles({ [key]: { content: serialized } });
  }
  return data;
}

export async function pullCloudStateToDir(targetDir, { onlyFiles = SYNCED_STATE_FILES } = {}) {
  if (!isGistConfigured()) return { pulled: 0 };
  const files = await loadGistState(true);
  let pulled = 0;
  for (const relPath of onlyFiles) {
    const key = relPathToGistFile(relPath);
    const content = files?.[key]?.content;
    if (!content) continue;
    const dest = path.join(targetDir, relPath);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content.endsWith('\n') ? content : `${content}\n`, 'utf8');
    pulled += 1;
  }
  return { pulled };
}

export async function pushCloudFilesFromDir(sourceDir, relPaths = SYNCED_STATE_FILES) {
  if (!isGistConfigured()) return { pushed: 0 };
  const batch = {};
  for (const relPath of relPaths) {
    const full = path.join(sourceDir, relPath);
    if (!fsSync.existsSync(full)) continue;
    const content = await fs.readFile(full, 'utf8');
    if (!content.trim()) continue;
    batch[relPathToGistFile(relPath)] = { content };
  }
  const count = Object.keys(batch).length;
  if (count > 0) {
    await patchGistFiles(batch);
  }
  return { pushed: count };
}
