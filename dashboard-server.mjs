import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { loadEnv } from './lib/env.mjs';
import { sanitizeText } from './lib/sanitizer.mjs';
import {
  getDataRoot,
  getGitHubToken,
  isCloudEnv,
  isGistConfigured,
  pullCloudStateToDir,
  pushCloudFilesFromDir,
  readCloudJson,
  writeCloudJson,
} from './lib/cloud-state.mjs';
import { getAuthorizedAccessToken, getMyChannel, hasYouTubeCredentials } from './youtube-client.mjs';
import { CH2_PSYCHOLOGY_TOPICS, CH2_VOICES, loadCh2State } from './lib/ch2-psychology-catalog.mjs';
import { generateGuidedScript } from './lib/voice-engine.mjs';
import { collectChannelSnapshot, fetchVideoDeepAnalytics, generateWeeklyReport } from './lib/analytics-engine.mjs';
import { loadAppliedActions, recordResolvedImprovement, recordTitleAction } from './lib/action-tracker.mjs';
import { runSelfHeal } from './lib/self-healer.mjs';
import { runAutonomousLearningCycle } from './lib/strategy-learner.mjs';
import { runAutoCommentReplies } from './lib/comment-replier.mjs';
import {
  buildCommunityHubPack,
  generateFreshCommunityPackWithGemini,
  getWeeklyCommunityPolls,
  loadCommunityState,
  saveCommunityState,
} from './lib/community-polls.mjs';
import { appendActivity, defaultSystemStatus, saveSystemStatus } from './lib/activity-logger.mjs';
import { CH2_VIRAL_SLOTS_UTC, getNextViralPublishUtc, getViralScheduleSummary } from './lib/viral-scheduler.mjs';
import { uploadRemainingThumbnails } from './upload-all-thumbnails.mjs';
import { AUTO_VOICE_ROTATION, VOICE_SHORTS_TRACKS } from './lib/voice-shorts-catalog.mjs';
import {
  fetchFacebookPageSnapshot,
  getFacebookPageSeoBlueprint,
  hasFacebookCredentials,
  loadFbConfig,
  loadFbState,
  optimizeFacebookPageSeo,
  runFacebookCommentReplies,
  saveFbConfig,
  saveFbState,
} from './lib/facebook-client.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const ROOT_DIR = import.meta.dirname;
loadEnv(ROOT_DIR);

const DATA_ROOT = getDataRoot(ROOT_DIR);
const HOST = '127.0.0.1';
const PORT = 3847;
const GITHUB_REPO = process.env.GITHUB_REPO || 'tesmarkhan4-jpg/youtube-automation-studio';
const AUTH_COOKIE_NAME = 'rs_session';
const activeTasks = new Map();
const activeChildren = new Map();
const probeCache = { ytHealth: { ts: 0, value: null }, ghFailure: { ts: 0, runId: null, value: null } };
let taskSeq = 1;

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex');
}

function signSessionToken(secret) {
  return crypto.createHmac('sha256', String(secret)).update('rs-dashboard-v1').digest('hex');
}

function parseCookies(req) {
  const out = {};
  const raw = String(req.headers?.cookie || '');
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function timingSafeEqualHex(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function isAuthorizedRequest(req) {
  const secret = process.env.DASHBOARD_ACCESS_KEY;
  if (!secret) return true;
  const hdrKey = req.headers?.['x-dashboard-key'];
  if (hdrKey && timingSafeEqualHex(sha256Hex(hdrKey), sha256Hex(secret))) {
    return true;
  }
  const cookies = parseCookies(req);
  const expectedToken = signSessionToken(secret);
  return Boolean(cookies[AUTH_COOKIE_NAME] && timingSafeEqualHex(cookies[AUTH_COOKIE_NAME], expectedToken));
}

function isGitHubWorkerConfigured() {
  return Boolean(getGitHubToken() && GITHUB_REPO);
}

async function dispatchGitHubWorkflow(workflowFile, inputs = {}, label = '') {
  const token = getGitHubToken();
  if (!token) {
    throw new Error('GH_CLOUD_TOKEN is missing in cloud environment variables.');
  }
  const url = `https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/${encodeURIComponent(
    workflowFile
  )}/dispatches`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'youtube-automation-studio',
    },
    body: JSON.stringify({
      ref: 'main',
      inputs,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub Actions dispatch failed (HTTP ${res.status}): ${errText.slice(0, 160)}`);
  }
  const nowIso = new Date().toISOString();
  return {
    id: `gh-queued-${Date.now()}`,
    label: label || `Cloud Worker (${workflowFile})`,
    script: workflowFile,
    status: 'running',
    startedAtUtc: nowIso,
    finishedAtUtc: null,
    exitCode: null,
    elapsedSec: 1,
    heartbeatAgoSec: 0,
    runUrl: `https://github.com/${GITHUB_REPO}/actions`,
    progress: {
      pct: 6,
      stage: 'Cloud Queue',
      step: `Dispatched to GitHub Actions (${workflowFile})`,
      etaSec: null,
      detail: 'Provisioning runner',
      updatedAtUtc: nowIso,
    },
    logs: [
      `Dispatched ${workflowFile} on ${GITHUB_REPO}`,
      `Live runner view: https://github.com/${GITHUB_REPO}/actions`,
    ],
  };
}

async function fetchGitHubWorkflowRuns() {
  const token = getGitHubToken();
  if (!token) return [];
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/actions/runs?per_page=8`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'youtube-automation-studio',
      },
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    const runs = Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
    const nowMs = Date.now();
    return runs.map((r) => {
      const startMs = Date.parse(r.run_started_at || r.created_at || '');
      const endMs = r.status === 'completed' ? Date.parse(r.updated_at || '') : nowMs;
      const updMs = Date.parse(r.updated_at || r.created_at || '');
      const mappedStatus =
        r.status === 'completed'
          ? r.conclusion === 'success'
            ? 'done'
            : r.conclusion === 'cancelled'
            ? 'cancelled'
            : 'failed'
          : 'running';
      const pct = mappedStatus === 'done' ? 100 : mappedStatus === 'running' ? (r.status === 'in_progress' ? 55 : 12) : 100;
      return {
        id: `gh-${r.id}`,
        label: `${r.name || 'Cloud Worker'} #${r.run_number}`,
        script: r.path || 'github-actions',
        status: mappedStatus,
        startedAtUtc: r.created_at,
        finishedAtUtc: r.status === 'completed' ? r.updated_at : null,
        exitCode: mappedStatus === 'done' ? 0 : mappedStatus === 'failed' ? 1 : null,
        elapsedSec: Number.isFinite(startMs) ? Math.max(0, Math.round((endMs - startMs) / 1000)) : 0,
        heartbeatAgoSec: Number.isFinite(updMs) ? Math.max(0, Math.round((nowMs - updMs) / 1000)) : 0,
        runUrl: r.html_url,
        progress: {
          pct,
          stage: 'GitHub Cloud',
          step: r.status === 'completed' ? `Finished (${r.conclusion})` : `Cloud status: ${r.status}`,
          etaSec: null,
          detail: r.event || '',
          updatedAtUtc: r.updated_at || r.created_at,
        },
        logs: [
          `Workflow: ${r.name || 'Cloud Worker'} #${r.run_number} (${r.event})`,
          `Status: ${r.status}${r.conclusion ? ` -> ${r.conclusion}` : ''}`,
          `Logs: ${r.html_url}`,
        ],
      };
    });
  } catch {
    return [];
  }
}

async function cancelGitHubWorkflowRun(runId) {
  const token = getGitHubToken();
  if (!token) throw new Error('GH_CLOUD_TOKEN missing');
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/actions/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'youtube-automation-studio',
    },
  });
  if (!res.ok && res.status !== 202) {
    throw new Error(`Cancel failed (HTTP ${res.status})`);
  }
  return true;
}

async function readOptionalJson(relPath, fallback = null) {
  return readCloudJson(DATA_ROOT, relPath, fallback, { fallbackReadRoot: ROOT_DIR });
}

async function loadCloudSystemStatus() {
  const raw = await readOptionalJson('assets/autonomous-status.json', null);
  return {
    ...defaultSystemStatus(),
    ...(raw && typeof raw === 'object' ? raw : {}),
  };
}

async function probeYouTubeAuthHealth() {
  const now = Date.now();
  if (probeCache.ytHealth.value && now - probeCache.ytHealth.ts < 30_000) {
    return probeCache.ytHealth.value;
  }
  const hasCreds = await hasYouTubeCredentials().catch(() => false);
  if (!hasCreds) {
    const val = {
      ok: false,
      checkedAt: new Date().toISOString(),
      reason: 'YouTube OAuth credentials missing (YOUTUBE_CLIENT_JSON / YOUTUBE_TOKEN_JSON not loaded)',
    };
    probeCache.ytHealth = { ts: now, value: val };
    return val;
  }
  try {
    await getAuthorizedAccessToken();
    const val = { ok: true, checkedAt: new Date().toISOString(), reason: null };
    probeCache.ytHealth = { ts: now, value: val };
    return val;
  } catch (err) {
    const rawMsg = err?.message || 'YouTube OAuth token refresh failed';
    const val = {
      ok: false,
      checkedAt: new Date().toISOString(),
      reason: `YouTube Auth Failure: ${rawMsg} (run node youtube-auth.mjs && node sync-cloud-secrets.mjs)`,
    };
    probeCache.ytHealth = { ts: now, value: val };
    return val;
  }
}

