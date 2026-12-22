import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../lib/env.mjs';
import {
  isGistConfigured,
  pullCloudStateToDir,
  pushCloudFilesFromDir,
  SYNCED_STATE_FILES,
} from '../lib/cloud-state.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
loadEnv(ROOT_DIR);

async function readOptJson(fullPath, fallback = null) {
  if (!fsSync.existsSync(fullPath)) return fallback;
  try {
    return JSON.parse(await fs.readFile(fullPath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function buildRecentCloudJobsSummary() {
  const jobsDir = path.join(ROOT_DIR, 'jobs');
  if (!fsSync.existsSync(jobsDir)) return [];
  const entries = await fs.readdir(jobsDir, { withFileTypes: true }).catch(() => []);
  const jobs = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const render = await readOptJson(path.join(jobsDir, e.name, '05-render.json'), null);
    if (!render) continue;
    const [seo, upload, audio, voice] = await Promise.all([
      readOptJson(path.join(jobsDir, e.name, '02-seo-plan.json'), null),
      readOptJson(path.join(jobsDir, e.name, '06-upload.json'), null),
      readOptJson(path.join(jobsDir, e.name, '04-audio.json'), null),
      readOptJson(path.join(jobsDir, e.name, '04-voice.json'), null),
    ]);
    const voiceMode = audio?.voiceMode || (voice ? 'guided' : 'none');
    jobs.push({
      jobSlug: e.name,
      channelKey: seo?.channelKey || (e.name.startsWith('ch2-') ? 'ch2' : 'ch1'),
      title: seo?.title || e.name,
      format: seo?.format || (String(render.videoStream || '').includes('1080x1920') ? 'short' : 'long'),
      durationSeconds: Number(render.durationSeconds || seo?.durationSeconds || 0),
      sizeMB: Number(render.sizeMB || 0),
      clipCount: Number(render.clipCount || 1),
      slowMotionFactor: render.slowMotionFactor || null,
      renderedAtUtc: render.renderedAtUtc || null,
      thumbnailUrl: upload?.videoId ? `https://i.ytimg.com/vi/${upload.videoId}/hqdefault.jpg` : '',
      videoUrl: upload?.url || '',
      voiceMode,
      voiceName: voice?.voiceName || audio?.voiceInfo?.voiceName || null,
      scriptStyle: voice?.scriptStyle || audio?.voiceInfo?.scriptStyle || null,
      spokenLines: voice?.lines || audio?.voiceInfo?.lines || [],
      seo: {
        title: seo?.title || '',
        tagsCount: (seo?.tags || []).length,
        tags: (seo?.tags || []).slice(0, 14),
        hashtags: seo?.hashtags || [],
        descriptionPreview: String(seo?.description || '').slice(0, 320),
        pinnedComment: seo?.pinnedComment || '',
        categoryId: seo?.categoryId || '10',
      },
      uploaded: Boolean(upload?.videoId),
      youtubeUrl: upload?.url || null,
      privacyStatus: upload?.privacyStatus || null,
      publishAt: upload?.publishAt || null,
      sourceOrigin: 'cloud',
    });
  }
  jobs.sort((a, b) => Date.parse(b.renderedAtUtc || '') - Date.parse(a.renderedAtUtc || ''));
  return jobs.slice(0, 20);
}

async function main() {
  const mode = (process.argv[2] || '').toLowerCase();
  if (!['pull', 'push'].includes(mode)) {
    console.error('Usage: node scripts/cloud-state-sync.mjs <pull|push>');
    process.exit(1);
  }
  if (!isGistConfigured()) {
    console.log('[CloudSync] STATE_GIST_ID or GH_CLOUD_TOKEN missing; skipping Gist sync.');
    return;
  }

  if (mode === 'pull') {
    const res = await pullCloudStateToDir(ROOT_DIR, { onlyFiles: SYNCED_STATE_FILES });
    console.log(`[CloudSync] Pulled ${res.pulled} state file(s) from Private Gist.`);
    return;
  }

  const recentJobs = await buildRecentCloudJobsSummary();
  if (recentJobs.length) {
    const recentPath = path.join(ROOT_DIR, 'assets', 'recent-cloud-jobs.json');
    await fs.mkdir(path.dirname(recentPath), { recursive: true });
    await fs.writeFile(recentPath, JSON.stringify(recentJobs, null, 2) + '\n', 'utf8');
  }

  const res = await pushCloudFilesFromDir(ROOT_DIR, SYNCED_STATE_FILES);
  console.log(`[CloudSync] Pushed ${res.pushed} state file(s) to Private Gist.`);
}

main().catch((err) => {
  console.error(`[CloudSync] Failed: ${err.message}`);
  process.exit(1);
});
