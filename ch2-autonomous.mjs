import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { appendActivity } from './lib/activity-logger.mjs';
import { runAutoCommentReplies } from './lib/comment-replier.mjs';
import { pickNextCh2DailyPlan, saveCh2State } from './lib/ch2-psychology-catalog.mjs';
import { getNextViralPublishUtc } from './lib/viral-scheduler.mjs';
import { getDataRoot, readCloudJson, writeCloudJson } from './lib/cloud-state.mjs';
import { popNextTrendIdea } from './lib/trend-outlier-hunter.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

async function readJsonOptional(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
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
    runCycle: false,
    only: 'both',
    privacy: 'scheduled',
    durationShort: null,
    durationLong: null,
    skipUpload: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--status') args.status = true;
    else if (a === '--run-cycle') args.runCycle = true;
    else if (a === '--only') args.only = (argv[++i] || 'both').toLowerCase();
    else if (a === '--privacy') args.privacy = (argv[++i] || 'scheduled').toLowerCase();
    else if (a === '--duration-short') args.durationShort = Number(argv[++i]);
    else if (a === '--duration-long') args.durationLong = Number(argv[++i]);
    else if (a === '--skip-upload') args.skipUpload = true;
  }

  if (!['both', 'short', 'long'].includes(args.only)) args.only = 'both';
  if (!['scheduled', 'public', 'unlisted', 'private'].includes(args.privacy)) args.privacy = 'scheduled';
  return args;
}

function getNextCh2PeakPublishUtc(format = 'short') {
  const slot = getNextViralPublishUtc(format, new Date(), 25, 'ch2');
  console.log(`[Ch2 Viral Scheduler] Scheduling ${format} for peak window: ${slot.slotLabel} -> ${slot.publishAtIso}`);
  return slot.publishAtIso;
}

