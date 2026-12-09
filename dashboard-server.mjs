import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { sanitizeText } from './lib/sanitizer.mjs';
import { getAuthorizedAccessToken } from './youtube-client.mjs';
import { collectChannelSnapshot, fetchVideoDeepAnalytics, generateWeeklyReport } from './lib/analytics-engine.mjs';
import { loadAppliedActions, recordResolvedImprovement, recordTitleAction } from './lib/action-tracker.mjs';
import { runSelfHeal } from './lib/self-healer.mjs';
import { uploadRemainingThumbnails } from './upload-all-thumbnails.mjs';
import { AUTO_VOICE_ROTATION, VOICE_SHORTS_TRACKS } from './lib/voice-shorts-catalog.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const ROOT_DIR = import.meta.dirname;
const HOST = '127.0.0.1';
const PORT = 3847;
const activeTasks = new Map();
const activeChildren = new Map();
let taskSeq = 1;

loadEnv(ROOT_DIR);

async function readOptionalJson(relPath, fallback = null) {
  const full = path.join(ROOT_DIR, relPath);
  if (!fsSync.existsSync(full)) return fallback;
  try {
    return JSON.parse(await fs.readFile(full, 'utf8'));
  } catch {
    return fallback;
  }
}

function getNextPeakPublishUtc() {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 19, 0, 0));
  if (target.getTime() <= now.getTime() + 30 * 60 * 1000) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  return target.toISOString();
}

function getLocalDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadAutopilotConfig() {
  const cfg = await readOptionalJson('assets/autopilot-config.json', null);
  return {
    enabled: Boolean(cfg?.enabled),
    dailyTimeLocal: /^\d{2}:\d{2}$/.test(cfg?.dailyTimeLocal || '') ? cfg.dailyTimeLocal : '14:00',
    only: ['both', 'long', 'short'].includes(cfg?.only) ? cfg.only : 'both',
    privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(cfg?.privacy) ? cfg.privacy : 'public',
    lastTriggeredDate: cfg?.lastTriggeredDate || null,
    windowsTaskSynced: Boolean(cfg?.windowsTaskSynced),
  };
}

async function saveAutopilotConfig(nextCfg) {
  const outPath = path.join(ROOT_DIR, 'assets', 'autopilot-config.json');
  const tmpPath = `${outPath}.tmp`;
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(nextCfg, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, outPath);
  return nextCfg;
}

function syncWindowsScheduledTask(cfg) {
  return new Promise((resolve) => {
    const taskName = 'RandomStarsDailyYouTube';
    const psCmd = cfg.enabled
      ? `$ErrorActionPreference='Stop'; $a=New-ScheduledTaskAction -Execute '${process.execPath.replace(/'/g, "''")}' -Argument '"${path
          .join(ROOT_DIR, 'daily-autopilot.mjs')
          .replace(/'/g, "''")}" --run-today --only ${cfg.only} --upload --privacy ${cfg.privacy}' -WorkingDirectory '${ROOT_DIR.replace(
          /'/g,
          "''"
        )}'; $t=New-ScheduledTaskTrigger -Daily -At '${cfg.dailyTimeLocal}'; $s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable; Register-ScheduledTask -TaskName '${taskName}' -Action $a -Trigger $t -Settings $s -Force | Out-Null`
      : `Unregister-ScheduledTask -TaskName '${taskName}' -Confirm:$false -ErrorAction SilentlyContinue`;
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
      stdio: 'ignore',
    });
    ps.on('close', (code) => resolve(code === 0));
    ps.on('error', () => resolve(false));
  });
}

