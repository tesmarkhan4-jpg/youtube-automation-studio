import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const EMPTY_ACTIONS = () => ({
  version: 1,
  titleFixes: [],
  resolvedImprovements: [],
});

/**
 * Load persistent applied actions & 14-day SEO cooldown ledger from assets/applied-actions.json.
 */
export async function loadAppliedActions(rootDir) {
  const filePath = path.join(rootDir, 'assets', 'applied-actions.json');
  if (!fsSync.existsSync(filePath)) return EMPTY_ACTIONS();
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
    return {
      version: Number(parsed?.version || 1),
      titleFixes: Array.isArray(parsed?.titleFixes) ? parsed.titleFixes : [],
      resolvedImprovements: Array.isArray(parsed?.resolvedImprovements) ? parsed.resolvedImprovements : [],
    };
  } catch {
    return EMPTY_ACTIONS();
  }
}

/**
 * Atomically persist applied actions ledger.
 */
export async function saveAppliedActions(rootDir, data) {
  const filePath = path.join(rootDir, 'assets', 'applied-actions.json');
  const tmpPath = `${filePath}.tmp`;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, filePath);
  return data;
}

/**
 * Return true if `videoId` was updated or dismissed within its active cooldown window.
 */
export function isVideoInTitleCooldown(actions, videoId, nowMs = Date.now()) {
  const rows = Array.isArray(actions?.titleFixes) ? actions.titleFixes : [];
  return rows.some((r) => {
    if (r.videoId !== videoId) return false;
    const untilMs = Date.parse(r.cooldownUntilUtc || '');
    return Number.isFinite(untilMs) && untilMs > nowMs;
  });
}

async function pruneWeeklyReportFile(rootDir, { removeVideoId = null, addMonitoringEntry = null, resolveImprovementId = null }) {
  const latestPath = path.join(rootDir, 'assets', 'reports', 'weekly-latest.json');
  if (!fsSync.existsSync(latestPath)) return;
  try {
    const report = JSON.parse(await fs.readFile(latestPath, 'utf8'));
    if (removeVideoId && Array.isArray(report.videoFixSuggestions)) {
      report.videoFixSuggestions = report.videoFixSuggestions.filter((f) => f.videoId !== removeVideoId);
    }
    if (addMonitoringEntry) {
      const existing = Array.isArray(report.monitoringCooldowns) ? report.monitoringCooldowns : [];
      const filtered = existing.filter((m) => m.videoId !== addMonitoringEntry.videoId);
      report.monitoringCooldowns = [addMonitoringEntry, ...filtered];
    }
    if (resolveImprovementId && Array.isArray(report.needsImprovement)) {
      report.needsImprovement = report.needsImprovement.filter((it) => it.id !== resolveImprovementId);
    }
    const tmpPath = `${latestPath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    await fs.rename(tmpPath, latestPath);
  } catch {
    // non-fatal if weekly-latest.json does not exist yet
  }
}

/**
 * Record an applied or dismissed title fix with a 14-day cooldown and prune weekly-latest.json immediately.
 */
export async function recordTitleAction(
  rootDir,
  { videoId, appliedTitle = '', status = 'applied', cooldownDays = 14 }
) {
  const actions = await loadAppliedActions(rootDir);
  const now = new Date();
  const cooldownUntil = new Date(now.getTime() + cooldownDays * 86_400_000);

  const entry = {
    videoId,
    appliedTitle,
    status,
    appliedAtUtc: now.toISOString(),
    cooldownUntilUtc: cooldownUntil.toISOString(),
  };

  actions.titleFixes = [entry, ...actions.titleFixes.filter((t) => t.videoId !== videoId)];
  await saveAppliedActions(rootDir, actions);

  await pruneWeeklyReportFile(rootDir, {
    removeVideoId: videoId,
    addMonitoringEntry: status === 'applied' ? entry : null,
  });

  return entry;
}

/**
 * Record a resolved improvement item and remove it from weekly-latest.json immediately.
 */
export async function recordResolvedImprovement(rootDir, improvementId) {
  if (!improvementId) return null;
  const actions = await loadAppliedActions(rootDir);
  const entry = {
    id: String(improvementId),
    resolvedAtUtc: new Date().toISOString(),
  };
  actions.resolvedImprovements = [
    entry,
    ...actions.resolvedImprovements.filter((r) => r.id !== entry.id),
  ];
  await saveAppliedActions(rootDir, actions);
  await pruneWeeklyReportFile(rootDir, { resolveImprovementId: entry.id });
  return entry;
}
