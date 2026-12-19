import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { buildFacebookReelCaption } from './lib/stage2-seo-planner.mjs';
import { AUTO_VOICE_ROTATION, VOICE_SHORTS_TRACKS } from './lib/voice-shorts-catalog.mjs';
import {
  fetchFacebookPageSnapshot,
  hasFacebookCredentials,
  loadFbConfig,
  loadFbState,
  optimizeFacebookPageSeo,
  runFacebookCommentReplies,
  saveFbState,
  uploadFacebookReel,
} from './lib/facebook-client.mjs';
import { appendActivity } from './lib/activity-logger.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const ROOT_DIR = import.meta.dirname;
loadEnv(ROOT_DIR);

function parseArgs(argv) {
  const args = {
    status: false,
    runNow: false,
    optimizePage: false,
    replyComments: false,
    topic: '',
    duration: null,
    clips: null,
    voice: null,
    publish: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--status') args.status = true;
    else if (a === '--run-now') args.runNow = true;
    else if (a === '--optimize-page') args.optimizePage = true;
    else if (a === '--reply-comments') args.replyComments = true;
    else if (a === '--topic') args.topic = argv[++i] || '';
    else if (a === '--duration') args.duration = Number(argv[++i]);
    else if (a === '--clips') args.clips = Number(argv[++i]);
    else if (a === '--voice') args.voice = argv[++i] || null;
    else if (a === '--no-publish') args.publish = false;
  }
  if (!args.status && !args.runNow && !args.optimizePage && !args.replyComments) {
    args.status = true;
  }
  return args;
}