async function loadVoiceAutopilotConfig() {
  const cfg = await readOptionalJson('assets/voice-shorts-autopilot.json', null);
  return {
    enabled: Boolean(cfg?.enabled),
    dailyTimeLocal: /^\d{2}:\d{2}$/.test(cfg?.dailyTimeLocal || '') ? cfg.dailyTimeLocal : '19:00',
    track: VOICE_SHORTS_TRACKS[cfg?.track] ? cfg.track : 'heartbreak-women',
    voiceName:
      ['Sulafat', 'Achernar', 'Aoede', 'Vindemiatrix', 'Enceladus', 'auto'].includes(cfg?.voiceName)
        ? cfg.voiceName
        : 'Sulafat',
    duration: Math.max(20, Math.min(58, Number(cfg?.duration || 35))),
    clips: Math.max(1, Math.min(5, Number(cfg?.clips || 3))),
    privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(cfg?.privacy) ? cfg.privacy : 'public',
    lastTriggeredDate: cfg?.lastTriggeredDate || null,
    windowsTaskSynced: Boolean(cfg?.windowsTaskSynced),
  };
}

async function saveVoiceAutopilotConfig(nextCfg) {
  const outPath = path.join(ROOT_DIR, 'assets', 'voice-shorts-autopilot.json');
  const tmpPath = `${outPath}.tmp`;
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(nextCfg, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, outPath);
  return nextCfg;
}

function syncVoiceShortsWindowsTask(cfg) {
  return new Promise((resolve) => {
    const taskName = 'RandomStarsDailyVoiceShorts';
    const psCmd = cfg.enabled
      ? `$ErrorActionPreference='Stop'; $a=New-ScheduledTaskAction -Execute '${process.execPath.replace(/'/g, "''")}' -Argument '"${path
          .join(ROOT_DIR, 'voice-shorts-autopilot.mjs')
          .replace(/'/g, "''")}" --run-today --track ${cfg.track} --voice-name ${cfg.voiceName} --duration ${cfg.duration} --clips ${cfg.clips} --upload --privacy ${cfg.privacy}' -WorkingDirectory '${ROOT_DIR.replace(
          /'/g,
          "''"
        )}'; $t=New-ScheduledTaskTrigger -Daily -At '${cfg.dailyTimeLocal}'; $s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable; Register-ScheduledTask -TaskName '${taskName}' -Action $a -Trigger $t -Settings $s -Force | Out-Null`
      : `Unregister-ScheduledTask -TaskName '${taskName}' -Confirm:$false -ErrorAction SilentlyContinue`;
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
      stdio: 'ignore',
    });
    ps.on('close', (code) => resolve(code === 0));
    ps.on('error', () => resolve(false));
  });
}

async function listRenderedJobs() {
  const jobsDir = path.join(ROOT_DIR, 'jobs');
  if (!fsSync.existsSync(jobsDir)) return [];
  const entries = await fs.readdir(jobsDir, { withFileTypes: true }).catch(() => []);
  const jobs = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const render = await readOptionalJson(`jobs/${e.name}/05-render.json`, null);
    if (!render) continue;
    const [seo, upload, audio, voice] = await Promise.all([
      readOptionalJson(`jobs/${e.name}/02-seo-plan.json`, null),
      readOptionalJson(`jobs/${e.name}/06-upload.json`, null),
      readOptionalJson(`jobs/${e.name}/04-audio.json`, null),
      readOptionalJson(`jobs/${e.name}/04-voice.json`, null),
    ]);
    const thumbExists = fsSync.existsSync(path.join(jobsDir, e.name, 'thumbnail.jpg'));
    const voiceMode = audio?.voiceMode || (voice ? 'guided' : 'none');
    jobs.push({
      jobSlug: e.name,
      title: seo?.title || e.name,
      format: seo?.format || (String(render.videoStream || '').includes('1080x1920') ? 'short' : 'long'),
      durationSeconds: Number(render.durationSeconds || seo?.durationSeconds || 0),
      sizeMB: Number(render.sizeMB || 0),
      clipCount: Number(render.clipCount || 1),
      slowMotionFactor: render.slowMotionFactor || null,
      renderedAtUtc: render.renderedAtUtc || null,
      thumbnailUrl: thumbExists ? `/job-thumb/${e.name}` : '',
      videoUrl: `/job-video/${e.name}`,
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
    });
  }
  jobs.sort((a, b) => Date.parse(b.renderedAtUtc || '') - Date.parse(a.renderedAtUtc || ''));
  return jobs;
}

