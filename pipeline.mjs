import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from './lib/env.mjs';
import { slugify } from './lib/sanitizer.mjs';
import { getUsedKeySet, loadAssetHistory } from './lib/asset-history.mjs';
import { runStage1Research } from './lib/stage1-research.mjs';
import { enrichSeoPlanWithTranscript, runStage2SeoPlan } from './lib/stage2-seo-planner.mjs';
import { runStage3Visuals } from './lib/stage3-visuals.mjs';
import { runStage4Audio } from './lib/stage4-audio.mjs';
import { runStage5Editor } from './lib/stage5-editor.mjs';
import { runStage6Uploader } from './lib/stage6-uploader.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

function parseArgs(argv) {
  const args = {
    topic: '',
    format: 'short',
    duration: null,
    mood: null,
    visualMode: 'multi',
    clips: null,
    voiceMode: 'none',
    voiceName: 'Vindemiatrix',
    contentFormat: null,
    captionTheme: null,
    episodeNumber: null,
    nextTeaser: null,
    platform: 'youtube',
    channelKey: 'ch1',
    editStyle: 'calm',
    customScriptFile: null,
    job: null,
    fromStage: 1,
    toStage: 5,
    upload: false,
    privacy: 'unlisted',
    publishAt: null,
    allowReuse: false,
    postComment: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--topic') args.topic = argv[++i] || '';
    else if (a === '--format') args.format = (argv[++i] || 'short').toLowerCase();
    else if (a === '--duration') args.duration = Number(argv[++i]);
    else if (a === '--mood') args.mood = argv[++i];
    else if (a === '--visual-mode') args.visualMode = (argv[++i] || 'multi').toLowerCase();
    else if (a === '--clips') args.clips = Number(argv[++i]);
    else if (a === '--voice-mode') args.voiceMode = (argv[++i] || 'none').toLowerCase();
    else if (a === '--voice-name') args.voiceName = argv[++i] || 'Vindemiatrix';
    else if (a === '--content-format') args.contentFormat = (argv[++i] || '').toLowerCase() || null;
    else if (a === '--caption-theme') args.captionTheme = (argv[++i] || '').toLowerCase() || null;
    else if (a === '--episode-number') args.episodeNumber = Number(argv[++i]) || null;
    else if (a === '--next-teaser') args.nextTeaser = argv[++i] || null;
    else if (a === '--platform') args.platform = (argv[++i] || 'youtube').toLowerCase();
    else if (a === '--channel') args.channelKey = argv[++i] === 'ch2' ? 'ch2' : 'ch1';
    else if (a === '--edit-style') args.editStyle = argv[++i] === 'human-cinematic' ? 'human-cinematic' : 'calm';
    else if (a === '--custom-script-file') args.customScriptFile = argv[++i] || null;
    else if (a === '--job') args.job = argv[++i];
    else if (a === '--from-stage') args.fromStage = Number(argv[++i]);
    else if (a === '--to-stage') args.toStage = Number(argv[++i]);
    else if (a === '--upload') args.upload = true;
    else if (a === '--privacy') args.privacy = (argv[++i] || 'unlisted').toLowerCase();
    else if (a === '--publish-at') args.publishAt = argv[++i] || null;
    else if (a === '--allow-reuse') args.allowReuse = true;
    else if (a === '--post-comment') args.postComment = true;
  }

  if (args.upload && args.toStage < 6) args.toStage = 6;
  if (!args.duration || Number.isNaN(args.duration)) {
    args.duration = args.format === 'long' ? 3600 : 20;
  }
  return args;
}

