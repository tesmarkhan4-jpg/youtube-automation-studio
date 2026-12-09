import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { loadAssetHistory } from './lib/asset-history.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { runSelfHeal } from './lib/self-healer.mjs';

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

const WEEKLY_ROTATION = [
  {
    day: 'Day 1 - Deep Sleep & Rain',
    long: { topic: 'rain sounds and soft piano sleep', duration: 3600, visualMode: 'seamless-single', clips: 1, voiceMode: 'none' },
    short: { topic: 'rain sounds soft piano deep sleep', duration: 25, visualMode: 'multi', clips: 3, voiceMode: 'guided' },
  },
  {
    day: 'Day 2 - Morning Yoga Flow',
    long: { topic: 'peaceful morning yoga flow music', duration: 1800, visualMode: 'multi', clips: 5, voiceMode: 'none' },
    short: { topic: 'morning yoga stretching calm music', duration: 25, visualMode: 'multi', clips: 3, voiceMode: 'guided' },
  },
  {
    day: 'Day 3 - Deep Focus Study',
    long: { topic: 'ambient study focus music deep work', duration: 3600, visualMode: 'seamless-single', clips: 1, voiceMode: 'none' },
    short: { topic: 'deep focus ambient music for studying', duration: 25, visualMode: 'multi', clips: 3, voiceMode: 'guided' },
  },
  {
    day: 'Day 4 - Pain Relief & Healing Comfort',
    long: { topic: 'soothing music for pain relief and healing', duration: 2700, visualMode: 'multi', clips: 5, voiceMode: 'none' },
    short: { topic: 'soothing healing music stress comfort', duration: 25, visualMode: 'seamless-single', clips: 1, voiceMode: 'guided' },
  },
  {
    day: 'Day 5 - 4K Nature & Mountains',
    long: { topic: 'pakistan 4k mountains relaxing nature music', duration: 3600, visualMode: 'multi', clips: 6, voiceMode: 'none' },
    short: { topic: '4k scenic nature mountain relaxing music', duration: 25, visualMode: 'multi', clips: 3, voiceMode: 'guided' },
  },
  {
    day: 'Day 6 - Mindfulness Meditation',
    long: { topic: 'deep mindfulness meditation singing bowls music', duration: 2700, visualMode: 'seamless-single', clips: 1, voiceMode: 'none' },
    short: { topic: 'tibetan singing bowls meditation calm', duration: 25, visualMode: 'multi', clips: 3, voiceMode: 'guided' },
  },
  {
    day: 'Day 7 - Ocean Waves & Evening Calm',
    long: { topic: 'calm ocean waves ambient sleep music', duration: 3600, visualMode: 'multi', clips: 5, voiceMode: 'none' },
    short: { topic: 'gentle ocean waves relaxing ambient music', duration: 25, visualMode: 'seamless-single', clips: 1, voiceMode: 'guided' },
  },
];

function parseArgs(argv) {
  const args = {
    status: false,
    dryRun: false,
    runToday: false,
    only: 'both',
    durationOverride: null,
    upload: false,
    privacy: 'unlisted',
    selfHeal: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--status') args.status = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--run-today') args.runToday = true;
    else if (a === '--only') args.only = (argv[++i] || 'both').toLowerCase();
    else if (a === '--duration-override') args.durationOverride = Number(argv[++i]);
    else if (a === '--upload') args.upload = true;
    else if (a === '--privacy') args.privacy = (argv[++i] || 'unlisted').toLowerCase();
    else if (a === '--self-heal') args.selfHeal = true;
  }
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

async function countFilesRecursive(dir, exts) {
  if (!fsSync.existsSync(dir)) return 0;
  let total = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await countFilesRecursive(p, exts);
    else if (e.isFile() && exts.includes(path.extname(e.name).toLowerCase())) total += 1;
  }
  return total;
}

async function loadScheduleState(rootDir) {
  const statePath = path.join(rootDir, 'assets', 'daily-schedule-state.json');
  if (!fsSync.existsSync(statePath)) return { nextSlotIndex: 0, runs: [] };
  try {
    const parsed = JSON.parse(await fs.readFile(statePath, 'utf8'));
    return {
      nextSlotIndex: Number(parsed?.nextSlotIndex || 0),
      runs: Array.isArray(parsed?.runs) ? parsed.runs : [],
    };
  } catch {
    return { nextSlotIndex: 0, runs: [] };
  }
}

