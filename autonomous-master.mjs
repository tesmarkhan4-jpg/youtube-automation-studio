import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { runSelfHeal } from './lib/self-healer.mjs';
import { collectChannelSnapshot } from './lib/analytics-engine.mjs';
import { loadAutonomousLearning, runAutonomousLearningCycle } from './lib/strategy-learner.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

function runNodeStreaming(cliArgs, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', cliArgs, { cwd, env: process.env, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`pipeline.mjs exited with code ${code}`));
    });
  });
}

function parseArgs(argv) {
  const args = {
    status: false,
    dryRun: false,
    runCycle: false,
    only: 'both',
    privacy: 'public',
    durationShort: null,
    durationLong: null,
    skipUpload: false,
    autoHealTitles: true,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--status') args.status = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--run-cycle') args.runCycle = true;
    else if (a === '--only') args.only = (argv[++i] || 'both').toLowerCase();
    else if (a === '--privacy') args.privacy = (argv[++i] || 'public').toLowerCase();
    else if (a === '--duration-short') args.durationShort = Number(argv[++i]);
    else if (a === '--duration-long') args.durationLong = Number(argv[++i]);
    else if (a === '--skip-upload') args.skipUpload = true;
    else if (a === '--auto-heal-titles') args.autoHealTitles = argv[++i] !== 'false';
  }

  if (!['both', 'short', 'long', 'learn-only'].includes(args.only)) args.only = 'both';
  if (!['public', 'scheduled', 'unlisted', 'private'].includes(args.privacy)) args.privacy = 'public';
  return args;
}

function getNextPeakPublishUtc(offsetHours = 0) {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 19, 0, 0));
  if (target.getTime() <= now.getTime() + 30 * 60 * 1000) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  target.setUTCHours(target.getUTCHours() + offsetHours);
  return target.toISOString();
}

function buildPipelineArgs({ rootDir, dateTag, format, topic, duration, clips, voiceMode, voiceName, args, publishAt }) {
  const jobSlug = `master-${dateTag}-${slugify(topic).slice(0, 26)}-${format}`;
  const cliArgs = [
    path.join(rootDir, 'pipeline.mjs'),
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
    voiceMode,
    '--voice-name',
    voiceName,
    '--job',
    jobSlug,
  ];
  if (!args.skipUpload) {
    cliArgs.push('--upload', '--post-comment');
    if (args.privacy === 'scheduled') {
      cliArgs.push('--privacy', 'private', '--publish-at', publishAt);
    } else {
      cliArgs.push('--privacy', args.privacy);
    }
  }
  return { jobSlug, cliArgs };
}

async function main() {
  const rootDir = import.meta.dirname;
  loadEnv(rootDir);

  const args = parseArgs(process.argv.slice(2));
  if (!args.status && !args.dryRun && !args.runCycle) args.status = true;

  if (args.status || args.dryRun) {
    const learning = await loadAutonomousLearning(rootDir);
    console.log('=== Random stars 24/7 Autonomous Master Engine ===');
    console.log(`Last Learning Run: ${learning.updatedAtUtc || 'never'}`);
    console.log(`Winning Signals: Short=${learning.winningSignals.bestShortDurationSec}s | Voice=${learning.winningSignals.bestVoice} | LongCluster=${learning.winningSignals.bestLongTopicCluster}`);
    console.log(`Diagnostics Count: ${learning.rankingDiagnostics.length} | Active Experiments: ${learning.experiments.length} | Journal Days: ${learning.dailyJournal.length}`);
    if (learning.nextPlannedPair) {
      console.log(`Planned Short: "${learning.nextPlannedPair.short.topic}" (${learning.nextPlannedPair.short.duration}s, ${learning.nextPlannedPair.short.voiceName})`);
      console.log(`Planned Long:  "${learning.nextPlannedPair.long.topic}" (${learning.nextPlannedPair.long.duration}s)`);
    }
  }

  if (!args.runCycle) return;

  console.log('\n=== Starting 24/7 Autonomous Master Growth Cycle ===');
  console.log(`[PROGRESS] ${JSON.stringify({ pct: 5, stage: 'Self-Heal', step: 'Syncing analytics, thumbnails & SEO hygiene', etaSec: null, detail: args.only })}`);
  const healRes = await runSelfHeal({
    rootDir,
    autoApplySeo: true,
    retryThumbnails: true,
    forceReport: false,
  });

  console.log(`[PROGRESS] ${JSON.stringify({ pct: 15, stage: 'Strategy Brain', step: 'Diagnosing ranking blockers & mining YouTube keywords', etaSec: null, detail: 'auto-learning' })}`);
  const { plannedPair, actionsTaken } = await runAutonomousLearningCycle({
    rootDir,
    snapshot: healRes.snapshot,
    autoHealUnderperformers: args.autoHealTitles,
    maxDailyAutoFixes: 2,
    shortDurationOverride: args.durationShort && !Number.isNaN(args.durationShort) ? args.durationShort : null,
    longDurationOverride: args.durationLong && !Number.isNaN(args.durationLong) ? args.durationLong : null,
  });

  const dateTag = new Date().toISOString().slice(0, 10);

  if (args.only === 'learn-only') {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: 'Ranking audit & keyword learning finished', etaSec: 0, detail: `${actionsTaken.length} actions` })}`);
    return;
  }

  if (args.only === 'both' || args.only === 'short') {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 25, stage: 'Daily Short', step: `Building Short: ${plannedPair.short.dayLabel}`, etaSec: null, detail: `${plannedPair.short.duration}s ${plannedPair.short.voiceName}` })}`);
    const shortBuild = buildPipelineArgs({
      rootDir,
      dateTag,
      format: 'short',
      topic: plannedPair.short.topic,
      duration: plannedPair.short.duration,
      clips: plannedPair.short.clips || 3,
      voiceMode: 'guided',
      voiceName: plannedPair.short.voiceName || 'Sulafat',
      args,
      publishAt: getNextPeakPublishUtc(0),
    });
    console.log(`\n>>> [1/2 Short] ${shortBuild.jobSlug}`);
    await runNodeStreaming(shortBuild.cliArgs, rootDir);
  }

  if (args.only === 'both' || args.only === 'long') {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 60, stage: 'Daily Long', step: `Building Long Video: ${plannedPair.long.dayLabel}`, etaSec: null, detail: `${plannedPair.long.duration}s` })}`);
    const longBuild = buildPipelineArgs({
      rootDir,
      dateTag,
      format: 'long',
      topic: plannedPair.long.topic,
      duration: plannedPair.long.duration,
      clips: plannedPair.long.clips || 5,
      voiceMode: 'none',
      voiceName: 'Sulafat',
      args,
      publishAt: getNextPeakPublishUtc(2),
    });
    console.log(`\n>>> [2/2 Long-Form] ${longBuild.jobSlug}`);
    await runNodeStreaming(longBuild.cliArgs, rootDir);
  }

  console.log(`[PROGRESS] ${JSON.stringify({ pct: 96, stage: 'Sync', step: 'Refreshing live YouTube channel snapshot', etaSec: null, detail: '' })}`);
  await collectChannelSnapshot(rootDir).catch((e) => console.warn(`[AutonomousMaster] Final snapshot skipped: ${e.message}`));

  console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: 'Daily autonomous cycle complete', etaSec: 0, detail: `${plannedPair.short.dayLabel} + ${plannedPair.long.dayLabel}` })}`);
  console.log('\n=== 24/7 Autonomous Master Cycle Complete ===');
}

main().catch((err) => {
  console.error(`\nAutonomous Master failed: ${err.message}`);
  process.exit(1);
});