async function getMusicLibrarySummary() {
  const topics = ['sleep', 'yoga', 'study', 'meditation', 'healing', 'ocean', 'nature'];
  const folders = {};
  let totalTracks = 0;
  for (const t of topics) {
    const dir = path.join(ROOT_DIR, 'assets', 'music', t);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const count = entries.filter((e) => e.isFile() && /\.(mp3|wav|m4a)$/i.test(e.name)).length;
    folders[t] = count;
    totalTracks += count;
  }
  return { totalTracks, folders, mixkitAutoEnabled: process.env.ALLOW_MIXKIT_MUSIC === 'true' };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBodyJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function serializeTask(t) {
  const nowMs = Date.now();
  const startMs = Date.parse(t.startedAtUtc || '');
  const endMs = t.finishedAtUtc ? Date.parse(t.finishedAtUtc) : nowMs;
  const updMs = Date.parse(t.progress?.updatedAtUtc || t.startedAtUtc || '');
  return {
    ...t,
    elapsedSec: Number.isFinite(startMs) ? Math.max(0, Math.round((endMs - startMs) / 1000)) : 0,
    heartbeatAgoSec: Number.isFinite(updMs) ? Math.max(0, Math.round((nowMs - updMs) / 1000)) : 0,
  };
}

function spawnTrackedTask(label, scriptName, cliArgs) {
  const id = `task-${Date.now()}-${taskSeq++}`;
  const nowIso = new Date().toISOString();
  const task = {
    id,
    label,
    script: scriptName,
    status: 'running',
    startedAtUtc: nowIso,
    finishedAtUtc: null,
    exitCode: null,
    progress: {
      pct: 2,
      stage: 'Starting',
      step: 'Initializing automation pipeline...',
      etaSec: null,
      detail: '',
      updatedAtUtc: nowIso,
    },
    logs: [],
  };
  activeTasks.set(id, task);

  const child = spawn('node', [path.join(ROOT_DIR, scriptName), ...cliArgs], {
    cwd: ROOT_DIR,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  activeChildren.set(id, child);

  let buf = '';
  const appendLog = (chunk) => {
    buf += String(chunk);
    const parts = buf.split(/\r?\n/);
    buf = parts.pop() || '';
    for (const rawLine of parts) {
      const line = rawLine.trimEnd();
      if (!line) continue;
      if (line.startsWith('[PROGRESS] ')) {
        try {
          const p = JSON.parse(line.slice('[PROGRESS] '.length));
          task.progress = {
            pct: typeof p.pct === 'number' ? p.pct : task.progress.pct,
            stage: p.stage || task.progress.stage,
            step: p.step || task.progress.step,
            etaSec: p.etaSec === undefined ? task.progress.etaSec : p.etaSec,
            detail: p.detail ?? '',
            updatedAtUtc: new Date().toISOString(),
          };
        } catch {
          // ignore malformed progress JSON
        }
        continue;
      }
      task.progress.updatedAtUtc = new Date().toISOString();
      if (/^\[Stage\s+\d\]/i.test(line)) {
        task.progress.step = line.replace(/^\[Stage\s+\d\]\s*/i, '');
      }
      task.logs.push(line);
      if (task.logs.length > 80) task.logs.splice(0, task.logs.length - 80);
    }
  };

  child.stdout.on('data', appendLog);
  child.stderr.on('data', appendLog);
  child.on('close', (code) => {
    activeChildren.delete(id);
    if (task.status === 'cancelled') return;
    task.status = code === 0 ? 'done' : 'failed';
    task.exitCode = code;
    task.finishedAtUtc = new Date().toISOString();
    task.progress.updatedAtUtc = task.finishedAtUtc;
    if (code === 0) {
      task.progress.pct = 100;
      task.progress.stage = 'Complete';
      task.progress.step = 'Finished cleanly';
      task.progress.etaSec = 0;
    }
  });
  child.on('error', (err) => {
    activeChildren.delete(id);
    appendLog(`Spawn error: ${err.message}\n`);
    task.status = 'failed';
    task.exitCode = -1;
    task.finishedAtUtc = new Date().toISOString();
  });

  if (activeTasks.size > 20) {
    const oldestKey = activeTasks.keys().next().value;
    activeTasks.delete(oldestKey);
  }
  return task;
}

async function buildOverviewPayload() {
  const [
    snapshot,
    weeklyReport,
    selfHealLog,
    pillarWeights,
    thumbReport,
    scheduleState,
    assetHistory,
    appliedActions,
    renderedJobs,
    autopilotConfig,
    musicLibrarySummary,
    voiceAutopilotConfig,
    voiceShortsState,
  ] = await Promise.all([
    readOptionalJson('assets/dashboard-snapshot.json', null),
    readOptionalJson('assets/reports/weekly-latest.json', null),
    readOptionalJson('assets/self-heal-log.json', []),
    readOptionalJson('assets/pillar-weights.json', null),
    readOptionalJson('thumbnail-upload-report.json', { uploaded: [], errors: [] }),
    readOptionalJson('assets/daily-schedule-state.json', { nextSlotIndex: 0, runs: [] }),
    readOptionalJson('assets/used-history.json', { videos: [], music: [] }),
    loadAppliedActions(ROOT_DIR),
    listRenderedJobs(),
    loadAutopilotConfig(),
    getMusicLibrarySummary(),
    loadVoiceAutopilotConfig(),
    readOptionalJson('assets/voice-shorts-state.json', { nextSlotIndex: 0, runs: [] }),
  ]);

  return {
    generatedAtUtc: new Date().toISOString(),
    apis: {
      youtubeOAuth: fsSync.existsSync(path.join(ROOT_DIR, 'token.json')),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      pexels: Boolean(process.env.PEXELS_API_KEY),
      pixabay: Boolean(process.env.PIXABAY_API_KEY),
      freesound: Boolean(process.env.FREESOUND_API_KEY),
    },
    snapshot,
    weeklyReport,
    appliedActions,
    renderedJobs,
    autopilotConfig,
    voiceAutopilotConfig,
    voiceShortsState,
    voiceShortsCatalog: { tracks: VOICE_SHORTS_TRACKS, autoVoices: AUTO_VOICE_ROTATION },
    musicLibrarySummary,
    selfHealLog,
    pillarWeights,
    thumbReport: {
      uploadedCount: (thumbReport?.uploaded || []).length,
      pendingCount: (thumbReport?.errors || []).length,
      uploadedAtUtc: thumbReport?.uploadedAtUtc || null,
    },
    scheduleState,
    assetHistorySummary: {
      usedVideos: (assetHistory?.videos || []).length,
      usedMusic: (assetHistory?.music || []).length,
    },
    tasks: [...activeTasks.values()].reverse().map(serializeTask),
  };
}

async function applyLiveVideoTitle({ videoId, newTitle }) {
  if (!/^[a-zA-Z0-9_-]{5,20}$/.test(String(videoId || ''))) {
    throw new Error('Invalid YouTube video ID');
  }
  const cleanTitle = sanitizeText(String(newTitle || '')).trim().slice(0, 95);
  if (cleanTitle.length < 8) throw new Error('Title must be at least 8 characters');

  const token = await getAuthorizedAccessToken();
  const getRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const getData = await getRes.json().catch(() => null);
  const current = getData?.items?.[0];
  if (!current?.snippet) throw new Error(`Video ${videoId} not found`);

  const putRes = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: videoId,
      snippet: {
        ...current.snippet,
        title: cleanTitle,
      },
    }),
  });
  const putData = await putRes.json().catch(() => null);
  if (!putRes.ok) {
    throw new Error(putData?.error?.message || `YouTube update HTTP ${putRes.status}`);
  }
  return { videoId, title: cleanTitle };
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/') {
      const htmlPath = path.join(ROOT_DIR, 'dashboard', 'index.html');
      const html = await fs.readFile(htmlPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/thumbnails/')) {
      const file = pathname.slice('/thumbnails/'.length);
      if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png)$/i.test(file)) {
        res.writeHead(400);
        res.end('Bad filename');
        return;
      }
      const full = path.join(ROOT_DIR, 'thumbnails', file);
      const data = await fs.readFile(full).catch(() => null);
      if (!data) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
        'Cache-Control': 'public, max-age=300',
      });
      res.end(data);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/job-thumb/')) {
      const slug = pathname.slice('/job-thumb/'.length);
      if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
        res.writeHead(400);
        res.end('Bad slug');
        return;
      }
      const data = await fs.readFile(path.join(ROOT_DIR, 'jobs', slug, 'thumbnail.jpg')).catch(() => null);
      if (!data) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=120' });
      res.end(data);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/job-video/')) {
      const slug = pathname.slice('/job-video/'.length);
      if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
        res.writeHead(400);
        res.end('Bad slug');
        return;
      }
      const videoPath = path.join(ROOT_DIR, 'jobs', slug, 'final-video.mp4');
      const stat = await fs.stat(videoPath).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const total = stat.size;
      const rangeHeader = req.headers.range;
      let start = 0;
      let end = total - 1;
      let statusCode = 200;

      if (rangeHeader) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
        if (!m) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        start = m[1] ? Number(m[1]) : 0;
        end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        statusCode = 206;
      }

      const chunkLength = end - start + 1;
      const headers = {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkLength),
        'Cache-Control': 'no-store',
      };
      if (statusCode === 206) {
        headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
      }
      res.writeHead(statusCode, headers);
      const stream = fsSync.createReadStream(videoPath, { start, end });
      req.on('close', () => stream.destroy());
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/overview') {
      const overview = await buildOverviewPayload();
      sendJson(res, 200, overview);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/refresh') {
      const snapshot = await collectChannelSnapshot(ROOT_DIR);
      sendJson(res, 200, { ok: true, snapshot });
      return;
    }

    if (req.method === 'GET' && /^\/api\/video\/[a-zA-Z0-9_-]{5,20}\/analytics$/.test(pathname)) {
      const videoId = pathname.split('/')[3];
      const deep = await fetchVideoDeepAnalytics(ROOT_DIR, videoId);
      sendJson(res, 200, { ok: true, analytics: deep });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/weekly-report') {
      const snapshot =
        (await readOptionalJson('assets/dashboard-snapshot.json', null)) || (await collectChannelSnapshot(ROOT_DIR));
      const report = await generateWeeklyReport(ROOT_DIR, snapshot);
      sendJson(res, 200, { ok: true, weeklyReport: report });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/self-heal') {
      const body = await readBodyJson(req);
      const result = await runSelfHeal({
        rootDir: ROOT_DIR,
        autoApplySeo: Boolean(body?.autoApplySeo),
        retryThumbnails: body?.retryThumbnails !== false,
        forceReport: true,
      });
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/thumbnails/retry') {
      const outcome = await uploadRemainingThumbnails(ROOT_DIR);
      if (outcome.uploadedNow > 0) {
        await collectChannelSnapshot(ROOT_DIR);
      }
      sendJson(res, 200, { ok: true, ...outcome });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/video/apply-title') {
      const body = await readBodyJson(req);
      const updated = await applyLiveVideoTitle({ videoId: body.videoId, newTitle: body.newTitle });
      await recordTitleAction(ROOT_DIR, {
        videoId: updated.videoId,
        appliedTitle: updated.title,
        status: 'applied',
        cooldownDays: 14,
      });
      await collectChannelSnapshot(ROOT_DIR);
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, updated, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/actions/dismiss-title') {
      const body = await readBodyJson(req);
      if (!body?.videoId) {
        sendJson(res, 400, { ok: false, error: 'videoId is required' });
        return;
      }
      await recordTitleAction(ROOT_DIR, {
        videoId: String(body.videoId),
        appliedTitle: String(body.currentTitle || ''),
        status: 'dismissed',
        cooldownDays: 14,
      });
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/actions/resolve') {
      const body = await readBodyJson(req);
      if (!body?.id) {
        sendJson(res, 400, { ok: false, error: 'id is required' });
        return;
      }
      await recordResolvedImprovement(ROOT_DIR, String(body.id));
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/pipeline/run') {
      const body = await readBodyJson(req);
      const topic = sanitizeText(String(body?.topic || '')).trim();
      if (!topic) {
        sendJson(res, 400, { ok: false, error: 'Topic is required' });
        return;
      }
      const format = body?.format === 'long' ? 'long' : 'short';
      const duration = Math.max(10, Math.min(28800, Number(body?.duration || (format === 'long' ? 1800 : 20))));
      const visualMode = body?.visualMode === 'seamless-single' ? 'seamless-single' : 'multi';
      const clips = Math.max(1, Math.min(8, Number(body?.clips || (visualMode === 'seamless-single' ? 1 : 3))));

      const voiceMode = body?.voiceMode === 'guided' ? 'guided' : 'none';
      const voiceName = typeof body?.voiceName === 'string' && body.voiceName ? body.voiceName : 'Vindemiatrix';

      const cliArgs = [
        '--topic',
        topic,
        '--format',
        format,
        '--duration',
        String(duration),
        '--visual-mode',
        visualMode,
        '--clips',
        String(clips),
        '--voice-mode',
        voiceMode,
        '--voice-name',
        voiceName,
      ];
      if (body?.upload) {
        const privacy = ['private', 'unlisted', 'public', 'scheduled'].includes(body?.privacy)
          ? body.privacy
          : 'unlisted';
        if (privacy === 'scheduled') {
          cliArgs.push('--upload', '--privacy', 'private', '--publish-at', getNextPeakPublishUtc(), '--post-comment');
        } else {
          cliArgs.push('--upload', '--privacy', privacy, '--post-comment');
        }
      }

      const task = spawnTrackedTask(`Video: ${topic} (${format}, ${duration}s)`, 'pipeline.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && /^\/api\/jobs\/[a-zA-Z0-9_-]+\/publish$/.test(pathname)) {
      const slug = pathname.split('/')[3];
      const renderExists = fsSync.existsSync(path.join(ROOT_DIR, 'jobs', slug, '05-render.json'));
      if (!renderExists) {
        sendJson(res, 404, { ok: false, error: `Rendered job "${slug}" not found` });
        return;
      }
      const body = await readBodyJson(req);
      const mode = ['public', 'unlisted', 'private', 'scheduled'].includes(body?.privacy) ? body.privacy : 'public';
      const cliArgs = ['--job', slug, '--from-stage', '6', '--to-stage', '6', '--upload', '--post-comment'];
      if (mode === 'scheduled') {
        cliArgs.push('--privacy', 'private', '--publish-at', getNextPeakPublishUtc());
      } else {
        cliArgs.push('--privacy', mode);
      }
      const task = spawnTrackedTask(`Publish (${mode}): ${slug}`, 'pipeline.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autopilot/config') {
      const body = await readBodyJson(req);
      const prev = await loadAutopilotConfig();
      const nextCfg = {
        ...prev,
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : prev.enabled,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        only: ['both', 'long', 'short'].includes(body?.only) ? body.only : prev.only,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
      };
      nextCfg.windowsTaskSynced = await syncWindowsScheduledTask(nextCfg);
      await saveAutopilotConfig(nextCfg);
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, autopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autopilot/master-start') {
      const body = await readBodyJson(req);
      const prev = await loadAutopilotConfig();
      const nextCfg = {
        enabled: true,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        only: ['both', 'long', 'short'].includes(body?.only) ? body.only : 'both',
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : 'public',
        lastTriggeredDate: getLocalDateKey(),
        windowsTaskSynced: false,
      };
      nextCfg.windowsTaskSynced = await syncWindowsScheduledTask(nextCfg);
      await saveAutopilotConfig(nextCfg);

      const cliArgs = ['--run-today', '--only', nextCfg.only, '--upload', '--privacy', nextCfg.privacy];
      const task = spawnTrackedTask(`Master Daily Autopilot (${nextCfg.only}, ${nextCfg.privacy})`, 'daily-autopilot.mjs', cliArgs);
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, autopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autopilot/run') {
      const body = await readBodyJson(req);
      const only = ['both', 'long', 'short'].includes(body?.only) ? body.only : 'short';
      const cliArgs = ['--run-today', '--only', only];
      if (body?.durationOverride) {
        cliArgs.push('--duration-override', String(Number(body.durationOverride)));
      }
      if (body?.upload) {
        const privacy = ['scheduled', 'private', 'unlisted', 'public'].includes(body?.privacy)
          ? body.privacy
          : 'unlisted';
        cliArgs.push('--upload', '--privacy', privacy);
      }
      const task = spawnTrackedTask(`Daily Autopilot (${only})`, 'daily-autopilot.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/voice-shorts/run-now') {
      const body = await readBodyJson(req);
      const topic = sanitizeText(String(body?.topic || '')).trim();
      if (!topic) {
        sendJson(res, 400, { ok: false, error: 'Topic is required' });
        return;
      }
      const duration = Math.max(20, Math.min(58, Number(body?.duration || 35)));
      const clips = Math.max(1, Math.min(5, Number(body?.clips || 3)));
      const voiceName = typeof body?.voiceName === 'string' && body.voiceName ? body.voiceName : 'Sulafat';
      const cliArgs = [
        '--topic',
        topic,
        '--format',
        'short',
        '--duration',
        String(duration),
        '--visual-mode',
        'multi',
        '--clips',
        String(clips),
        '--voice-mode',
        'guided',
        '--voice-name',
        voiceName,
      ];
      if (body?.upload) {
        const privacy = ['private', 'unlisted', 'public', 'scheduled'].includes(body?.privacy)
          ? body.privacy
          : 'public';
        if (privacy === 'scheduled') {
          cliArgs.push('--upload', '--privacy', 'private', '--publish-at', getNextPeakPublishUtc(), '--post-comment');
        } else {
          cliArgs.push('--upload', '--privacy', privacy, '--post-comment');
        }
      }
      const task = spawnTrackedTask(`Voice Short (${voiceName}): ${topic}`, 'pipeline.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/voice-shorts/autopilot/config') {
      const body = await readBodyJson(req);
      const prev = await loadVoiceAutopilotConfig();
      const nextCfg = {
        ...prev,
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : prev.enabled,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        track: VOICE_SHORTS_TRACKS[body?.track] ? body.track : prev.track,
        voiceName:
          ['Sulafat', 'Achernar', 'Aoede', 'Vindemiatrix', 'Enceladus', 'auto'].includes(body?.voiceName)
            ? body.voiceName
            : prev.voiceName,
        duration: body?.duration !== undefined ? Math.max(20, Math.min(58, Number(body.duration))) : prev.duration,
        clips: body?.clips !== undefined ? Math.max(1, Math.min(5, Number(body.clips))) : prev.clips,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
      };
      nextCfg.windowsTaskSynced = await syncVoiceShortsWindowsTask(nextCfg);
      await saveVoiceAutopilotConfig(nextCfg);
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, voiceAutopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/voice-shorts/autopilot/start-daily') {
      const body = await readBodyJson(req);
      const prev = await loadVoiceAutopilotConfig();
      const nextCfg = {
        enabled: true,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        track: VOICE_SHORTS_TRACKS[body?.track] ? body.track : prev.track,
        voiceName:
          ['Sulafat', 'Achernar', 'Aoede', 'Vindemiatrix', 'Enceladus', 'auto'].includes(body?.voiceName)
            ? body.voiceName
            : prev.voiceName,
        duration: body?.duration !== undefined ? Math.max(20, Math.min(58, Number(body.duration))) : prev.duration,
        clips: body?.clips !== undefined ? Math.max(1, Math.min(5, Number(body.clips))) : prev.clips,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        lastTriggeredDate: getLocalDateKey(),
        windowsTaskSynced: false,
      };
      nextCfg.windowsTaskSynced = await syncVoiceShortsWindowsTask(nextCfg);
      await saveVoiceAutopilotConfig(nextCfg);

      const cliArgs = [
        '--run-today',
        '--track',
        nextCfg.track,
        '--voice-name',
        nextCfg.voiceName,
        '--duration',
        String(nextCfg.duration),
        '--clips',
        String(nextCfg.clips),
        '--upload',
        '--privacy',
        nextCfg.privacy,
      ];
      const task = spawnTrackedTask(
        `Daily Voice Short Autopilot (${nextCfg.voiceName}, ${nextCfg.privacy})`,
        'voice-shorts-autopilot.mjs',
        cliArgs
      );
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, voiceAutopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && /^\/api\/tasks\/[^/]+\/cancel$/.test(pathname)) {
      const taskId = pathname.split('/')[3];
      const task = activeTasks.get(taskId);
      const child = activeChildren.get(taskId);
      if (!task) {
        sendJson(res, 404, { ok: false, error: 'Task not found' });
        return;
      }
      if (child) {
        child.kill('SIGTERM');
        activeChildren.delete(taskId);
      }
      task.status = 'cancelled';
      task.finishedAtUtc = new Date().toISOString();
      task.progress.step = 'Cancelled by user';
      task.progress.etaSec = 0;
      task.logs.push('[Cancelled by user]');
      sendJson(res, 200, { ok: true, task: serializeTask(task) });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/tasks') {
      sendJson(res, 200, { tasks: [...activeTasks.values()].reverse().map(serializeTask) });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Random stars YouTube Control Panel live at http://localhost:${PORT}`);
});

// Built-in background daily scheduler loop (fires once per day at configured local time while server is up)
setInterval(async () => {
  try {
    const today = getLocalDateKey();
    const now = new Date();
    const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const cfg = await loadAutopilotConfig();
    if (cfg.enabled && cfg.lastTriggeredDate !== today && nowHHMM >= cfg.dailyTimeLocal) {
      const anyAutopilotRunning = [...activeTasks.values()].some(
        (t) => t.status === 'running' && t.script === 'daily-autopilot.mjs'
      );
      if (!anyAutopilotRunning) {
        cfg.lastTriggeredDate = today;
        await saveAutopilotConfig(cfg);
        spawnTrackedTask(
          `Scheduled Daily Autopilot (${cfg.only}, ${cfg.privacy})`,
          'daily-autopilot.mjs',
          ['--run-today', '--only', cfg.only, '--upload', '--privacy', cfg.privacy]
        );
      }
    }

    const vsCfg = await loadVoiceAutopilotConfig();
    if (vsCfg.enabled && vsCfg.lastTriggeredDate !== today && nowHHMM >= vsCfg.dailyTimeLocal) {
      const anyVoiceRunning = [...activeTasks.values()].some(
        (t) => t.status === 'running' && t.script === 'voice-shorts-autopilot.mjs'
      );
      if (!anyVoiceRunning) {
        vsCfg.lastTriggeredDate = today;
        await saveVoiceAutopilotConfig(vsCfg);
        spawnTrackedTask(
          `Scheduled Daily Voice Short (${vsCfg.voiceName}, ${vsCfg.privacy})`,
          'voice-shorts-autopilot.mjs',
          [
            '--run-today',
            '--track',
            vsCfg.track,
            '--voice-name',
            vsCfg.voiceName,
            '--duration',
            String(vsCfg.duration),
            '--clips',
            String(vsCfg.clips),
            '--upload',
            '--privacy',
            vsCfg.privacy,
          ]
        );
      }
    }
  } catch {
    // non-fatal scheduler tick
  }
}, 60 * 1000);