async function fetchGitHubRunFailureDetail(runId) {
  const cleanId = String(runId || '').replace(/^gh-/, '');
  if (!/^\d+$/.test(cleanId)) return null;
  const now = Date.now();
  if (probeCache.ghFailure.runId === cleanId && probeCache.ghFailure.value && now - probeCache.ghFailure.ts < 45_000) {
    return probeCache.ghFailure.value;
  }
  const token = getGitHubToken();
  if (!token) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/actions/runs/${encodeURIComponent(cleanId)}/jobs`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'youtube-automation-studio',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const failedJob = jobs.find((j) => j.conclusion && !['success', 'skipped'].includes(j.conclusion)) || jobs[0];
    if (!failedJob) return null;
    const failedStep = (failedJob.steps || []).find((s) => s.conclusion && !['success', 'skipped'].includes(s.conclusion));
    const detail = {
      runId: cleanId,
      failedJob: failedJob.name || 'Cloud Job',
      failedStep: failedStep?.name || failedJob.name || 'Workflow Step',
      conclusion: failedStep?.conclusion || failedJob.conclusion || 'failure',
      htmlUrl: failedJob.html_url || `https://github.com/${GITHUB_REPO}/actions/runs/${cleanId}`,
      completedAt: failedJob.completed_at || failedJob.started_at || null,
    };
    probeCache.ghFailure = { ts: now, runId: cleanId, value: detail };
    return detail;
  } catch {
    return null;
  }
}