async function saveScheduleState(rootDir, state) {
  const statePath = path.join(rootDir, 'assets', 'daily-schedule-state.json');
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await fs.writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function buildPipelineCmdArgs({ rootDir, dateTag, format, cfg, args, publishAt }) {
  const duration = args.durationOverride && !Number.isNaN(args.durationOverride) ? args.durationOverride : cfg.duration;
  const jobSlug = `daily-${dateTag}-${slugify(cfg.topic).slice(0, 32)}-${format}`;
  const cliArgs = [
    path.join(rootDir, 'pipeline.mjs'),
    '--topic',
    cfg.topic,
    '--format',
    format,
    '--duration',
    String(duration),
    '--visual-mode',
    cfg.visualMode,
    '--clips',
    String(cfg.clips),
    '--voice-mode',
    cfg.voiceMode || 'none',
    '--job',
    jobSlug,
  ];
  if (args.upload) {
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
  if (!args.status && !args.dryRun && !args.runToday) args.status = true;

  const state = await loadScheduleState(rootDir);
  const slotIdx = state.nextSlotIndex % WEEKLY_ROTATION.length;
  const slot = WEEKLY_ROTATION[slotIdx];
  const dateTag = new Date().toISOString().slice(0, 10);

  if (args.selfHeal) {
    await runSelfHeal({ rootDir, retryThumbnails: true, forceReport: true });
  }

  if (args.status) {
    const history = await loadAssetHistory(rootDir);
    const cachedVideos = await countFilesRecursive(path.join(rootDir, 'assets', 'cache', 'videos'), ['.mp4', '.mov']);
    const cachedMusic = await countFilesRecursive(path.join(rootDir, 'assets', 'cache', 'music'), ['.mp3', '.wav']);
    const localThumbCount = await countFilesRecursive(path.join(rootDir, 'thumbnails'), ['.jpg', '.jpeg']);
    let topPillarInfo = 'sleep (default)';
    const weightsPath = path.join(rootDir, 'assets', 'pillar-weights.json');
    if (fsSync.existsSync(weightsPath)) {
      try {
        const w = JSON.parse(await fs.readFile(weightsPath, 'utf8'));
        topPillarInfo = w.topPillar || topPillarInfo;
      } catch {
        // ignore parse failure
      }
    }

    console.log('=== Random stars Daily Autopilot Status ===');
    console.log(
      `API Keys: GEMINI=${Boolean(process.env.GEMINI_API_KEY)} | PEXELS=${Boolean(
        process.env.PEXELS_API_KEY
      )} | PIXABAY=${Boolean(process.env.PIXABAY_API_KEY)} | FREESOUND=${Boolean(process.env.FREESOUND_API_KEY)}`
    );
    console.log(`Used Asset History: ${history.videos.length} video uses | ${history.music.length} music track uses`);
    console.log(`Local Cache Pool: ${cachedVideos} video clips | ${cachedMusic} music tracks | ${localThumbCount} thumbnail(s)`);
    console.log(`Top Performing Pillar (Self-Healer): ${topPillarInfo}`);
    console.log(`Next Scheduled Slot [${slotIdx + 1}/7]: ${slot.day}`);
    console.log(`  Long-Form: "${slot.long.topic}" (${slot.long.duration}s, mode=${slot.long.visualMode}, clips=${slot.long.clips})`);
    console.log(`  Short:     "${slot.short.topic}" (${slot.short.duration}s, mode=${slot.short.visualMode}, clips=${slot.short.clips})`);
    console.log(`Completed Autopilot Runs: ${state.runs.length}`);
  }

  const tasks = [];
  if (args.only === 'both' || args.only === 'long') {
    tasks.push({ format: 'long', cfg: slot.long, publishAt: getNextPeakPublishUtc(0) });
  }
  if (args.only === 'both' || args.only === 'short') {
    tasks.push({ format: 'short', cfg: slot.short, publishAt: getNextPeakPublishUtc(3) });
  }

  if (args.dryRun) {
    console.log(`\n=== Dry Run (${slot.day}) ===`);
    for (const t of tasks) {
      const { cliArgs } = buildPipelineCmdArgs({ rootDir, dateTag, format: t.format, cfg: t.cfg, args, publishAt: t.publishAt });
      const pretty = cliArgs.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
      console.log(`[${t.format.toUpperCase()}] peakPublishAt=${t.publishAt}`);
      console.log(`node ${pretty}`);
    }
  }

  if (args.runToday) {
    console.log(`\n=== Running Daily Autopilot: ${slot.day} ===`);
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 3, stage: 'Self-Heal', step: 'Syncing live analytics & queued thumbnails', etaSec: null, detail: slot.day })}`);
    try {
      await runSelfHeal({ rootDir, retryThumbnails: true, forceReport: false });
    } catch (err) {
      console.warn(`[Autopilot] Pre-run self-heal skipped: ${err.message}`);
    }
    const executedJobs = [];
    for (const t of tasks) {
      const { jobSlug, cliArgs } = buildPipelineCmdArgs({
        rootDir,
        dateTag,
        format: t.format,
        cfg: t.cfg,
        args,
        publishAt: t.publishAt,
      });
      console.log(`\n>>> Starting ${t.format.toUpperCase()} job: ${jobSlug}`);
      await runNodeStreaming(cliArgs, rootDir);
      executedJobs.push({ jobSlug, format: t.format, topic: t.cfg.topic, publishAt: args.upload ? t.publishAt : null });
    }
    state.runs.push({
      slotIndex: slotIdx,
      dayLabel: slot.day,
      ranAtUtc: new Date().toISOString(),
      jobs: executedJobs,
    });
    state.nextSlotIndex = (slotIdx + 1) % WEEKLY_ROTATION.length;
    await saveScheduleState(rootDir, state);
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: `Daily Autopilot finished (${slot.day})`, etaSec: 0, detail: `Next: Slot ${(state.nextSlotIndex % 7) + 1}/7` })}`);
    console.log(`\n=== Daily Autopilot Complete. Advanced to Slot ${(state.nextSlotIndex % 7) + 1}/7 ===`);
  }
}

main().catch((err) => {
  console.error(`\nAutopilot failed: ${err.message}`);
  process.exit(1);
});