function getEnglishHealingPool() {
  const seen = new Set();
  const out = [];
  for (const item of [
    ...VOICE_SHORTS_TRACKS['heartbreak-women'].topics,
    ...VOICE_SHORTS_TRACKS['all-emotional-calm'].topics,
  ]) {
    const key = String(item.topic || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function pickNextFbTopic(state, customTopic = '') {
  if (customTopic && customTopic.trim()) {
    return { label: customTopic.trim().slice(0, 48), topic: customTopic.trim() };
  }
  const pool = getEnglishHealingPool();
  const recentTopics = new Set(
    (state.postedReels || []).slice(0, 20).map((r) => String(r.topic || '').toLowerCase())
  );
  const idx = pool.findIndex((it) => !recentTopics.has(String(it.topic || '').toLowerCase()));
  return pool[idx >= 0 ? idx : (state.postedReels?.length || 0) % pool.length];
}

function pickVoice(cfg, state, overrideVoice) {
  const v = overrideVoice || cfg.voiceName || 'auto';
  if (v && v !== 'auto') return v;
  const idx = (state.postedReels?.length || 0) % AUTO_VOICE_ROTATION.length;
  return AUTO_VOICE_ROTATION[idx];
}

async function readOptJson(fullPath) {
  if (!fsSync.existsSync(fullPath)) return null;
  try {
    return JSON.parse(await fs.readFile(fullPath, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = await loadFbConfig(ROOT_DIR);
  const state = await loadFbState(ROOT_DIR);

  if (args.status) {
    const snap = hasFacebookCredentials() ? await fetchFacebookPageSnapshot() : { connected: false, reason: 'Credentials not configured yet' };
    console.log('=== Quiet Heart Healing | Facebook Reels Automation (US/UK English) ===');
    console.log(`Enabled: ${cfg.enabled} | Daily Posts: ${cfg.dailyPostsPerDay} (${cfg.peakSlotsUtc.join(', ')} UTC) | Duration: ${cfg.duration}s | Clips: ${cfg.clips}`);
    console.log(`Connected: ${snap.connected}${snap.connected ? ` | Page: ${snap.name} | Followers: ${snap.followersCount}` : ` | ${snap.reason}`}`);
    console.log(`Posted Reels Tracked: ${(state.postedReels || []).length}`);
    const next = pickNextFbTopic(state);
    console.log(`Next Queued Reel Topic: "${next.label}" (${next.topic})`);
    return;
  }

  if (args.optimizePage) {
    const res = await optimizeFacebookPageSeo({ rootDir: ROOT_DIR });
    console.log('[FB SEO] Updated fields:', res.updated.join(', '), '| Page:', res.snapshot?.name || 'OK');
    return;
  }

  if (args.replyComments) {
    const res = await runFacebookCommentReplies({ rootDir: ROOT_DIR, maxReplies: 10 });
    console.log(`[FB Comments] Checked ${res.checkedComments || 0}, replied to ${res.repliedCount || 0}${res.error ? ` (${res.error})` : ''}`);
    return;
  }

  if (args.runNow) {
    const chosen = pickNextFbTopic(state, args.topic);
    const voiceName = pickVoice(cfg, state, args.voice);
    const duration = Number(args.duration || cfg.duration || 48);
    const clips = Number(args.clips || cfg.clips || 5);
    const nowTag = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const jobSlug = `fb-${nowTag}-${slugify(chosen.topic).slice(0, 26)}`;
    const jobDir = path.join(ROOT_DIR, 'jobs', jobSlug);

    console.log(`[FB Reel] Building English Tier-1 Reel: "${chosen.label}" (${duration}s, ${clips} clips, voice=${voiceName})`);
    const pipelineArgs = [
      'pipeline.mjs',
      '--job',
      jobSlug,
      '--platform',
      'facebook',
      '--topic',
      chosen.topic,
      '--format',
      'short',
      '--duration',
      String(duration),
      '--clips',
      String(clips),
      '--voice-mode',
      'guided',
      '--voice-name',
      voiceName,
      '--visual-mode',
      'multi',
      '--to-stage',
      '5',
    ];

    const r = spawnSync('node', pipelineArgs, { cwd: ROOT_DIR, stdio: 'inherit' });
    if (r.status !== 0) {
      throw new Error(`Facebook Reel render failed with exit code ${r.status}`);
    }

    const seoPlan = await readOptJson(path.join(jobDir, '02-seo-plan.json'));
    const voiceInfo = await readOptJson(path.join(jobDir, '04-voice.json'));
    const renderInfo = await readOptJson(path.join(jobDir, '05-render.json'));
    const videoPath = path.join(jobDir, 'final-video.mp4');
    if (!fsSync.existsSync(videoPath)) {
      throw new Error(`Rendered FB Reel MP4 missing at ${videoPath}`);
    }

    const caption = buildFacebookReelCaption({ seoPlan, voiceInfo });
    const title = String(seoPlan?.title || chosen.label).replace(/#shorts\b/gi, '').trim();

    let uploadResult = null;
    if (args.publish && hasFacebookCredentials()) {
      console.log('[FB Reel] Uploading MP4 to Facebook Page via Meta Graph API...');
      uploadResult = await uploadFacebookReel({ videoPath, description: caption, title });
      console.log(`[FB Reel] PUBLISHED! URL: ${uploadResult.reelUrl}`);
    } else if (args.publish) {
      console.warn('[FB Reel] Rendered cleanly, skipped upload because FB_PAGE_ID / FB_PAGE_ACCESS_TOKEN are not set yet.');
    }

    const nextState = await loadFbState(ROOT_DIR);
    const entry = {
      jobSlug,
      reelId: uploadResult?.videoId || null,
      reelUrl: uploadResult?.reelUrl || null,
      title,
      topic: chosen.topic,
      dayLabel: chosen.label,
      caption,
      spokenLines: voiceInfo?.lines || [],
      voiceName,
      durationSeconds: Number(renderInfo?.durationSeconds || duration),
      clipCount: Number(renderInfo?.clipCount || clips),
      language: 'en-US',
      targetCountries: ['US', 'GB', 'CA', 'AU'],
      published: Boolean(uploadResult?.videoId),
      postedAtUtc: uploadResult?.publishedAtUtc || new Date().toISOString(),
    };
    nextState.postedReels = [entry, ...(nextState.postedReels || [])].slice(0, 100);
    if (hasFacebookCredentials()) {
      const snap = await fetchFacebookPageSnapshot();
      if (snap.connected) nextState.pageSnapshot = snap;
    }
    await saveFbState(ROOT_DIR, nextState);

    await appendActivity(ROOT_DIR, {
      type: 'fb_reel_publish',
      status: uploadResult?.videoId ? 'ok' : 'rendered_only',
      title: uploadResult?.videoId
        ? `Published FB Reel (US/UK): ${title}`
        : `Rendered FB Reel Preview (Awaiting FB Token): ${title}`,
      summary: `${duration}s English (${voiceName}) | ${clips} unique slow-mo clips | Target: US, UK, CA, AU`,
      videoUrl: uploadResult?.reelUrl || null,
    }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(`[FB Autopilot Error] ${err.message}`);
  process.exit(1);
});