function computeLiveSystemHealth({ autonomousMasterConfig, systemStatus, tasks, ytHealth, latestFailureDetail }) {
  const runningTasks = (tasks || []).filter((t) => t.status === 'running');
  const statusAgeMs = systemStatus?.updatedAt ? Date.now() - Date.parse(systemStatus.updatedAt) : Infinity;
  const isStaleRunning = systemStatus?.state === 'running' && runningTasks.length === 0 && statusAgeMs > 100 * 60 * 1000;
  const isActivelyRunning = runningTasks.length > 0 || (systemStatus?.state === 'running' && statusAgeMs <= 100 * 60 * 1000);

  const lastSuccessMs = Date.parse(systemStatus?.lastSuccessAt || 0) || 0;
  const lastFailedMs = Date.parse(systemStatus?.lastFailedAt || 0) || 0;
  const latestTask = (tasks || [])[0] || null;
  const latestTaskMs = latestTask ? Date.parse(latestTask.finishedAtUtc || latestTask.startedAtUtc || 0) || 0 : 0;

  if (isActivelyRunning) {
    const active = runningTasks[0];
    return {
      indicatorState: 'running',
      badgeText: 'RUNNING LIVE',
      headline: active ? `${active.label}` : `${systemStatus?.currentStep || 'Autonomous Master Running'}`,
      detail: active?.progress?.step || systemStatus?.stepDetail || 'Working live now...',
      stopReason: ytHealth && !ytHealth.ok ? ytHealth.reason : null,
      failedStep: null,
      failedAt: null,
      runId: systemStatus?.runId || (active?.id?.startsWith('gh-') ? active.id.slice(3) : null),
      runUrl: active?.runUrl || systemStatus?.runUrl || null,
      ytAuthOk: Boolean(ytHealth?.ok),
      ytAuthError: ytHealth?.ok ? null : ytHealth?.reason || null,
      runningTaskCount: runningTasks.length,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  if (ytHealth && !ytHealth.ok) {
    return {
      indicatorState: 'error',
      badgeText: 'AUTH ERROR',
      headline: 'YouTube connection failed - autonomous uploads blocked',
      detail: 'Reconnect YouTube OAuth token so uploads & analytics can resume.',
      stopReason: ytHealth.reason,
      failedStep: 'YouTube OAuth Verification',
      failedAt: ytHealth.checkedAt,
      runId: systemStatus?.runId || null,
      runUrl: systemStatus?.runUrl || null,
      ytAuthOk: false,
      ytAuthError: ytHealth.reason,
      runningTaskCount: 0,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  if (isStaleRunning) {
    return {
      indicatorState: 'error',
      badgeText: 'STOPPED / TIMED OUT',
      headline: `Run interrupted unexpectedly at "${systemStatus?.currentStep || 'unknown step'}"`,
      detail: `No heartbeat for ${Math.round(statusAgeMs / 60000)}m (worker process crashed or runner timed out).`,
      stopReason: `Stalled at step "${systemStatus?.currentStep || 'unknown'}" after ${systemStatus?.startedAt || 'start'}`,
      failedStep: systemStatus?.currentStep || 'Worker Execution',
      failedAt: systemStatus?.updatedAt || null,
      runId: systemStatus?.runId || null,
      runUrl: systemStatus?.runUrl || null,
      ytAuthOk: true,
      ytAuthError: null,
      runningTaskCount: 0,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  const hasNewerRecordedFailure =
    systemStatus?.state === 'failed' && lastFailedMs > 0 && lastFailedMs >= lastSuccessMs;
  const hasNewerTaskFailure =
    latestTask && latestTask.status === 'failed' && latestTaskMs > lastSuccessMs;

  if (hasNewerRecordedFailure || hasNewerTaskFailure) {
    const exactStep =
      systemStatus?.failedStep ||
      latestFailureDetail?.failedStep ||
      latestTask?.label ||
      'Autonomous Workflow';
    const exactReason =
      systemStatus?.stopReason ||
      (latestFailureDetail
        ? `GitHub step "${latestFailureDetail.failedStep}" ended with ${latestFailureDetail.conclusion}`
        : `Task "${latestTask?.label || 'worker'}" exited with error (exitCode=${latestTask?.exitCode ?? 'non-zero'})`);
    return {
      indicatorState: 'error',
      badgeText: 'STOPPED / ERROR',
      headline: `Last cycle failed at: ${exactStep}`,
      detail: exactReason,
      stopReason: exactReason,
      failedStep: exactStep,
      failedAt: systemStatus?.lastFailedAt || latestTask?.finishedAtUtc || null,
      runId: systemStatus?.runId || latestFailureDetail?.runId || null,
      runUrl: systemStatus?.runUrl || latestFailureDetail?.htmlUrl || latestTask?.runUrl || null,
      ytAuthOk: true,
      ytAuthError: null,
      runningTaskCount: 0,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  if (systemStatus?.state === 'stopped' && !autonomousMasterConfig?.enabled) {
    return {
      indicatorState: 'paused',
      badgeText: 'STOPPED BY USER',
      headline: '24/7 Autonomous System is currently stopped',
      detail: systemStatus?.stopReason || 'Paused cleanly by user. Click Start to resume 24/7 automation.',
      stopReason: systemStatus?.stopReason || 'Manually stopped by user',
      failedStep: null,
      failedAt: systemStatus?.finishedAt || null,
      runId: null,
      runUrl: null,
      ytAuthOk: true,
      ytAuthError: null,
      runningTaskCount: 0,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  if (autonomousMasterConfig?.enabled) {
    return {
      indicatorState: 'active',
      badgeText: '24/7 ACTIVE',
      headline: `Scheduled daily at ${autonomousMasterConfig.dailyTimeLocal} local + Cloud 18:00 UTC`,
      detail: systemStatus?.lastSuccessAt
        ? `Last completed cycle: ${systemStatus.lastSuccessAt.slice(0, 16).replace('T', ' ')} UTC`
        : 'Ready for next automatic daily run',
      stopReason: null,
      failedStep: null,
      failedAt: null,
      runId: systemStatus?.runId || null,
      runUrl: systemStatus?.runUrl || null,
      ytAuthOk: true,
      ytAuthError: null,
      runningTaskCount: 0,
      lastSuccessAt: systemStatus?.lastSuccessAt || null,
    };
  }

  return {
    indicatorState: 'paused',
    badgeText: 'PAUSED',
    headline: '24/7 Autonomous System is paused',
    detail: systemStatus?.lastSuccessAt
      ? `Last completed: ${systemStatus.lastSuccessAt.slice(0, 16).replace('T', ' ')} UTC`
      : 'Click Start 24/7 Full Autonomous System to activate daily runs',
    stopReason: null,
    failedStep: null,
    failedAt: null,
    runId: null,
    runUrl: null,
    ytAuthOk: true,
    ytAuthError: null,
    runningTaskCount: 0,
    lastSuccessAt: systemStatus?.lastSuccessAt || null,
  };
}

async function buildMergedDailyActivity() {
  const [actLog, learning, selfHealLog, cloudJobs] = await Promise.all([
    readOptionalJson('assets/autonomous-activity.json', { entries: [] }),
    readOptionalJson('assets/autonomous-learning.json', null),
    readOptionalJson('assets/self-heal-log.json', []),
    readOptionalJson('assets/recent-cloud-jobs.json', []),
  ]);

  const rawEntries = Array.isArray(actLog) ? actLog : Array.isArray(actLog?.entries) ? actLog.entries : [];
  const entries = [...rawEntries];
  const existingKeys = new Set(
    entries.map((e) => `${e.date}|${e.type}|${e.videoId || ''}|${e.title}`)
  );

  const pushUnique = (item) => {
    const key = `${item.date}|${item.type}|${item.videoId || ''}|${item.title}`;
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    entries.push(item);
  };

  for (const exp of learning?.experiments || []) {
    const ts = exp.appliedAtUtc || new Date().toISOString();
    pushUnique({
      id: `exp_${exp.videoId}_${ts.slice(0, 10)}`,
      timestamp: ts,
      date: ts.slice(0, 10),
      type: 'seo_upgrade',
      status: 'ok',
      title: `SEO Upgrade: ${exp.newTitle || exp.videoId}`,
      summary: `Tags updated (${exp.tagsCount || 0}) | Status: ${exp.status || 'monitoring'}`,
      videoId: exp.videoId || null,
      videoUrl: exp.videoId ? `https://youtu.be/${exp.videoId}` : null,
      runId: null,
      runUrl: null,
      durationSec: null,
      error: null,
    });
  }

  for (const job of Array.isArray(cloudJobs) ? cloudJobs : []) {
    const ts = job.renderedAtUtc || new Date().toISOString();
    const vidIdMatch = String(job.youtubeUrl || '').match(/(?:youtu\.be\/|v=)([a-zA-Z0-9_-]{5,20})/);
    const vidId = vidIdMatch ? vidIdMatch[1] : null;
    pushUnique({
      id: `job_${job.jobSlug}`,
      timestamp: ts,
      date: ts.slice(0, 10),
      type: job.format === 'short' ? 'upload_short' : 'upload_long',
      status: 'ok',
      title: `${job.uploaded ? 'Published' : 'Rendered'} ${job.format === 'short' ? 'Short' : 'Long'}: ${job.title || job.jobSlug}`,
      summary: `${Math.round(Number(job.durationSeconds || 0))}s | ${job.sizeMB || 0} MB | ${job.clipCount || 1} visual(s)`,
      videoId: vidId,
      videoUrl: job.youtubeUrl || null,
      runId: null,
      runUrl: null,
      durationSec: null,
      error: null,
    });
  }

  for (const sh of (Array.isArray(selfHealLog) ? selfHealLog : []).slice(-15)) {
    const ts = sh.ranAtUtc || sh.timestamp || new Date().toISOString();
    pushUnique({
      id: `heal_${ts}`,
      timestamp: ts,
      date: ts.slice(0, 10),
      type: 'self_heal',
      status: 'ok',
      title: `Self-Heal Health ${sh.healthScore ?? '-'} / 100`,
      summary: Array.isArray(sh.actions) ? sh.actions.slice(0, 3).join(' | ') : String(sh.summary || 'Self-heal pass'),
      videoId: null,
      videoUrl: null,
      runId: null,
      runUrl: null,
      durationSec: null,
      error: null,
    });
  }

  entries.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));
  return entries.slice(0, 250);
}

function getNextPeakPublishUtc(format = 'short') {
  return getNextViralPublishUtc(format).publishAtIso;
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
  return writeCloudJson(DATA_ROOT, 'assets/autopilot-config.json', nextCfg, { syncToGist: true });
}

function syncWindowsScheduledTask(cfg) {
  if (isCloudEnv() || process.platform !== 'win32') return Promise.resolve(false);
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
    duration: Math.max(18, Math.min(58, Number(cfg?.duration || 24))),
    clips: Math.max(1, Math.min(5, Number(cfg?.clips || 3))),
    privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(cfg?.privacy) ? cfg.privacy : 'public',
    lastTriggeredDate: cfg?.lastTriggeredDate || null,
    windowsTaskSynced: Boolean(cfg?.windowsTaskSynced),
  };
}

async function saveVoiceAutopilotConfig(nextCfg) {
  return writeCloudJson(DATA_ROOT, 'assets/voice-shorts-autopilot.json', nextCfg, { syncToGist: true });
}

function syncVoiceShortsWindowsTask(cfg) {
  if (isCloudEnv() || process.platform !== 'win32') return Promise.resolve(false);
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

async function loadAutonomousMasterConfig() {
  const cfg = await readOptionalJson('assets/autonomous-master.json', null);
  return {
    enabled: Boolean(cfg?.enabled),
    dailyTimeLocal: /^\d{2}:\d{2}$/.test(cfg?.dailyTimeLocal || '') ? cfg.dailyTimeLocal : '18:00',
    privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(cfg?.privacy) ? cfg.privacy : 'public',
    shortDuration: Math.max(18, Math.min(58, Number(cfg?.shortDuration || 24))),
    longDuration: Math.max(300, Math.min(14400, Number(cfg?.longDuration || 1800))),
    autoHealTitles: cfg?.autoHealTitles !== false,
    lastTriggeredDate: cfg?.lastTriggeredDate || null,
    windowsTaskSynced: Boolean(cfg?.windowsTaskSynced),
  };
}

async function saveAutonomousMasterConfig(nextCfg) {
  return writeCloudJson(DATA_ROOT, 'assets/autonomous-master.json', nextCfg, { syncToGist: true });
}

async function loadCh2Config() {
  const cfg = await readOptionalJson('assets/ch2-config.json', null);
  return {
    enabled: cfg?.enabled !== false,
    privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(cfg?.privacy) ? cfg.privacy : 'scheduled',
    shortDuration: Math.max(24, Math.min(58, Number(cfg?.shortDuration || 38))),
    longDuration: Math.max(120, Math.min(900, Number(cfg?.longDuration || 240))),
    updatedAtUtc: cfg?.updatedAtUtc || null,
  };
}

async function saveCh2Config(nextCfg) {
  return writeCloudJson(
    DATA_ROOT,
    'assets/ch2-config.json',
    { ...nextCfg, updatedAtUtc: new Date().toISOString() },
    { syncToGist: true }
  );
}

function syncAutonomousMasterWindowsTask(cfg) {
  if (isCloudEnv() || process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    const taskName = 'RandomStarsAutonomousMaster';
    const psCmd = cfg.enabled
      ? `$ErrorActionPreference='Stop'; $a=New-ScheduledTaskAction -Execute '${process.execPath.replace(/'/g, "''")}' -Argument '"${path
          .join(ROOT_DIR, 'autonomous-master.mjs')
          .replace(/'/g, "''")}" --run-cycle --only both --privacy ${cfg.privacy} --duration-short ${cfg.shortDuration} --duration-long ${cfg.longDuration}' -WorkingDirectory '${ROOT_DIR.replace(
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

async function disableLegacySchedules() {
  const [ap, vs] = await Promise.all([loadAutopilotConfig(), loadVoiceAutopilotConfig()]);
  if (ap.enabled) await saveAutopilotConfig({ ...ap, enabled: false });
  if (vs.enabled) await saveVoiceAutopilotConfig({ ...vs, enabled: false });
}

async function listRenderedJobs() {
  const bySlug = new Map();
  const cloudJobs = await readOptionalJson('assets/recent-cloud-jobs.json', []);
  if (Array.isArray(cloudJobs)) {
    for (const cj of cloudJobs) {
      if (cj?.jobSlug) bySlug.set(cj.jobSlug, cj);
    }
  }

  const jobsDir = path.join(ROOT_DIR, 'jobs');
  if (!isCloudEnv() && fsSync.existsSync(jobsDir)) {
    const entries = await fs.readdir(jobsDir, { withFileTypes: true }).catch(() => []);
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
      bySlug.set(e.name, {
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
  }
  const jobs = [...bySlug.values()];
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
    } else if (scriptRelPath === 'autonomous-master.mjs') {
      const lastLine = task.logs.slice(-3).join(' ').trim() || `Exited with code ${code}`;
      saveSystemStatus(DATA_ROOT, {
        state: 'failed',
        currentStep: task.progress?.stage || 'Autonomous Master',
        stopReason: lastLine,
        finishedAt: task.finishedAtUtc,
        lastFailedAt: task.finishedAtUtc,
      }).catch(() => {});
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

function extractVideoId(urlOrId) {
  const s = String(urlOrId || '').trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/video\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function buildDailyPostedVideos({ snapshot, renderedJobs, dailyActivity, autonomousLearning }) {
  const liveVideos = Array.isArray(snapshot?.videos) ? snapshot.videos : [];
  const liveMap = new Map(liveVideos.map((v) => [v.id, v]));
  const byId = new Map();

  const ensureEntry = (vid) => {
    if (!byId.has(vid)) {
      byId.set(vid, {
        videoId: vid,
        title: vid,
        format: 'short',
        durationSeconds: 0,
        postedAtUtc: null,
        date: '',
        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        youtubeUrl: `https://youtu.be/${vid}`,
        studioEditUrl: `https://studio.youtube.com/video/${vid}/edit`,
        privacyStatus: 'public',
        sourceOrigin: 'System Posted',
        voiceName: null,
        scriptStyle: null,
        clipCount: null,
        slowMotionFactor: null,
        spokenLines: [],
        seo: null,
        topic: null,
        dayLabel: null,
        summary: null,
        runUrl: null,
        viewsTotal: 0,
        views28: 0,
        likesTotal: 0,
        commentsTotal: 0,
        watchHoursLife: 0,
        avgViewPercentage: 0,
        seoScore: null,
        pillar: null,
        inLiveSnapshot: false,
      });
    }
    return byId.get(vid);
  };

  for (const job of Array.isArray(renderedJobs) ? renderedJobs : []) {
    if (!job?.uploaded) continue;
    const vid = extractVideoId(job.youtubeUrl || job.videoUrl);
    if (!vid) continue;
    const e = ensureEntry(vid);
    e.title = job.title || e.title;
    e.format = job.format === 'long' ? 'long' : 'short';
    e.durationSeconds = Number(job.durationSeconds || e.durationSeconds || 0);
    if (job.renderedAtUtc) e.postedAtUtc = job.renderedAtUtc;
    e.thumbnailUrl = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    e.privacyStatus = job.privacyStatus || e.privacyStatus;
    e.sourceOrigin = job.sourceOrigin === 'cloud' ? '24/7 Cloud' : 'Local Studio';
    if (job.voiceName) e.voiceName = job.voiceName;
    if (job.scriptStyle) e.scriptStyle = job.scriptStyle;
    if (job.clipCount) e.clipCount = Number(job.clipCount);
    if (job.slowMotionFactor) e.slowMotionFactor = job.slowMotionFactor;
    if (Array.isArray(job.spokenLines) && job.spokenLines.length) e.spokenLines = job.spokenLines;
    if (job.seo) e.seo = job.seo;
  }

  for (const act of Array.isArray(dailyActivity) ? dailyActivity : []) {
    if (act?.type !== 'upload_short' && act?.type !== 'upload_long') continue;
    const vid = extractVideoId(act.videoId || act.videoUrl);
    if (!vid) continue;
    const e = ensureEntry(vid);
    if (act.title && (!e.title || e.title === vid)) e.title = act.title;
    if (!e.format || e.format === 'short') {
      e.format = act.type === 'upload_long' ? 'long' : 'short';
    }
    if (act.timestamp && (!e.postedAtUtc || Date.parse(act.timestamp) > Date.parse(e.postedAtUtc))) {
      e.postedAtUtc = act.timestamp;
    }
    if (act.summary) e.summary = act.summary;
    if (act.runUrl) e.runUrl = act.runUrl;
    if (e.sourceOrigin === 'System Posted') {
      e.sourceOrigin = act.runUrl ? '24/7 Cloud' : 'System Posted';
    }
  }

  for (const h of Array.isArray(autonomousLearning?.publishedTopicHistory) ? autonomousLearning.publishedTopicHistory : []) {
    const vid = extractVideoId(h?.videoId);
    if (!vid) continue;
    const e = ensureEntry(vid);
    if (h.format === 'long' || h.format === 'short') e.format = h.format;
    if (h.topic) e.topic = h.topic;
    if (h.dayLabel) e.dayLabel = h.dayLabel;
    if (h.publishedAtUtc && !e.postedAtUtc) e.postedAtUtc = h.publishedAtUtc;
  }

  for (const v of liveVideos) {
    if (!v?.id || v.privacyStatus !== 'public') continue;
    const pubDate = String(v.publishedAt || '').slice(0, 10);
    if (pubDate < '2026-12-08' && !byId.has(v.id)) continue;
    const e = ensureEntry(v.id);
    if (!e.postedAtUtc) {
      e.postedAtUtc = v.publishedAt && String(v.publishedAt).includes('T')
        ? v.publishedAt
        : `${pubDate}T12:00:00.000Z`;
    }
    if (e.sourceOrigin === 'System Posted') e.sourceOrigin = 'YouTube Channel';
  }

  const nowMs = Date.now();
  const out = [];
  for (const e of byId.values()) {
    const live = liveMap.get(e.videoId);
    const tsMs = Date.parse(e.postedAtUtc || '') || 0;
    // Skip videos removed from YouTube (e.g. old deleted duplicates) while keeping brand-new uploads (<2h)
    if (liveMap.size > 0 && !live && tsMs > 0 && nowMs - tsMs > 2 * 3600 * 1000) {
      continue;
    }

    if (live) {
      e.inLiveSnapshot = true;
      e.title = live.title || e.title;
      e.durationSeconds = Number(live.durationSeconds || e.durationSeconds || 0);
      e.format = e.durationSeconds > 0 ? (e.durationSeconds <= 180 ? 'short' : 'long') : e.format;
      e.thumbnailUrl = live.thumbnailUrl || e.thumbnailUrl;
      e.privacyStatus = live.privacyStatus || e.privacyStatus;
      e.viewsTotal = Number(live.viewsTotal || 0);
      e.views28 = Number(live.views28 || 0);
      e.likesTotal = Number(live.likesTotal || 0);
      e.commentsTotal = Number(live.commentsTotal || 0);
      e.watchHoursLife = Number(live.watchHoursLife || 0);
      e.avgViewPercentage = Number(live.avgViewPercentage || 0);
      e.seoScore = live.seoScore != null ? Number(live.seoScore) : null;
      e.pillar = live.pillar || null;
      if (!e.postedAtUtc && live.publishedAt) {
        e.postedAtUtc = String(live.publishedAt).includes('T')
          ? live.publishedAt
          : `${String(live.publishedAt).slice(0, 10)}T12:00:00.000Z`;
      }
    }

    e.date = e.postedAtUtc ? String(e.postedAtUtc).slice(0, 10) : '';
    out.push(e);
  }

  out.sort((a, b) => (Date.parse(b.postedAtUtc || '') || 0) - (Date.parse(a.postedAtUtc || '') || 0));
  return out;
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
    autonomousMasterConfig,
    autonomousLearning,
    commentRepliesState,
    systemStatus,
    dailyActivity,
    ytHealth,
    ytCreds,
    cloudTasks,
    facebookConfig,
    facebookState,
    communityState,
  ] = await Promise.all([
    readOptionalJson('assets/dashboard-snapshot.json', null),
    readOptionalJson('assets/reports/weekly-latest.json', null),
    readOptionalJson('assets/self-heal-log.json', []),
    readOptionalJson('assets/pillar-weights.json', null),
    readOptionalJson('thumbnail-upload-report.json', { uploaded: [], errors: [] }),
    readOptionalJson('assets/daily-schedule-state.json', { nextSlotIndex: 0, runs: [] }),
    readOptionalJson('assets/used-history.json', { videos: [], music: [] }),
    loadAppliedActions(DATA_ROOT),
    listRenderedJobs(),
    loadAutopilotConfig(),
    getMusicLibrarySummary(),
    loadVoiceAutopilotConfig(),
    readOptionalJson('assets/voice-shorts-state.json', { nextSlotIndex: 0, runs: [] }),
    loadAutonomousMasterConfig(),
    readOptionalJson('assets/autonomous-learning.json', null),
    readOptionalJson('assets/comment-replies.json', { totalReplied: 0, updatedAt: null, entries: [] }),
    loadCloudSystemStatus(),
    buildMergedDailyActivity(),
    probeYouTubeAuthHealth(),
    hasYouTubeCredentials(),
    isCloudEnv() ? fetchGitHubWorkflowRuns() : Promise.resolve([]),
    loadFbConfig(DATA_ROOT),
    loadFbState(DATA_ROOT),
    loadCommunityState(DATA_ROOT),
  ]);

  const tasksList = isCloudEnv() ? cloudTasks : [...activeTasks.values()].reverse().map(serializeTask);
  const latestFailedCloudTask = isCloudEnv()
    ? tasksList.find((t) => t.status === 'failed')
    : null;
  const latestFailureDetail = latestFailedCloudTask
    ? await fetchGitHubRunFailureDetail(latestFailedCloudTask.id).catch(() => null)
    : null;
  const liveSystemHealth = computeLiveSystemHealth({
    autonomousMasterConfig,
    systemStatus,
    tasks: tasksList,
    ytHealth,
    latestFailureDetail,
  });

  const dailyPostedVideos = buildDailyPostedVideos({
    snapshot,
    renderedJobs,
    dailyActivity,
    autonomousLearning,
  });

  let ch2Connected = false;
  let ch2Channel = null;
  let ch2Config = await loadCh2Config();
  let ch2State = await loadCh2State(ROOT_DIR).catch(() => ({ usedTopicIds: [], usedLongTopicIds: [], publishedHistory: [] }));
  let ch2JobsList = (await readOptionalJson('assets/ch2-jobs.json', [])) || [];
  try {
    ch2Connected = await hasYouTubeCredentials('ch2');
    if (ch2Connected) {
      const ch2Items = await getMyChannel('ch2').catch(() => []);
      if (ch2Items[0]) {
        ch2Channel = {
          id: ch2Items[0].id,
          title: ch2Items[0].snippet?.title || 'Channel #2',
          handle: ch2Items[0].snippet?.customUrl || '',
          subscribers: Number(ch2Items[0].statistics?.subscriberCount || 0),
          views: Number(ch2Items[0].statistics?.viewCount || 0),
          videoCount: Number(ch2Items[0].statistics?.videoCount || 0),
        };
      }
    }
  } catch {
    ch2Connected = false;
  }

  const ch2MergedJobs = [];
  const seenCh2Slugs = new Set();
  for (const j of [...renderedJobs, ...ch2JobsList]) {
    if (!j?.jobSlug) continue;
    const isCh2 = j.channelKey === 'ch2' || String(j.jobSlug).startsWith('ch2-');
    if (!isCh2 || seenCh2Slugs.has(j.jobSlug)) continue;
    seenCh2Slugs.add(j.jobSlug);
    ch2MergedJobs.push(j);
  }

  return {
    generatedAtUtc: new Date().toISOString(),
    runtimeMode: isCloudEnv() ? 'vercel-cloud' : 'local',
    cloudStatus: {
      githubWorkerConfigured: isGitHubWorkerConfigured(),
      gistStateConfigured: isGistConfigured(),
      githubRepo: GITHUB_REPO,
    },
    apis: {
      youtubeOAuth: ytCreds,
      facebook: hasFacebookCredentials(),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      pexels: Boolean(process.env.PEXELS_API_KEY),
      pixabay: Boolean(process.env.PIXABAY_API_KEY),
      freesound: Boolean(process.env.FREESOUND_API_KEY),
    },
    facebookConfig,
    facebookState,
    facebookSeoBlueprint: getFacebookPageSeoBlueprint(),
    snapshot,
    weeklyReport,
    communityPolls: getWeeklyCommunityPolls(snapshot),
    communityHub: buildCommunityHubPack({ snapshot, dailyPostedVideos, communityState }),
    viralSchedule: getViralScheduleSummary(),
    channel2: {
      connected: ch2Connected,
      channel: ch2Channel,
      config: ch2Config,
      state: ch2State,
      schedule: CH2_VIRAL_SLOTS_UTC,
      jobs: ch2MergedJobs.slice(0, 16),
      topics: CH2_PSYCHOLOGY_TOPICS,
      voices: CH2_VOICES,
    },
    appliedActions,
    renderedJobs,
    dailyPostedVideos,
    autopilotConfig,
    voiceAutopilotConfig,
    voiceShortsState,
    autonomousMasterConfig,
    autonomousLearning,
    commentRepliesSummary: {
      totalReplied: Number(commentRepliesState?.totalReplied || (commentRepliesState?.entries || []).length || 0),
      updatedAt: commentRepliesState?.updatedAt || null,
      recent: (commentRepliesState?.entries || []).slice(0, 5),
    },
    systemStatus,
    liveSystemHealth,
    dailyActivity,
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
    tasks: tasksList,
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

export async function handleRequest(req, res) {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers?.host || `${HOST}:${PORT}`}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/') {
      const htmlPath = path.join(ROOT_DIR, 'dashboard', 'index.html');
      const html = await fs.readFile(htmlPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      const ytCreds = await hasYouTubeCredentials();
      sendJson(res, 200, {
        ok: true,
        runtimeMode: isCloudEnv() ? 'vercel-cloud' : 'local',
        githubWorkerConfigured: isGitHubWorkerConfigured(),
        gistStateConfigured: isGistConfigured(),
        authRequired: Boolean(process.env.DASHBOARD_ACCESS_KEY),
        apis: {
          youtubeOAuth: ytCreds,
          gemini: Boolean(process.env.GEMINI_API_KEY),
          pexels: Boolean(process.env.PEXELS_API_KEY),
          pixabay: Boolean(process.env.PIXABAY_API_KEY),
          freesound: Boolean(process.env.FREESOUND_API_KEY),
        },
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/auth/status') {
      sendJson(res, 200, {
        authRequired: Boolean(process.env.DASHBOARD_ACCESS_KEY),
        authenticated: isAuthorizedRequest(req),
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const secret = process.env.DASHBOARD_ACCESS_KEY;
      if (!secret) {
        sendJson(res, 200, { ok: true, authRequired: false });
        return;
      }
      const body = await readBodyJson(req);
      const supplied = String(body?.key || '').trim();
      if (!timingSafeEqualHex(sha256Hex(supplied), sha256Hex(secret))) {
        sendJson(res, 401, { ok: false, error: 'Invalid Dashboard Access Key' });
        return;
      }
      const token = signSessionToken(secret);
      const cookieParts = [
        `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=2592000',
      ];
      if (isCloudEnv()) cookieParts.push('Secure');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': cookieParts.join('; '),
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      });
      res.end(JSON.stringify({ ok: true }));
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

    if (!isAuthorizedRequest(req)) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized: please sign in with Dashboard Access Key' });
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
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const snapshot = await collectChannelSnapshot(DATA_ROOT);
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/dashboard-snapshot.json']).catch(() => {});
      }
      sendJson(res, 200, { ok: true, snapshot });
      return;
    }

    if (req.method === 'GET' && /^\/api\/video\/[a-zA-Z0-9_-]{5,20}\/analytics$/.test(pathname)) {
      const videoId = pathname.split('/')[3];
      const deep = await fetchVideoDeepAnalytics(DATA_ROOT, videoId);
      sendJson(res, 200, { ok: true, analytics: deep });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/weekly-report') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const snapshot =
        (await readOptionalJson('assets/dashboard-snapshot.json', null)) || (await collectChannelSnapshot(DATA_ROOT));
      const report = await generateWeeklyReport(DATA_ROOT, snapshot);
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/dashboard-snapshot.json', 'assets/reports/weekly-latest.json']).catch(() => {});
      }
      sendJson(res, 200, { ok: true, weeklyReport: report });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/self-heal') {
      const body = await readBodyJson(req);
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const result = await runSelfHeal({
        rootDir: DATA_ROOT,
        autoApplySeo: Boolean(body?.autoApplySeo),
        retryThumbnails: body?.retryThumbnails !== false,
        forceReport: true,
      });
      await appendActivity(DATA_ROOT, {
        type: 'self_heal',
        status: 'ok',
        title: 'Manual Self-Heal Audit Run',
        summary: (result.entry?.actions || []).slice(0, 4).join(' | ') || 'Self-heal pass completed',
      }).catch(() => {});
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT).catch(() => {});
      }
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/thumbnails/retry') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const outcome = await uploadRemainingThumbnails(DATA_ROOT);
      if (outcome.uploadedNow > 0) {
        await collectChannelSnapshot(DATA_ROOT);
        await appendActivity(DATA_ROOT, {
          type: 'thumbnail_upload',
          status: 'ok',
          title: `Uploaded ${outcome.uploadedNow} queued custom thumbnail(s)`,
          summary: `${outcome.remainingCount || 0} remaining in queue`,
        }).catch(() => {});
      }
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'thumbnail-upload-report.json',
          'assets/dashboard-snapshot.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      sendJson(res, 200, { ok: true, ...outcome });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/video/apply-title') {
      const body = await readBodyJson(req);
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const updated = await applyLiveVideoTitle({ videoId: body.videoId, newTitle: body.newTitle });
      await recordTitleAction(DATA_ROOT, {
        videoId: updated.videoId,
        appliedTitle: updated.title,
        status: 'applied',
        cooldownDays: 14,
      });
      await appendActivity(DATA_ROOT, {
        type: 'seo_upgrade',
        status: 'ok',
        title: `Live Title Updated on YouTube`,
        summary: updated.title,
        videoId: updated.videoId,
      }).catch(() => {});
      await collectChannelSnapshot(DATA_ROOT);
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/applied-actions.json',
          'assets/reports/weekly-latest.json',
          'assets/dashboard-snapshot.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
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
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      await recordTitleAction(DATA_ROOT, {
        videoId: String(body.videoId),
        appliedTitle: String(body.currentTitle || ''),
        status: 'dismissed',
        cooldownDays: 14,
      });
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/applied-actions.json', 'assets/reports/weekly-latest.json']).catch(() => {});
      }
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
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      await recordResolvedImprovement(DATA_ROOT, String(body.id));
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/applied-actions.json', 'assets/reports/weekly-latest.json']).catch(() => {});
      }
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

      const voiceMode = ['guided', 'episode', 'intro', 'none'].includes(body?.voiceMode) ? body.voiceMode : 'none';
      const voiceName = typeof body?.voiceName === 'string' && body.voiceName ? body.voiceName : 'Sulafat';
      const privacy = ['private', 'unlisted', 'public', 'scheduled'].includes(body?.privacy)
        ? body.privacy
        : 'unlisted';

      if (isCloudEnv()) {
        const task = await dispatchGitHubWorkflow(
          'video-autopilot-worker.yml',
          {
            mode: 'custom',
            topic,
            format,
            duration: String(duration),
            visual_mode: visualMode,
            clips: String(clips),
            voice_mode: voiceMode,
            voice_name: voiceName,
            upload: body?.upload ? 'true' : 'false',
            privacy,
          },
          `Cloud Video: ${topic} (${format}, ${duration}s)`
        );
        sendJson(res, 202, { ok: true, task });
        return;
      }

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
        if (privacy === 'scheduled') {
          cliArgs.push('--upload', '--privacy', 'private', '--publish-at', getNextPeakPublishUtc(format), '--post-comment');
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
        cliArgs.push('--privacy', 'private', '--publish-at', getNextPeakPublishUtc('short'));
      } else {
        cliArgs.push('--privacy', mode);
      }
      const task = spawnTrackedTask(`Publish (${mode}): ${slug}`, 'pipeline.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ch2/draft-script') {
      const body = await readBodyJson(req);
      const topic = sanitizeText(String(body?.topic || '')).trim();
      if (!topic) {
        sendJson(res, 400, { ok: false, error: 'Topic is required' });
        return;
      }
      const duration = Math.max(25, Math.min(58, Number(body?.duration || 38)));
      const resScript = await generateGuidedScript({
        topic,
        audioMood: 'study-focus',
        durationSeconds: duration,
        contentFormat: 'psychology',
      });
      sendJson(res, 200, { ok: true, lines: resScript.lines || [] });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ch2/build') {
      const body = await readBodyJson(req);
      const topic = sanitizeText(String(body?.topic || '')).trim();
      if (!topic) {
        sendJson(res, 400, { ok: false, error: 'Topic is required' });
        return;
      }
      const format = body?.format === 'long' ? 'long' : 'short';
      const duration = Math.max(24, Math.min(900, Number(body?.duration || (format === 'long' ? 240 : 38))));
      const clips = Math.max(3, Math.min(10, Number(body?.clips || (format === 'long' ? 8 : 8))));
      const voiceName = ['Enceladus', 'Aoede', 'Sulafat', 'Charon'].includes(body?.voiceName) ? body.voiceName : 'Enceladus';
      const privacy = ['private', 'unlisted', 'public', 'scheduled'].includes(body?.privacy) ? body.privacy : 'unlisted';
      const customLines = Array.isArray(body?.customLines)
        ? body.customLines.map((l) => sanitizeText(String(l || '')).trim()).filter(Boolean)
        : [];

      const jobSlug = `ch2-${new Date().toISOString().slice(0, 10)}-${Date.now().toString().slice(-4)}-${format}`;
      const jobDir = path.join(ROOT_DIR, 'jobs', jobSlug);
      let scriptFileArg = null;
      if (customLines.length >= 2) {
        await fs.mkdir(jobDir, { recursive: true });
        scriptFileArg = path.join(jobDir, 'custom-script.json');
        await fs.writeFile(scriptFileArg, JSON.stringify(customLines, null, 2) + '\n', 'utf8');
      }

      if (isCloudEnv()) {
        const task = await dispatchGitHubWorkflow(
          'video-autopilot-worker.yml',
          {
            mode: 'custom',
            topic,
            format,
            duration: String(duration),
            visual_mode: 'multi',
            clips: String(clips),
            voice_mode: 'guided',
            voice_name: voiceName,
            channel: 'ch2',
            edit_style: 'human-cinematic',
            content_format: 'psychology',
            upload: body?.upload ? 'true' : 'false',
            privacy,
          },
          `Channel #2 (${voiceName}): ${topic}`
        );
        sendJson(res, 202, { ok: true, task });
        return;
      }

      const cliArgs = [
        '--channel',
        'ch2',
        '--edit-style',
        'human-cinematic',
        '--content-format',
        'psychology',
        '--mood',
        'study-focus',
        '--topic',
        topic,
        '--format',
        format,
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
        '--job',
        jobSlug,
      ];
      if (scriptFileArg) cliArgs.push('--custom-script-file', scriptFileArg);
      if (body?.upload) {
        if (privacy === 'scheduled') {
          cliArgs.push('--upload', '--privacy', 'private', '--publish-at', getNextPeakPublishUtc(format), '--post-comment');
        } else {
          cliArgs.push('--upload', '--privacy', privacy, '--post-comment');
        }
      }
      const task = spawnTrackedTask(`Channel #2 (${voiceName}): ${topic}`, 'pipeline.mjs', cliArgs);
      sendJson(res, 202, { ok: true, task });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ch2/autonomous/config') {
      const body = await readBodyJson(req);
      const prev = await loadCh2Config();
      const nextCfg = {
        ...prev,
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : prev.enabled,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        shortDuration: body?.shortDuration !== undefined ? Math.max(24, Math.min(58, Number(body.shortDuration))) : prev.shortDuration,
        longDuration: body?.longDuration !== undefined ? Math.max(120, Math.min(900, Number(body.longDuration))) : prev.longDuration,
      };
      await saveCh2Config(nextCfg);
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, ch2Config: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ch2/autonomous/run-now') {
      const body = await readBodyJson(req).catch(() => ({}));
      const prev = await loadCh2Config();
      const nextCfg = {
        ...prev,
        enabled: true,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        shortDuration: body?.shortDuration !== undefined ? Math.max(24, Math.min(58, Number(body.shortDuration))) : prev.shortDuration,
        longDuration: body?.longDuration !== undefined ? Math.max(120, Math.min(900, Number(body.longDuration))) : prev.longDuration,
      };
      const only = ['both', 'short', 'long'].includes(body?.only) ? body.only : 'both';
      await saveCh2Config(nextCfg);
      const task = isCloudEnv()
        ? await dispatchGitHubWorkflow(
            'ch2-autonomous-master.yml',
            {
              only,
              privacy: nextCfg.privacy,
              duration_short: String(nextCfg.shortDuration),
              duration_long: String(nextCfg.longDuration),
            },
            `Quiet Signal (Ch2) Auto Cycle (${only}, ${nextCfg.privacy})`
          )
        : spawnTrackedTask(`Quiet Signal (Ch2) Auto Cycle (${only}, ${nextCfg.privacy})`, 'ch2-autonomous.mjs', [
            '--run-cycle',
            '--only',
            only,
            '--privacy',
            nextCfg.privacy,
            '--duration-short',
            String(nextCfg.shortDuration),
            '--duration-long',
            String(nextCfg.longDuration),
          ]);
      await appendActivity(DATA_ROOT, {
        type: 'ch2_system_start',
        status: 'ok',
        title: '[Quiet Signal] Started 24/7 Autonomous Cycle',
        summary: `Mode=${only} | Short=${nextCfg.shortDuration}s | Long=${nextCfg.longDuration}s | Privacy=${nextCfg.privacy}`,
        runUrl: task.runUrl || null,
      }).catch(() => {});
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, ch2Config: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && /^\/api\/ch2\/publish\/[a-zA-Z0-9_-]+$/.test(pathname)) {
      const slug = pathname.split('/')[4];
      const renderExists = fsSync.existsSync(path.join(ROOT_DIR, 'jobs', slug, '05-render.json'));
      if (!renderExists) {
        sendJson(res, 404, { ok: false, error: `Rendered job "${slug}" not found` });
        return;
      }
      const body = await readBodyJson(req);
      const mode = ['public', 'unlisted', 'private', 'scheduled'].includes(body?.privacy) ? body.privacy : 'public';
      const cliArgs = ['--channel', 'ch2', '--job', slug, '--from-stage', '6', '--to-stage', '6', '--upload', '--post-comment'];
      if (mode === 'scheduled') {
        cliArgs.push('--privacy', 'private', '--publish-at', getNextPeakPublishUtc('short'));
      } else {
        cliArgs.push('--privacy', mode);
      }
      const task = spawnTrackedTask(`Publish Ch2 (${mode}): ${slug}`, 'pipeline.mjs', cliArgs);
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

      const task = isCloudEnv()
        ? await dispatchGitHubWorkflow(
            'video-autopilot-worker.yml',
            {
              mode: 'autopilot-today',
              only: nextCfg.only,
              upload: 'true',
              privacy: nextCfg.privacy,
            },
            `Cloud Master Daily Autopilot (${nextCfg.only}, ${nextCfg.privacy})`
          )
        : spawnTrackedTask(`Master Daily Autopilot (${nextCfg.only}, ${nextCfg.privacy})`, 'daily-autopilot.mjs', [
            '--run-today',
            '--only',
            nextCfg.only,
            '--upload',
            '--privacy',
            nextCfg.privacy,
          ]);
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, autopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autopilot/run') {
      const body = await readBodyJson(req);
      const only = ['both', 'long', 'short'].includes(body?.only) ? body.only : 'short';
      const privacy = ['scheduled', 'private', 'unlisted', 'public'].includes(body?.privacy)
        ? body.privacy
        : 'unlisted';

      if (isCloudEnv()) {
        const task = await dispatchGitHubWorkflow(
          'video-autopilot-worker.yml',
          {
            mode: 'autopilot-today',
            only,
            upload: body?.upload ? 'true' : 'false',
            privacy,
          },
          `Cloud Daily Autopilot (${only})`
        );
        sendJson(res, 202, { ok: true, task });
        return;
      }

      const cliArgs = ['--run-today', '--only', only];
      if (body?.durationOverride) {
        cliArgs.push('--duration-override', String(Number(body.durationOverride)));
      }
      if (body?.upload) {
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
      const duration = Math.max(18, Math.min(58, Number(body?.duration || 42)));
      const clips = Math.max(1, Math.min(6, Number(body?.clips || 5)));
      const voiceName = typeof body?.voiceName === 'string' && body.voiceName ? body.voiceName : 'auto';
      const mood = typeof body?.mood === 'string' && body.mood ? sanitizeText(body.mood).trim() : null;
      const contentFormat = typeof body?.contentFormat === 'string' && body.contentFormat ? sanitizeText(body.contentFormat).trim() : null;
      const captionTheme = typeof body?.captionTheme === 'string' && body.captionTheme ? sanitizeText(body.captionTheme).trim() : null;
      const privacy = ['private', 'unlisted', 'public', 'scheduled'].includes(body?.privacy)
        ? body.privacy
        : 'public';

      if (isCloudEnv()) {
        const task = await dispatchGitHubWorkflow(
          'voice-shorts-worker.yml',
          {
            mode: 'custom',
            topic,
            voice_name: voiceName,
            duration: String(duration),
            clips: String(clips),
            upload: body?.upload ? 'true' : 'false',
            privacy,
          },
          `Cloud Voice Short (${voiceName}): ${topic}`
        );
        sendJson(res, 202, { ok: true, task });
        return;
      }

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
      if (mood) cliArgs.push('--mood', mood);
      if (contentFormat) cliArgs.push('--content-format', contentFormat);
      if (captionTheme) cliArgs.push('--caption-theme', captionTheme);
      if (body?.upload) {
        if (privacy === 'scheduled') {
          cliArgs.push('--upload', '--privacy', 'private', '--publish-at', getNextPeakPublishUtc(format), '--post-comment');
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
        duration: body?.duration !== undefined ? Math.max(18, Math.min(58, Number(body.duration))) : prev.duration,
        clips: body?.clips !== undefined ? Math.max(1, Math.min(6, Number(body.clips))) : prev.clips,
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
        duration: body?.duration !== undefined ? Math.max(18, Math.min(58, Number(body.duration))) : prev.duration,
        clips: body?.clips !== undefined ? Math.max(1, Math.min(6, Number(body.clips))) : prev.clips,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        lastTriggeredDate: getLocalDateKey(),
        windowsTaskSynced: false,
      };
      nextCfg.windowsTaskSynced = await syncVoiceShortsWindowsTask(nextCfg);
      await saveVoiceAutopilotConfig(nextCfg);

      const task = isCloudEnv()
        ? await dispatchGitHubWorkflow(
            'voice-shorts-worker.yml',
            {
              mode: 'autopilot-today',
              track: nextCfg.track,
              voice_name: nextCfg.voiceName,
              duration: String(nextCfg.duration),
              clips: String(nextCfg.clips),
              upload: 'true',
              privacy: nextCfg.privacy,
            },
            `Cloud Daily Voice Short Autopilot (${nextCfg.voiceName}, ${nextCfg.privacy})`
          )
        : spawnTrackedTask(`Daily Voice Short Autopilot (${nextCfg.voiceName}, ${nextCfg.privacy})`, 'voice-shorts-autopilot.mjs', [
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
          ]);
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, voiceAutopilotConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autonomous/config') {
      const body = await readBodyJson(req);
      const prev = await loadAutonomousMasterConfig();
      const nextCfg = {
        ...prev,
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : prev.enabled,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        shortDuration: body?.shortDuration !== undefined ? Math.max(18, Math.min(58, Number(body.shortDuration))) : prev.shortDuration,
        longDuration: body?.longDuration !== undefined ? Math.max(300, Math.min(14400, Number(body.longDuration))) : prev.longDuration,
        autoHealTitles: body?.autoHealTitles !== undefined ? Boolean(body.autoHealTitles) : prev.autoHealTitles,
      };
      if (nextCfg.enabled) {
        await disableLegacySchedules();
      }
      nextCfg.windowsTaskSynced = await syncAutonomousMasterWindowsTask(nextCfg);
      await saveAutonomousMasterConfig(nextCfg);
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, autonomousMasterConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autonomous/start-once') {
      const runningTasks = isCloudEnv()
        ? await fetchGitHubWorkflowRuns()
        : [...activeTasks.values()].map(serializeTask);
      const activeMaster = runningTasks.find(
        (t) => t.status === 'running' && /master/i.test(`${t.label || ''} ${t.script || ''}`)
      );
      if (activeMaster) {
        sendJson(res, 409, {
          ok: false,
          error: 'A 24/7 Autonomous Master cycle is already running right now. Wait for it to finish or click Stop System Now first.',
        });
        return;
      }
      const body = await readBodyJson(req);
      const prev = await loadAutonomousMasterConfig();
      const nextCfg = {
        enabled: true,
        dailyTimeLocal: /^\d{2}:\d{2}$/.test(body?.dailyTimeLocal || '') ? body.dailyTimeLocal : prev.dailyTimeLocal,
        privacy: ['public', 'scheduled', 'unlisted', 'private'].includes(body?.privacy) ? body.privacy : prev.privacy,
        shortDuration: body?.shortDuration !== undefined ? Math.max(18, Math.min(58, Number(body.shortDuration))) : prev.shortDuration,
        longDuration: body?.longDuration !== undefined ? Math.max(300, Math.min(14400, Number(body.longDuration))) : prev.longDuration,
        autoHealTitles: body?.autoHealTitles !== undefined ? Boolean(body.autoHealTitles) : prev.autoHealTitles,
        lastTriggeredDate: getLocalDateKey(),
        windowsTaskSynced: false,
      };
      await disableLegacySchedules();
      nextCfg.windowsTaskSynced = await syncAutonomousMasterWindowsTask(nextCfg);
      await saveAutonomousMasterConfig(nextCfg);

      const task = isCloudEnv()
        ? await dispatchGitHubWorkflow(
            'autonomous-master.yml',
            {
              only: 'both',
              privacy: nextCfg.privacy,
              duration_short: String(nextCfg.shortDuration),
              duration_long: String(nextCfg.longDuration),
            },
            `24/7 Master Cycle (1 Short + 1 Long Video, ${nextCfg.privacy})`
          )
        : spawnTrackedTask(`24/7 Master Cycle (1 Short + 1 Long Video, ${nextCfg.privacy})`, 'autonomous-master.mjs', [
            '--run-cycle',
            '--only',
            'both',
            '--privacy',
            nextCfg.privacy,
            '--duration-short',
            String(nextCfg.shortDuration),
            '--duration-long',
            String(nextCfg.longDuration),
          ]);
      await saveSystemStatus(DATA_ROOT, {
        state: 'running',
        source: isCloudEnv() ? 'github-actions' : 'local',
        cycleMode: 'both',
        currentStep: isCloudEnv() ? 'Dispatched to GitHub Actions Runner' : 'Starting Local Autonomous Cycle',
        stepDetail: `1 Short (${nextCfg.shortDuration}s) + 1 Long (${Math.round(nextCfg.longDuration / 60)}m), ${nextCfg.privacy}`,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        failedStep: null,
        stopReason: null,
        errorStack: null,
        runId: null,
        runUrl: task.runUrl || null,
      });
      await appendActivity(DATA_ROOT, {
        type: 'system_start',
        status: 'ok',
        title: 'Started 24/7 Full Autonomous System',
        summary: `Mode=both | Short=${nextCfg.shortDuration}s | Long=${Math.round(nextCfg.longDuration / 60)}m | Privacy=${nextCfg.privacy}`,
        runUrl: task.runUrl || null,
      }).catch(() => {});
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/autonomous-status.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 202, { ok: true, task, autonomousMasterConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autonomous/stop') {
      const body = await readBodyJson(req).catch(() => ({}));
      const reason = sanitizeText(String(body?.reason || 'Stopped manually by user from dashboard')).trim();
      let cancelledCount = 0;

      if (isCloudEnv()) {
        await pullCloudStateToDir(DATA_ROOT).catch(() => {});
        const runs = await fetchGitHubWorkflowRuns();
        for (const r of runs) {
          if (r.status === 'running' && r.id.startsWith('gh-')) {
            const ok = await cancelGitHubWorkflowRun(r.id.slice(3)).catch(() => false);
            if (ok) cancelledCount += 1;
          }
        }
      } else {
        for (const [tid, task] of activeTasks.entries()) {
          if (task.status === 'running') {
            const child = activeChildren.get(tid);
            if (child) {
              child.kill('SIGTERM');
              activeChildren.delete(tid);
            }
            task.status = 'cancelled';
            task.finishedAtUtc = new Date().toISOString();
            task.progress.step = 'Stopped by user';
            task.progress.etaSec = 0;
            task.logs.push('[Stopped by user]');
            cancelledCount += 1;
          }
        }
      }

      const prev = await loadAutonomousMasterConfig();
      const nextCfg = { ...prev, enabled: false };
      await disableLegacySchedules();
      nextCfg.windowsTaskSynced = await syncAutonomousMasterWindowsTask(nextCfg);
      await saveAutonomousMasterConfig(nextCfg);

      const nowIso = new Date().toISOString();
      await saveSystemStatus(DATA_ROOT, {
        state: 'stopped',
        currentStep: 'Stopped by user',
        stepDetail: reason,
        finishedAt: nowIso,
        failedStep: null,
        stopReason: reason,
        errorStack: null,
      });
      await appendActivity(DATA_ROOT, {
        type: 'system_stop',
        status: 'stopped',
        title: 'Stopped 24/7 Autonomous System',
        summary: `${reason}${cancelledCount ? ` (cancelled ${cancelledCount} active job${cancelledCount > 1 ? 's' : ''})` : ''}`,
      }).catch(() => {});
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/autonomous-master.json',
          'assets/autonomous-status.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, cancelledCount, autonomousMasterConfig: nextCfg, overview });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/activity') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const dateFilter = (reqUrl.searchParams.get('date') || '').trim();
      const typeFilter = (reqUrl.searchParams.get('type') || '').trim();
      let entries = await buildMergedDailyActivity();
      if (dateFilter) entries = entries.filter((e) => e.date === dateFilter);
      if (typeFilter && typeFilter !== 'all') entries = entries.filter((e) => e.type === typeFilter);
      const [systemStatus, autonomousMasterConfig, ytHealth, cloudTasks] = await Promise.all([
        loadCloudSystemStatus(),
        loadAutonomousMasterConfig(),
        probeYouTubeAuthHealth(),
        isCloudEnv() ? fetchGitHubWorkflowRuns() : Promise.resolve([]),
      ]);
      const tasksList = isCloudEnv() ? cloudTasks : [...activeTasks.values()].reverse().map(serializeTask);
      const liveSystemHealth = computeLiveSystemHealth({
        autonomousMasterConfig,
        systemStatus,
        tasks: tasksList,
        ytHealth,
        latestFailureDetail: null,
      });
      sendJson(res, 200, { ok: true, entries, systemStatus, liveSystemHealth });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/community/generate') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const [snapshot, renderedJobs, dailyActivity, autonomousLearning] = await Promise.all([
        readOptionalJson('assets/dashboard-snapshot.json', null),
        listRenderedJobs(),
        buildMergedDailyActivity(),
        readOptionalJson('assets/autonomous-learning.json', null),
      ]);
      const dailyPostedVideos = buildDailyPostedVideos({ snapshot, renderedJobs, dailyActivity, autonomousLearning });
      const communityHub = await generateFreshCommunityPackWithGemini({
        rootDir: DATA_ROOT,
        snapshot,
        dailyPostedVideos,
      });
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/community-state.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, communityHub, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/community/mark') {
      const body = await readBodyJson(req).catch(() => ({}));
      const postId = String(body.id || '').trim();
      if (!postId) {
        sendJson(res, 400, { ok: false, error: 'Missing post id' });
        return;
      }
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const state = await loadCommunityState(DATA_ROOT);
      state.scheduledIds = state.scheduledIds && typeof state.scheduledIds === 'object' ? state.scheduledIds : {};
      if (body.scheduled) {
        state.scheduledIds[postId] = { scheduled: true, atUtc: new Date().toISOString() };
      } else {
        delete state.scheduledIds[postId];
      }
      await saveCommunityState(DATA_ROOT, state);
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/community-state.json']).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/comments/reply-now') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const result = await runAutoCommentReplies({
        rootDir: DATA_ROOT,
        maxReplies: 10,
      });
      if (isCloudEnv() && !result.needsReauthScope && result.repliedCount > 0) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/comment-replies.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, result.needsReauthScope ? 403 : result.ok ? 200 : 500, {
        ...result,
        overview,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/facebook/config') {
      const body = await readBodyJson(req).catch(() => ({}));
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const patch = {};
      if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
      if (body.voiceName) patch.voiceName = String(body.voiceName);
      if (body.duration != null) patch.duration = Math.max(20, Math.min(58, Number(body.duration) || 48));
      if (body.clips != null) patch.clips = Math.max(1, Math.min(6, Number(body.clips) || 5));
      if (typeof body.autoReplyComments === 'boolean') patch.autoReplyComments = body.autoReplyComments;
      const facebookConfig = await saveFbConfig(DATA_ROOT, patch);
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, ['assets/fb-config.json']).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, facebookConfig, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/facebook/optimize-page') {
      if (!hasFacebookCredentials()) {
        sendJson(res, 400, {
          ok: false,
          needsCredentials: true,
          error: 'Add FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN first to optimize your Facebook Page via API.',
        });
        return;
      }
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const result = await optimizeFacebookPageSeo({ rootDir: DATA_ROOT });
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/fb-state.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ...result, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/facebook/run-now') {
      const body = await readBodyJson(req).catch(() => ({}));
      const topic = sanitizeText(String(body.topic || '')).trim();
      const duration = Math.max(20, Math.min(58, Number(body.duration) || 48));
      const voice = String(body.voice || 'auto');
      if (isCloudEnv()) {
        if (!hasFacebookCredentials()) {
          sendJson(res, 400, {
            ok: false,
            needsCredentials: true,
            error: 'Add FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN secrets first to auto-publish Facebook Reels.',
          });
          return;
        }
        const task = await dispatchGitHubWorkflow(
          'facebook-reels-daily.yml',
          { action: 'publish-reel', topic, duration: String(duration), voice },
          `FB Reel (US/UK): ${topic || 'Daily English Healing Reel'}`
        );
        sendJson(res, 200, { ok: true, task: serializeTask(task) });
        return;
      }
      const args = ['--run-now', '--duration', String(duration), '--voice', voice];
      if (topic) args.push('--topic', topic);
      const task = startScriptTask('fb-reels-autopilot.mjs', args, `FB Reel (US/UK): ${topic || 'Daily English Healing Reel'}`);
      sendJson(res, 200, { ok: true, task: serializeTask(task) });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/facebook/reply-comments') {
      if (!hasFacebookCredentials()) {
        sendJson(res, 400, {
          ok: false,
          needsCredentials: true,
          error: 'Add FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN first to auto-reply to Facebook Reel comments.',
        });
        return;
      }
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const result = await runFacebookCommentReplies({ rootDir: DATA_ROOT, maxReplies: 10 });
      if (isCloudEnv() && result.repliedCount > 0) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/fb-state.json',
          'assets/autonomous-activity.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, result.ok ? 200 : 500, { ...result, overview });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/facebook/refresh') {
      if (!hasFacebookCredentials()) {
        sendJson(res, 200, { ok: true, connected: false, overview: await buildOverviewPayload() });
        return;
      }
      const snap = await fetchFacebookPageSnapshot();
      const state = await loadFbState(DATA_ROOT);
      state.pageSnapshot = snap;
      await saveFbState(DATA_ROOT, state);
      if (isCloudEnv()) await pushCloudFilesFromDir(DATA_ROOT, ['assets/fb-state.json']).catch(() => {});
      sendJson(res, 200, { ok: true, connected: snap.connected, overview: await buildOverviewPayload() });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/autonomous/learn-now') {
      if (isCloudEnv()) await pullCloudStateToDir(DATA_ROOT).catch(() => {});
      const snapshot =
        (await readOptionalJson('assets/dashboard-snapshot.json', null)) || (await collectChannelSnapshot(DATA_ROOT));
      const { learning, plannedPair, actionsTaken } = await runAutonomousLearningCycle({
        rootDir: DATA_ROOT,
        snapshot,
        autoHealUnderperformers: true,
        maxDailyAutoFixes: 2,
      });
      if (isCloudEnv()) {
        await pushCloudFilesFromDir(DATA_ROOT, [
          'assets/autonomous-learning.json',
          'assets/applied-actions.json',
          'assets/reports/weekly-latest.json',
          'assets/autonomous-activity.json',
          'assets/autonomous-status.json',
        ]).catch(() => {});
      }
      const overview = await buildOverviewPayload();
      sendJson(res, 200, { ok: true, learning, plannedPair, actionsTaken, overview });
      return;
    }

    if (req.method === 'POST' && /^\/api\/tasks\/[^/]+\/cancel$/.test(pathname)) {
      const taskId = pathname.split('/')[3];
      if (isCloudEnv() && taskId.startsWith('gh-') && /^\d+$/.test(taskId.slice(3))) {
        await cancelGitHubWorkflowRun(taskId.slice(3));
        sendJson(res, 200, { ok: true });
        return;
      }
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
      const tasks = isCloudEnv()
        ? await fetchGitHubWorkflowRuns()
        : [...activeTasks.values()].reverse().map(serializeTask);
      sendJson(res, 200, { tasks });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message });
  }
}

const isMainModule =
  !isCloudEnv() &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const server = http.createServer((req, res) => {
    handleRequest(req, res);
  });

  server.listen(PORT, HOST, () => {
    console.log(`Quiet Heart Healing YouTube Control Panel live at http://localhost:${PORT}`);
  });

  // Built-in background daily scheduler loop (fires once per day at configured local time while local server is up)
  setInterval(async () => {
    try {
      const today = getLocalDateKey();
      const now = new Date();
      const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      const amCfg = await loadAutonomousMasterConfig();
      if (amCfg.enabled) {
        if (amCfg.lastTriggeredDate !== today && nowHHMM >= amCfg.dailyTimeLocal) {
          const anyMasterRunning = [...activeTasks.values()].some(
            (t) => t.status === 'running' && t.script === 'autonomous-master.mjs'
          );
          if (!anyMasterRunning) {
            amCfg.lastTriggeredDate = today;
            await saveAutonomousMasterConfig(amCfg);
            spawnTrackedTask(
              `Scheduled 24/7 Master Cycle (1 Short + 1 Long Video, ${amCfg.privacy})`,
              'autonomous-master.mjs',
              [
                '--run-cycle',
                '--only',
                'both',
                '--privacy',
                amCfg.privacy,
                '--duration-short',
                String(amCfg.shortDuration),
                '--duration-long',
                String(amCfg.longDuration),
              ]
            );
          }
        }
        return;
      }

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
}