function buildCh2PipelineArgs({ rootDir, dateTag, pick, format, args, publishAt }) {
  const hhmm = new Date().toISOString().slice(11, 16).replace(':', '');
  const jobSlug = `ch2-auto-${dateTag}-${hhmm}-${slugify(pick.topic).slice(0, 20)}-${format}`;
  const cliArgs = [
    path.join(rootDir, 'pipeline.mjs'),
    '--channel',
    'ch2',
    '--edit-style',
    'human-cinematic',
    '--content-format',
    'psychology',
    '--mood',
    'study-focus',
    '--topic',
    pick.topic,
    '--format',
    format,
    '--duration',
    String(pick.duration),
    '--visual-mode',
    'multi',
    '--clips',
    String(pick.clips || (format === 'long' ? 8 : 6)),
    '--voice-mode',
    pick.voiceMode || (format === 'long' ? 'episode' : 'guided'),
    '--voice-name',
    pick.voiceName || 'Enceladus',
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

async function appendCh2JobRecord(rootDir, record) {
  const dataRoot = getDataRoot(rootDir);
  const existing = (await readCloudJson(dataRoot, 'assets/ch2-jobs.json', [], { fallbackReadRoot: rootDir })) || [];
  const next = [record, ...existing.filter((it) => it.jobSlug !== record.jobSlug)].slice(0, 60);
  await writeCloudJson(dataRoot, 'assets/ch2-jobs.json', next, { syncToGist: true }).catch(() => {});
}

async function main() {
  const rootDir = import.meta.dirname;
  loadEnv(rootDir);

  const args = parseArgs(process.argv.slice(2));
  if (!args.status && !args.runCycle) args.status = true;

  const plan = await pickNextCh2DailyPlan(rootDir, {
    shortDurationOverride: args.durationShort && !Number.isNaN(args.durationShort) ? args.durationShort : null,
    longDurationOverride: args.durationLong && !Number.isNaN(args.durationLong) ? args.durationLong : null,
  });

  if (args.status || !args.runCycle) {
    console.log('=== Quiet Signal (Ch #2) 24/7 Autonomous Engine ===');
    console.log(`Published History Count: ${(plan.state.publishedHistory || []).length}`);
    console.log(`Used Shorts: ${(plan.state.usedTopicIds || []).length} | Used Long Essays: ${(plan.state.usedLongTopicIds || []).length}`);
    console.log(`Next Short: "${plan.short.title}" (${plan.short.cluster}, ${plan.short.duration}s, ${plan.short.voiceName})`);
    console.log(`Next Long:  "${plan.long.title}" (${plan.long.cluster}, ${plan.long.duration}s, ${plan.long.voiceName})`);
    console.log(`Next Short Slot: ${getNextViralPublishUtc('short', new Date(), 25, 'ch2').slotLabel}`);
    console.log(`Next Long Slot:  ${getNextViralPublishUtc('long', new Date(), 25, 'ch2').slotLabel}`);
  }

  if (!args.runCycle) return;

  const cycleStartMs = Date.now();
  const runId = process.env.GITHUB_RUN_ID ? String(process.env.GITHUB_RUN_ID) : null;
  const runUrl =
    runId && process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${runId}`
      : null;

  console.log(`\n=== Starting Quiet Signal (Ch #2) Autonomous Cycle (only=${args.only}, privacy=${args.privacy}) ===`);

  try {
    const commentRes = await runAutoCommentReplies({ rootDir, maxReplies: 10, channelKey: 'ch2' });
    if (commentRes.needsReauthScope) {
      console.warn(`[Ch2 Comment Replier] Skipped: ${commentRes.error}`);
    } else {
      console.log(`[Ch2 Comment Replier] Checked ${commentRes.checkedThreads} threads, replied to ${commentRes.repliedCount}`);
    }
  } catch (e) {
    console.warn(`[Ch2 Comment Replier] Non-fatal skip: ${e.message}`);
  }

  const state = plan.state;
  const dateTag = new Date().toISOString().slice(0, 10);
  const completedLabels = [];

  try {
    if (args.only === 'both' || args.only === 'short') {
      const build = buildCh2PipelineArgs({
        rootDir,
        dateTag,
        pick: plan.short,
        format: 'short',
        args,
        publishAt: getNextCh2PeakPublishUtc('short'),
      });
      console.log(`\n>>> [Ch2 Short] ${build.jobSlug} | "${plan.short.title}"`);
      await runNodeStreaming(build.cliArgs, rootDir);

      const up = await readJsonOptional(path.join(rootDir, 'jobs', build.jobSlug, '06-upload.json'));
      const seo = await readJsonOptional(path.join(rootDir, 'jobs', build.jobSlug, '02-seo-plan.json'));
      state.usedTopicIds = [...new Set([...(state.usedTopicIds || []), plan.short.id])];
      state.lastClusterShort = plan.short.cluster;
      state.lastSourceShort = plan.short.source || 'catalog';
      if (plan.short.source === 'trend-hunter') {
        await popNextTrendIdea(rootDir, 'ch2', [], { markUsed: true }).catch(() => null);
      }
      state.lastVoiceIndex = Math.max(0, ['Enceladus', 'Aoede', 'Sulafat', 'Charon'].indexOf(plan.short.voiceName));
      state.publishedHistory = [
        {
          topicId: plan.short.id,
          topic: plan.short.topic,
          title: seo?.title || plan.short.title,
          cluster: plan.short.cluster,
          format: 'short',
          duration: plan.short.duration,
          voiceName: plan.short.voiceName,
          videoId: up?.videoId || null,
          videoUrl: up?.url || null,
          jobSlug: build.jobSlug,
          publishedAtUtc: new Date().toISOString(),
        },
        ...(state.publishedHistory || []),
      ].slice(0, 120);
      await saveCh2State(rootDir, state);
      await appendCh2JobRecord(rootDir, {
        jobSlug: build.jobSlug,
        channelKey: 'ch2',
        title: seo?.title || plan.short.title,
        format: 'short',
        durationSeconds: plan.short.duration,
        voiceName: plan.short.voiceName,
        videoId: up?.videoId || null,
        youtubeUrl: up?.url || null,
        privacyStatus: up?.privacyStatus || args.privacy,
        publishAt: up?.publishAt || null,
        renderedAtUtc: new Date().toISOString(),
      });
      await appendActivity(rootDir, {
        type: 'ch2_upload_short',
        status: 'ok',
        title: `[Quiet Signal] ${up?.videoId ? 'Published' : 'Rendered'} Short: ${seo?.title || plan.short.title}`,
        summary: `Cluster=${plan.short.cluster}, Voice=${plan.short.voiceName}, Duration=${plan.short.duration}s, Privacy=${args.privacy}`,
        videoId: up?.videoId || null,
        videoUrl: up?.url || null,
        runId,
        runUrl,
      }).catch(() => {});
      completedLabels.push(`Short="${plan.short.title}"`);
    }

    if (args.only === 'both' || args.only === 'long') {
      const build = buildCh2PipelineArgs({
        rootDir,
        dateTag,
        pick: plan.long,
        format: 'long',
        args,
        publishAt: getNextCh2PeakPublishUtc('long'),
      });
      console.log(`\n>>> [Ch2 Long Essay] ${build.jobSlug} | "${plan.long.title}"`);
      await runNodeStreaming(build.cliArgs, rootDir);

      const up = await readJsonOptional(path.join(rootDir, 'jobs', build.jobSlug, '06-upload.json'));
      const seo = await readJsonOptional(path.join(rootDir, 'jobs', build.jobSlug, '02-seo-plan.json'));
      state.usedLongTopicIds = [...new Set([...(state.usedLongTopicIds || []), plan.long.id])];
      state.lastClusterLong = plan.long.cluster;
      state.publishedHistory = [
        {
          topicId: plan.long.id,
          topic: plan.long.topic,
          title: seo?.title || plan.long.title,
          cluster: plan.long.cluster,
          format: 'long',
          duration: plan.long.duration,
          voiceName: plan.long.voiceName,
          videoId: up?.videoId || null,
          videoUrl: up?.url || null,
          jobSlug: build.jobSlug,
          publishedAtUtc: new Date().toISOString(),
        },
        ...(state.publishedHistory || []),
      ].slice(0, 120);
      await saveCh2State(rootDir, state);
      await appendCh2JobRecord(rootDir, {
        jobSlug: build.jobSlug,
        channelKey: 'ch2',
        title: seo?.title || plan.long.title,
        format: 'long',
        durationSeconds: plan.long.duration,
        voiceName: plan.long.voiceName,
        videoId: up?.videoId || null,
        youtubeUrl: up?.url || null,
        privacyStatus: up?.privacyStatus || args.privacy,
        publishAt: up?.publishAt || null,
        renderedAtUtc: new Date().toISOString(),
      });
      await appendActivity(rootDir, {
        type: 'ch2_upload_long',
        status: 'ok',
        title: `[Quiet Signal] ${up?.videoId ? 'Published' : 'Rendered'} Deep Essay: ${seo?.title || plan.long.title}`,
        summary: `Cluster=${plan.long.cluster}, Voice=${plan.long.voiceName}, Duration=${plan.long.duration}s, Privacy=${args.privacy}`,
        videoId: up?.videoId || null,
        videoUrl: up?.url || null,
        runId,
        runUrl,
      }).catch(() => {});
      completedLabels.push(`Long="${plan.long.title}"`);
    }

    await appendActivity(rootDir, {
      type: 'ch2_cycle_complete',
      status: 'ok',
      title: '[Quiet Signal] Autonomous Daily Cycle Completed',
      summary: completedLabels.join(' + ') || `Mode=${args.only}`,
      durationSec: Math.round((Date.now() - cycleStartMs) / 1000),
      runId,
      runUrl,
    }).catch(() => {});
    console.log('\n=== Quiet Signal (Ch #2) Autonomous Cycle Complete ===');
  } catch (err) {
    await appendActivity(rootDir, {
      type: 'error',
      status: 'failed',
      title: '[Quiet Signal] Autonomous Cycle Failed',
      summary: err?.message || 'Unknown error',
      error: err?.message || 'Unknown error',
      durationSec: Math.round((Date.now() - cycleStartMs) / 1000),
      runId,
      runUrl,
    }).catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error(`\nQuiet Signal Autonomous failed: ${err.message}`);
  process.exit(1);
});
