import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { runSelfHeal } from './lib/self-healer.mjs';
import { appendActivity, saveSystemStatus } from './lib/activity-logger.mjs';
import { collectChannelSnapshot } from './lib/analytics-engine.mjs';
import { runAutoCommentReplies } from './lib/comment-replier.mjs';
import { loadAutonomousLearning, recordPublishedTopic, runAutonomousLearningCycle } from './lib/strategy-learner.mjs';

async function readJsonOptional(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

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

function buildPipelineArgs({
  rootDir,
  dateTag,
  format,
  topic,
  duration,
  clips,
  voiceMode,
  voiceName,
  mood = null,
  contentFormat = null,
  captionTheme = null,
  episodeNumber = null,
  nextTeaser = null,
  args,
  publishAt,
}) {
  const hhmm = new Date().toISOString().slice(11, 16).replace(':', '');
  const jobSlug = `master-${dateTag}-${hhmm}-${slugify(topic).slice(0, 22)}-${format}`;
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
  if (mood) cliArgs.push('--mood', String(mood));
  if (contentFormat) cliArgs.push('--content-format', String(contentFormat));
  if (captionTheme) cliArgs.push('--caption-theme', String(captionTheme));
  if (episodeNumber) cliArgs.push('--episode-number', String(episodeNumber));
  if (nextTeaser) cliArgs.push('--next-teaser', String(nextTeaser));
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
    console.log('=== Quiet Heart Healing 24/7 Autonomous Master Engine ===');
    console.log(`Last Learning Run: ${learning.updatedAtUtc || 'never'}`);
    console.log(`Winning Signals: Short=${learning.winningSignals.bestShortDurationSec}s | Voice=${learning.winningSignals.bestVoice} | LongCluster=${learning.winningSignals.bestLongTopicCluster}`);
    console.log(`Diagnostics Count: ${learning.rankingDiagnostics.length} | Active Experiments: ${learning.experiments.length} | Journal Days: ${learning.dailyJournal.length}`);
    if (learning.nextPlannedPair) {
      console.log(`Planned Short: "${learning.nextPlannedPair.short.topic}" (${learning.nextPlannedPair.short.duration}s, ${learning.nextPlannedPair.short.voiceName})`);
      console.log(`Planned Long:  "${learning.nextPlannedPair.long.topic}" (${learning.nextPlannedPair.long.duration}s)`);
    }
  }

  if (!args.runCycle) return;

  const cycleStartMs = Date.now();
  const startedIso = new Date().toISOString();
  const runId = process.env.GITHUB_RUN_ID ? String(process.env.GITHUB_RUN_ID) : null;
  const runUrl =
    runId && process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${runId}`
      : null;
  const source = runId ? 'github-actions' : 'local';
  let activeStep = 'Self-Heal';

  await saveSystemStatus(rootDir, {
    state: 'running',
    source,
    cycleMode: args.only,
    currentStep: activeStep,
    stepDetail: 'Syncing live analytics, thumbnails & SEO hygiene',
    startedAt: startedIso,
    finishedAt: null,
    failedStep: null,
    stopReason: null,
    errorStack: null,
    runId,
    runUrl,
  });

  try {
    console.log('\n=== Starting 24/7 Autonomous Master Growth Cycle ===');
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 5, stage: 'Self-Heal', step: 'Syncing analytics, thumbnails & SEO hygiene', etaSec: null, detail: args.only })}`);
    const healRes = await runSelfHeal({
      rootDir,
      autoApplySeo: true,
      retryThumbnails: true,
      forceReport: false,
    });

    await appendActivity(rootDir, {
      type: 'self_heal',
      status: 'ok',
      title: 'Channel Self-Heal & Live Analytics Sync',
      summary: (healRes.entry?.actions || []).slice(0, 4).join(' | ') || `Synced ${healRes.snapshot?.videos?.length || 0} videos`,
      runId,
      runUrl,
      meta: {
        videosCount: healRes.snapshot?.videos?.length || 0,
        healthScore: healRes.entry?.healthScore ?? healRes.weeklyReport?.channelHealthScore ?? null,
      },
    }).catch(() => {});

    activeStep = 'Comment Auto-Replies';
    await saveSystemStatus(rootDir, {
      currentStep: activeStep,
      stepDetail: 'Replying warmly to unresponded viewer comments',
    });
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 11, stage: 'Comments', step: 'Replying to unresponded viewer comments', etaSec: null, detail: 'auto-reply' })}`);
    try {
      const commentRes = await runAutoCommentReplies({ rootDir, maxReplies: 10 });
      if (commentRes.needsReauthScope) {
        console.warn(`[Comment Replier] Skipped: ${commentRes.error}`);
      } else {
        console.log(`[Comment Replier] Checked ${commentRes.checkedThreads} threads, replied to ${commentRes.repliedCount}`);
      }
    } catch (e) {
      console.warn(`[Comment Replier] Non-fatal skip: ${e.message}`);
    }

    activeStep = 'Strategy Brain & Ranking Audit';
    await saveSystemStatus(rootDir, {
      currentStep: activeStep,
      stepDetail: 'Measuring live YouTube Search rank, Analytics traffic & Suggest keywords',
    });
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 15, stage: 'Strategy Brain', step: 'Diagnosing ranking blockers & mining YouTube keywords', etaSec: null, detail: 'auto-learning' })}`);
    const { plannedPair, actionsTaken } = await runAutonomousLearningCycle({
      rootDir,
      snapshot: healRes.snapshot,
      autoHealUnderperformers: args.autoHealTitles,
      maxDailyAutoFixes: 2,
      shortDurationOverride: args.durationShort && !Number.isNaN(args.durationShort) ? args.durationShort : null,
      longDurationOverride: args.durationLong && !Number.isNaN(args.durationLong) ? args.durationLong : null,
      recordDailyTopics: args.only !== 'learn-only',
    });

    const dateTag = new Date().toISOString().slice(0, 10);

    if (args.only === 'learn-only') {
      const finishedIso = new Date().toISOString();
      await saveSystemStatus(rootDir, {
        state: 'idle',
        currentStep: 'Ranking audit complete',
        stepDetail: `${actionsTaken.length} strategy action(s) completed cleanly`,
        finishedAt: finishedIso,
        lastSuccessAt: finishedIso,
        failedStep: null,
        stopReason: null,
        errorStack: null,
      });
      await appendActivity(rootDir, {
        type: 'cycle_complete',
        status: 'ok',
        title: 'Ranking Audit & Strategy Brain Cycle Completed',
        summary: actionsTaken.join(' | '),
        durationSec: Math.round((Date.now() - cycleStartMs) / 1000),
        runId,
        runUrl,
      }).catch(() => {});
      console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: 'Ranking audit & keyword learning finished', etaSec: 0, detail: `${actionsTaken.length} actions` })}`);
      return;
    }

    if (args.only === 'both' || args.only === 'short') {
      activeStep = 'Daily Short Build & Upload';
      await saveSystemStatus(rootDir, {
        currentStep: activeStep,
        stepDetail: `${plannedPair.short.dayLabel} (${plannedPair.short.duration}s ${plannedPair.short.voiceName})`,
      });
      console.log(`[PROGRESS] ${JSON.stringify({ pct: 25, stage: 'Daily Short', step: `Building Short: ${plannedPair.short.dayLabel}`, etaSec: null, detail: `${plannedPair.short.duration}s ${plannedPair.short.voiceName}` })}`);
      const shortBuild = buildPipelineArgs({
        rootDir,
        dateTag,
        format: 'short',
        topic: plannedPair.short.topic,
        duration: plannedPair.short.duration,
        clips: plannedPair.short.clips || 6,
        voiceMode: 'guided',
        voiceName: plannedPair.short.voiceName || 'Sulafat',
        mood: plannedPair.short.audioMood || null,
        contentFormat: plannedPair.short.contentFormat || null,
        captionTheme: plannedPair.short.captionTheme || null,
        episodeNumber: plannedPair.short.episodeNumber || null,
        nextTeaser: plannedPair.short.nextTeaser || null,
        args,
        publishAt: getNextPeakPublishUtc(0),
      });
      console.log(`\n>>> [1/2 Short] ${shortBuild.jobSlug}`);
      await runNodeStreaming(shortBuild.cliArgs, rootDir);
      const shortUp = await readJsonOptional(path.join(rootDir, 'jobs', shortBuild.jobSlug, '06-upload.json'));
      const shortSeo = await readJsonOptional(path.join(rootDir, 'jobs', shortBuild.jobSlug, '02-seo-plan.json'));
      await recordPublishedTopic(rootDir, {
        format: 'short',
        contentFormat: plannedPair.short.contentFormat || null,
        audioMood: plannedPair.short.audioMood || null,
        captionTheme: plannedPair.short.captionTheme || null,
        voiceName: plannedPair.short.voiceName || null,
        episodeNumber: plannedPair.short.episodeNumber || null,
        topic: plannedPair.short.topic,
        dayLabel: plannedPair.short.dayLabel,
        videoId: shortUp?.videoId || null,
        jobSlug: shortBuild.jobSlug,
      }).catch(() => {});
      await appendActivity(rootDir, {
        type: shortUp?.videoId ? 'upload_short' : 'render_short',
        status: 'ok',
        title: shortUp?.videoId
          ? `Published Short: ${shortSeo?.title || plannedPair.short.dayLabel}`
          : `Rendered Short: ${plannedPair.short.dayLabel}`,
        summary: `Format=${plannedPair.short.contentFormat || 'guided'}, Mood=${plannedPair.short.audioMood || 'auto'}, Theme=${plannedPair.short.captionTheme || 'auto'}, Voice=${plannedPair.short.voiceName}, Duration=${plannedPair.short.duration}s`,
        videoId: shortUp?.videoId || null,
        videoUrl: shortUp?.url || null,
        runId,
        runUrl,
      }).catch(() => {});
    }

    if (args.only === 'both' || args.only === 'long') {
      activeStep = 'Daily Long-Form Build & Upload';
      await saveSystemStatus(rootDir, {
        currentStep: activeStep,
        stepDetail: `${plannedPair.long.dayLabel} (${plannedPair.long.duration}s, ${plannedPair.long.contentFormat || 'sleep-mix'})`,
      });
      console.log(`[PROGRESS] ${JSON.stringify({ pct: 60, stage: 'Daily Long', step: `Building Long Video: ${plannedPair.long.dayLabel}`, etaSec: null, detail: `${plannedPair.long.duration}s` })}`);
      const longBuild = buildPipelineArgs({
        rootDir,
        dateTag,
        format: 'long',
        topic: plannedPair.long.topic,
        duration: plannedPair.long.duration,
        clips: plannedPair.long.clips || 6,
        voiceMode: plannedPair.long.voiceMode || 'intro',
        voiceName: plannedPair.long.voiceName || plannedPair.short?.voiceName || 'Sulafat',
        mood: plannedPair.long.audioMood || null,
        contentFormat: plannedPair.long.contentFormat || null,
        captionTheme: plannedPair.long.captionTheme || null,
        episodeNumber: plannedPair.long.episodeNumber || null,
        nextTeaser: plannedPair.long.nextTeaser || null,
        args,
        publishAt: getNextPeakPublishUtc(2),
      });
      console.log(`\n>>> [2/2 Long-Form] ${longBuild.jobSlug}`);
      await runNodeStreaming(longBuild.cliArgs, rootDir);
      const longUp = await readJsonOptional(path.join(rootDir, 'jobs', longBuild.jobSlug, '06-upload.json'));
      const longSeo = await readJsonOptional(path.join(rootDir, 'jobs', longBuild.jobSlug, '02-seo-plan.json'));
      await recordPublishedTopic(rootDir, {
        format: 'long',
        contentFormat: plannedPair.long.contentFormat || null,
        audioMood: plannedPair.long.audioMood || null,
        captionTheme: plannedPair.long.captionTheme || null,
        voiceName: plannedPair.long.voiceName || null,
        episodeNumber: plannedPair.long.episodeNumber || null,
        topic: plannedPair.long.topic,
        dayLabel: plannedPair.long.dayLabel,
        videoId: longUp?.videoId || null,
        jobSlug: longBuild.jobSlug,
      }).catch(() => {});
      await appendActivity(rootDir, {
        type: longUp?.videoId ? 'upload_long' : 'render_long',
        status: 'ok',
        title: longUp?.videoId
          ? `Published Long Video: ${longSeo?.title || plannedPair.long.dayLabel}`
          : `Rendered Long Video: ${plannedPair.long.dayLabel}`,
        summary: `Format=${plannedPair.long.contentFormat || 'sleep-mix'}, Mood=${plannedPair.long.audioMood || 'auto'}, Duration=${plannedPair.long.duration}s, Privacy=${args.privacy}`,
        videoId: longUp?.videoId || null,
        videoUrl: longUp?.url || null,
        runId,
        runUrl,
      }).catch(() => {});
    }

    activeStep = 'Final Analytics Sync';
    await saveSystemStatus(rootDir, {
      currentStep: activeStep,
      stepDetail: 'Refreshing live YouTube channel snapshot after uploads',
    });
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 96, stage: 'Sync', step: 'Refreshing live YouTube channel snapshot', etaSec: null, detail: '' })}`);
    await collectChannelSnapshot(rootDir).catch((e) => console.warn(`[AutonomousMaster] Final snapshot skipped: ${e.message}`));

    const finishedIso = new Date().toISOString();
    await saveSystemStatus(rootDir, {
      state: 'idle',
      currentStep: 'Daily autonomous cycle completed cleanly',
      stepDetail: `${plannedPair.short.dayLabel} + ${plannedPair.long.dayLabel}`,
      finishedAt: finishedIso,
      lastSuccessAt: finishedIso,
      failedStep: null,
      stopReason: null,
      errorStack: null,
    });
    await appendActivity(rootDir, {
      type: 'cycle_complete',
      status: 'ok',
      title: '24/7 Autonomous Daily Cycle Completed',
      summary: `Short="${plannedPair.short.dayLabel}" + Long="${plannedPair.long.dayLabel}"`,
      durationSec: Math.round((Date.now() - cycleStartMs) / 1000),
      runId,
      runUrl,
    }).catch(() => {});

    console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: 'Daily autonomous cycle complete', etaSec: 0, detail: `${plannedPair.short.dayLabel} + ${plannedPair.long.dayLabel}` })}`);
    console.log('\n=== 24/7 Autonomous Master Cycle Complete ===');
  } catch (err) {
    const failedIso = new Date().toISOString();
    const reason = err?.message || 'Unknown error in Autonomous Master';
    await saveSystemStatus(rootDir, {
      state: 'failed',
      currentStep: activeStep,
      stepDetail: reason,
      finishedAt: failedIso,
      lastFailedAt: failedIso,
      failedStep: activeStep,
      stopReason: reason,
      errorStack: err?.stack || reason,
      runId,
      runUrl,
    }).catch(() => {});
    await appendActivity(rootDir, {
      type: 'error',
      status: 'failed',
      title: `Autonomous Cycle Stopped at ${activeStep}`,
      summary: reason,
      error: reason,
      durationSec: Math.round((Date.now() - cycleStartMs) / 1000),
      runId,
      runUrl,
    }).catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error(`\nAutonomous Master failed: ${err.message}`);
  process.exit(1);
});
