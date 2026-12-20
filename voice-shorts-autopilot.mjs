import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { resolveVoiceShortSlot } from './lib/voice-shorts-catalog.mjs';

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
    runToday: false,
    track: 'universal-women-mix',
    voiceName: 'auto',
    duration: 55,
    clips: 6,
    upload: false,
    privacy: 'public',
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--status') args.status = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--run-today') args.runToday = true;
    else if (a === '--track') args.track = (argv[++i] || 'universal-women-mix').toLowerCase();
    else if (a === '--voice-name') args.voiceName = argv[++i] || 'auto';
    else if (a === '--duration') args.duration = Number(argv[++i]);
    else if (a === '--clips') args.clips = Number(argv[++i]);
    else if (a === '--upload') args.upload = true;
    else if (a === '--privacy') args.privacy = (argv[++i] || 'public').toLowerCase();
  }

  args.duration = Math.max(18, Math.min(58, Number.isFinite(args.duration) ? Math.round(args.duration) : 55));
  args.clips = Math.max(1, Math.min(6, Number.isFinite(args.clips) ? Math.round(args.clips) : 6));
  if (!['public', 'scheduled', 'unlisted', 'private'].includes(args.privacy)) {
    args.privacy = 'public';
  }
  return args;
}

function getNextPeakPublishUtc() {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 19, 0, 0));
  if (target.getTime() <= now.getTime() + 30 * 60 * 1000) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  return target.toISOString();
}

async function loadState(rootDir) {
  const statePath = path.join(rootDir, 'assets', 'voice-shorts-state.json');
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

async function saveState(rootDir, state) {
  const statePath = path.join(rootDir, 'assets', 'voice-shorts-state.json');
  const tmpPath = `${statePath}.tmp`;
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, statePath);
}

function buildPipelineCmdArgs({
  rootDir,
  dateTag,
  topic,
  voiceName,
  contentFormat = null,
  audioMood = null,
  captionTheme = null,
  episodeNumber = null,
  nextTeaser = null,
  args,
  publishAt,
}) {
  const jobSlug = `voice-short-${dateTag}-${slugify(topic).slice(0, 28)}`;
  const cliArgs = [
    path.join(rootDir, 'pipeline.mjs'),
    '--topic',
    topic,
    '--format',
    'short',
    '--duration',
    String(args.duration),
    '--visual-mode',
    'multi',
    '--clips',
    String(args.clips),
    '--voice-mode',
    'guided',
    '--voice-name',
    voiceName,
    '--job',
    jobSlug,
  ];
  if (audioMood) cliArgs.push('--mood', String(audioMood));
  if (contentFormat) cliArgs.push('--content-format', String(contentFormat));
  if (captionTheme) cliArgs.push('--caption-theme', String(captionTheme));
  if (episodeNumber) cliArgs.push('--episode-number', String(episodeNumber));
  if (nextTeaser) cliArgs.push('--next-teaser', String(nextTeaser));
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

  const state = await loadState(rootDir);
  const resolved = resolveVoiceShortSlot({
    track: args.track,
    voiceName: args.voiceName,
    slotIndex: state.nextSlotIndex,
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const publishAt = getNextPeakPublishUtc();
  const { jobSlug, cliArgs } = buildPipelineCmdArgs({
    rootDir,
    dateTag,
    topic: resolved.item.topic,
    voiceName: resolved.resolvedVoice,
    contentFormat: resolved.contentFormat,
    audioMood: resolved.audioMood,
    captionTheme: resolved.captionTheme,
    episodeNumber: resolved.episodeNumber,
    nextTeaser: resolved.nextTeaser,
    args,
    publishAt,
  });

  if (args.status) {
    console.log('=== Random stars Daily Voice Comfort Shorts Autopilot ===');
    console.log(`Track: ${resolved.track.label} (${resolved.track.id})`);
    console.log(`Next Slot [${resolved.slotIndex + 1}/${resolved.totalSlots}]: ${resolved.item.label}`);
    console.log(`Topic: "${resolved.item.topic}"`);
    console.log(`Voice: ${resolved.resolvedVoice} (setting=${args.voiceName}) | Duration=${args.duration}s | Clips=${args.clips} | Privacy=${args.privacy}`);
    console.log(`Completed Voice Shorts Runs: ${state.runs.length}`);
  }

  if (args.dryRun) {
    const pretty = cliArgs.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
    console.log('\n=== Dry Run Command ===');
    if (args.privacy === 'scheduled') console.log(`peakPublishAt=${publishAt}`);
    console.log(`node ${pretty}`);
  }

  if (args.runToday) {
    console.log(`\n=== Running Daily Voice Short: [${resolved.slotIndex + 1}/${resolved.totalSlots}] ${resolved.item.label} ===`);
    console.log(
      `[PROGRESS] ${JSON.stringify({
        pct: 4,
        stage: 'Voice Autopilot',
        step: `Slot ${resolved.slotIndex + 1}/${resolved.totalSlots}: ${resolved.item.label} (${resolved.resolvedVoice})`,
        etaSec: null,
        detail: jobSlug,
      })}`
    );

    await runNodeStreaming(cliArgs, rootDir);

    state.runs.push({
      slotIndex: resolved.slotIndex,
      track: resolved.track.id,
      dayLabel: resolved.item.label,
      topic: resolved.item.topic,
      voiceName: resolved.resolvedVoice,
      jobSlug,
      uploaded: Boolean(args.upload),
      privacy: args.upload ? args.privacy : 'local',
      ranAtUtc: new Date().toISOString(),
    });
    state.nextSlotIndex = (resolved.slotIndex + 1) % resolved.totalSlots;
    await saveState(rootDir, state);

    console.log(
      `[PROGRESS] ${JSON.stringify({
        pct: 100,
        stage: 'Complete',
        step: `Daily Voice Short finished (${resolved.item.label})`,
        etaSec: 0,
        detail: `Next: Slot ${(state.nextSlotIndex % resolved.totalSlots) + 1}/${resolved.totalSlots}`,
      })}`
    );
    console.log(`\n=== Daily Voice Short Complete. Advanced to Slot ${(state.nextSlotIndex % resolved.totalSlots) + 1}/${resolved.totalSlots} ===`);
  }
}

main().catch((err) => {
  console.error(`\nVoice Shorts Autopilot failed: ${err.message}`);
  process.exit(1);
});
