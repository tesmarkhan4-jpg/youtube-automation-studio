import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDataRoot } from './cloud-state.mjs';
import { sanitizeText } from './sanitizer.mjs';

const ACTIVITY_REL = 'assets/autonomous-activity.json';
const STATUS_REL = 'assets/autonomous-status.json';
const MAX_ACTIVITY_ENTRIES = 250;

function redactSensitiveText(input) {
  let out = String(input || '');
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, '$1[REDACTED]');
  out = out.replace(/(gh[puo]_|github_pat_)[A-Za-z0-9_]+/g, '[REDACTED_TOKEN]');
  out = out.replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[REDACTED_KEY]');
  return sanitizeText(out);
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, filePath);
}

export async function loadActivityLog(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, ACTIVITY_REL);
  const raw = await readJsonSafe(filePath, null);
  if (Array.isArray(raw)) {
    return { updatedAt: raw[0]?.timestamp || null, entries: raw };
  }
  if (raw && Array.isArray(raw.entries)) {
    return { updatedAt: raw.updatedAt || raw.entries[0]?.timestamp || null, entries: raw.entries };
  }
  return { updatedAt: null, entries: [] };
}

export async function appendActivity(rootDir, event = {}) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, ACTIVITY_REL);
  const log = await loadActivityLog(rootDir);
  const nowIso = event.timestamp || new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);

  const entry = {
    id: event.id || `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: nowIso,
    date: dateStr,
    type: String(event.type || 'system').trim(),
    status: String(event.status || 'ok').trim(),
    title: redactSensitiveText(event.title || 'System Activity'),
    summary: redactSensitiveText(event.summary || ''),
    videoId: event.videoId || null,
    videoUrl: event.videoUrl || (event.videoId ? `https://youtu.be/${event.videoId}` : null),
    runId: event.runId ? String(event.runId) : null,
    runUrl: event.runUrl || null,
    durationSec: Number.isFinite(Number(event.durationSec)) ? Number(event.durationSec) : null,
    error: event.error ? redactSensitiveText(event.error) : null,
    meta: event.meta && typeof event.meta === 'object' ? event.meta : null,
  };

  const existing = Array.isArray(log.entries) ? log.entries : [];
  const filtered = existing.filter((e) => e.id !== entry.id);
  filtered.unshift(entry);
  const entries = filtered.slice(0, MAX_ACTIVITY_ENTRIES);

  const payload = {
    updatedAt: nowIso,
    entries,
  };
  await writeJsonAtomic(filePath, payload);
  return entry;
}

export function defaultSystemStatus() {
  return {
    state: 'idle',
    source: 'local',
    cycleMode: null,
    currentStep: null,
    stepDetail: null,
    startedAt: null,
    finishedAt: null,
    lastSuccessAt: null,
    lastFailedAt: null,
    failedStep: null,
    stopReason: null,
    errorStack: null,
    runId: null,
    runUrl: null,
    updatedAt: null,
  };
}

export async function loadSystemStatus(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, STATUS_REL);
  const raw = await readJsonSafe(filePath, null);
  return {
    ...defaultSystemStatus(),
    ...(raw && typeof raw === 'object' ? raw : {}),
  };
}

export async function saveSystemStatus(rootDir, patch = {}) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, STATUS_REL);
  const prev = await loadSystemStatus(rootDir);
  const nowIso = new Date().toISOString();

  const next = {
    ...prev,
    ...patch,
    updatedAt: nowIso,
  };

  if (patch.stopReason !== undefined) {
    next.stopReason = patch.stopReason ? redactSensitiveText(patch.stopReason) : null;
  }
  if (patch.errorStack !== undefined) {
    next.errorStack = patch.errorStack ? redactSensitiveText(String(patch.errorStack).slice(0, 1200)) : null;
  }
  if (patch.stepDetail !== undefined) {
    next.stepDetail = patch.stepDetail ? redactSensitiveText(patch.stepDetail) : null;
  }

  await writeJsonAtomic(filePath, next);
  return next;
}