async function readJson(filePath, label) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Missing ${label} (${filePath}). Run earlier stages first or remove --from-stage.`);
  }
}

async function main() {
  const rootDir = import.meta.dirname;
  loadEnv(rootDir);

  const args = parseArgs(process.argv.slice(2));
  if (!args.topic && !args.job) {
    console.error(
      'Usage:\n' +
        '  node pipeline.mjs --topic "rain sounds and soft piano sleep" --format short --duration 20\n' +
        '  node pipeline.mjs --topic "pakistan 4k mountains relaxing music" --format long --duration 3600 --upload --privacy unlisted\n' +
        '  node pipeline.mjs --job <slug> --from-stage 6 --upload --privacy unlisted'
    );
    process.exit(1);
  }

  if (!['short', 'long'].includes(args.format)) {
    throw new Error('--format must be "short" or "long"');
  }
  if (!['multi', 'seamless-single'].includes(args.visualMode)) {
    throw new Error('--visual-mode must be "multi" or "seamless-single"');
  }
  if (!['private', 'unlisted', 'public'].includes(args.privacy)) {
    throw new Error('--privacy must be "private", "unlisted", or "public"');
  }

  const history = args.allowReuse ? { videos: [], music: [] } : await loadAssetHistory(rootDir);
  const excludeVideoKeys = getUsedKeySet(history, 'videos');
  const excludeMusicKeys = getUsedKeySet(history, 'music');

  const jobSlug = args.job || `${slugify(args.topic)}-${args.format}`;
  const jobDir = path.join(rootDir, 'jobs', jobSlug);
  await fs.mkdir(jobDir, { recursive: true });

  console.log('======================================================');
  console.log(`YouTube Automation Pipeline | Job: ${jobSlug}`);
  console.log(
    `Stages: ${args.fromStage} -> ${args.toStage} | Format: ${args.format} | Duration: ${args.duration}s | Visuals: ${args.visualMode}`
  );
  console.log(
    `Optional APIs: Gemini=${Boolean(process.env.GEMINI_API_KEY)} | Pexels=${Boolean(
      process.env.PEXELS_API_KEY
    )} | Pixabay=${Boolean(process.env.PIXABAY_API_KEY)} | UsedPool=${excludeVideoKeys.size}v/${excludeMusicKeys.size}m`
  );
  console.log('======================================================');

  let research;
  if (args.fromStage <= 1 && args.toStage >= 1) {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 5, stage: 'Stage 1', step: 'Running YouTube keyword & competitor research', etaSec: null, detail: args.topic })}`);
    research = await runStage1Research({ topic: args.topic, format: args.format, jobDir, channelKey: args.channelKey });
  } else {
    research = await readJson(path.join(jobDir, '01-research.json'), 'Stage 1 research');
  }

  const effectiveTopic = args.topic || research.topic;

  let seoPlan;
  if (args.fromStage <= 2 && args.toStage >= 2) {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 14, stage: 'Stage 2', step: 'Generating AI SEO title, tags & chapters', etaSec: null, detail: args.format })}`);
    seoPlan = await runStage2SeoPlan({
      rootDir,
      topic: effectiveTopic,
      format: args.format,
      durationSeconds: args.duration,
      mood: args.mood,
      voiceMode: args.voiceMode,
      contentFormat: args.contentFormat,
      captionTheme: args.captionTheme,
      episodeNumber: args.episodeNumber,
      nextTeaser: args.nextTeaser,
      research,
      jobDir,
      platform: args.platform,
      channelKey: args.channelKey,
    });
  } else {
    seoPlan = await readJson(path.join(jobDir, '02-seo-plan.json'), 'Stage 2 SEO plan');
  }

  let visuals = null;
  if (args.fromStage <= 3 && args.toStage >= 3) {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 22, stage: 'Stage 3', step: 'Downloading unique real 1080p visuals', etaSec: null, detail: args.visualMode })}`);
    visuals = await runStage3Visuals({
      rootDir,
      jobDir,
      seoPlan,
      visualMode: args.visualMode,
      clipsOverride: args.clips,
      excludeVideoKeys,
    });
  } else if (args.toStage >= 5) {
    visuals = await readJson(path.join(jobDir, '03-visuals.json'), 'Stage 3 visuals');
  }

  let audio = null;
  if (args.fromStage <= 4 && args.toStage >= 4) {
    const audioStepLabel =
      args.voiceMode === 'episode'
        ? 'Generating full narrated Story/Meditation Episode + music'
        : args.voiceMode === 'guided'
        ? 'Generating guided human voice + music bed'
        : args.voiceMode === 'intro'
        ? 'Generating soothing spoken intro + sleep music'
        : 'Mixing & mastering claim-free music';
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 34, stage: 'Stage 4', step: audioStepLabel, etaSec: null, detail: `${args.duration}s` })}`);
    let customLines = null;
    if (args.customScriptFile) {
      try {
        const parsedCustom = JSON.parse(await fs.readFile(args.customScriptFile, 'utf8'));
        if (Array.isArray(parsedCustom) && parsedCustom.length) customLines = parsedCustom;
      } catch {
        // ignore invalid custom script file
      }
    }
    audio = await runStage4Audio({
      rootDir,
      jobDir,
      seoPlan,
      excludeMusicKeys,
      voiceMode: args.voiceMode,
      voiceName: args.voiceName,
      customLines,
    });
    if (audio?.voiceInfo?.lines?.length && seoPlan) {
      seoPlan = await enrichSeoPlanWithTranscript({
        seoPlan,
        voiceInfo: audio.voiceInfo,
        jobDir,
      });
    }
  } else if (args.toStage >= 5) {
    audio = await readJson(path.join(jobDir, '04-audio.json'), 'Stage 4 audio');
  }

  let renderInfo = null;
  if (args.fromStage <= 5 && args.toStage >= 5) {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 42, stage: 'Stage 5', step: 'Starting FFmpeg video editor & thumbnail', etaSec: null, detail: `${args.duration}s` })}`);
    renderInfo = await runStage5Editor({ rootDir, jobDir, seoPlan, visuals, audio, allowReuse: args.allowReuse, platform: args.platform, editStyle: args.editStyle });
  } else if (args.toStage >= 6) {
    renderInfo = await readJson(path.join(jobDir, '05-render.json'), 'Stage 5 render');
  }

  let uploadInfo = null;
  if (args.fromStage <= 6 && args.toStage >= 6) {
    console.log(`[PROGRESS] ${JSON.stringify({ pct: 97, stage: 'Stage 6', step: 'Uploading video & SEO to YouTube', etaSec: null, detail: args.privacy })}`);
    uploadInfo = await runStage6Uploader({
      jobDir,
      seoPlan,
      renderInfo,
      privacyStatus: args.privacy,
      publishAt: args.publishAt,
      postComment: args.postComment,
      channelKey: args.channelKey,
    });
  }

  console.log(`[PROGRESS] ${JSON.stringify({ pct: 100, stage: 'Complete', step: 'All stages finished cleanly', etaSec: 0, detail: renderInfo ? `${renderInfo.sizeMB} MB` : '' })}`);

  console.log('\n=== Pipeline Complete ===');
  console.log(`Job Directory: ${jobDir}`);
  if (renderInfo) {
    console.log(`Video MP4:     ${renderInfo.finalVideoPath} (${renderInfo.sizeMB} MB, ${renderInfo.videoStream})`);
    console.log(`Thumbnail JPG: ${renderInfo.thumbnailPath}`);
  }
  if (uploadInfo) {
    console.log(`YouTube URL:   ${uploadInfo.url} (${uploadInfo.privacyStatus})`);
  }
}

main().catch((err) => {
  console.error(`\nPipeline failed: ${err.message}`);
  process.exit(1);
});
