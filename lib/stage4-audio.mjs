import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import { fetchMixkitMusic } from './mixkit-fetcher.mjs';
import { extractAssetKey } from './asset-history.mjs';
import { synthesizeGuidedVoice } from './voice-engine.mjs';

const execFileAsync = promisify(execFile);

const SAMPLE_RATE = 48000;
const CHANNELS = 2;

const CHORD_SETS = {
  'rain-piano': [
    [174.61, 220.0, 261.63, 329.63, 392.0],
    [146.83, 174.61, 220.0, 261.63, 329.63],
    [116.54, 174.61, 220.0, 293.66, 349.23],
    [130.81, 196.0, 220.0, 261.63, 329.63],
  ],
  'ocean-ambient': [
    [130.81, 196.0, 246.94, 293.66, 392.0],
    [110.0, 164.81, 220.0, 261.63, 329.63],
    [87.31, 130.81, 174.61, 220.0, 261.63],
    [98.0, 146.83, 196.0, 246.94, 293.66],
  ],
  'study-focus': [
    [164.81, 246.94, 293.66, 369.99],
    [146.83, 220.0, 261.63, 329.63],
    [130.81, 196.0, 246.94, 329.63],
    [123.47, 185.0, 246.94, 293.66],
  ],
  'forest-calm': [
    [146.83, 220.0, 293.66, 369.99, 440.0],
    [110.0, 164.81, 220.0, 293.66, 329.63],
    [130.81, 196.0, 261.63, 329.63, 392.0],
    [146.83, 220.0, 293.66, 349.23, 440.0],
  ],
  'yoga-flow': [
    [196.0, 246.94, 293.66, 392.0, 493.88, 587.33],
    [164.81, 246.94, 329.63, 392.0, 493.88, 659.25],
    [130.81, 196.0, 246.94, 329.63, 392.0, 523.25],
    [146.83, 220.0, 293.66, 369.99, 440.0, 587.33],
  ],
};

// Tibetan singing bowl strike frequencies (Hz)
const BOWL_FREQS = [174.0, 256.0, 288.0, 396.0, 432.0];

// Healing drone centers (Hz): 174 Hz comfort / 285 Hz tissue rest / 528 Hz warm overtone
const HEALING_FREQS = [174.0, 261.0, 285.0, 396.0, 528.0];

function createWavHeader(dataBytes) {
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * CHANNELS * 2, 28);
  buf.writeUInt16LE(CHANNELS * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

/**
 * Synthesize 7 distinct copyright-safe stereo musical engines (zero rain on non-rain pillars).
 */
async function synthesizeAmbientWav({ outWavPath, durationSeconds, audioMood }) {
  const totalSamples = Math.floor(durationSeconds * SAMPLE_RATE);
  const pcm = Buffer.allocUnsafe(totalSamples * CHANNELS * 2);
  const chords = CHORD_SETS[audioMood] || CHORD_SETS['forest-calm'];
  const chordDuration = durationSeconds <= 24 ? durationSeconds / 4 : 6.0;

  let b0L = 0, b1L = 0, b2L = 0;
  let b0R = 0, b1R = 0, b2R = 0;
  let seedL = 123456789;
  let seedR = 987654321;

  const randL = () => {
    seedL = (seedL * 1664525 + 1013904223) >>> 0;
    return seedL / 2147483648 - 1.0;
  };
  const randR = () => {
    seedR = (seedR * 1664525 + 1013904223) >>> 0;
    return seedR / 2147483648 - 1.0;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const chordIdx = Math.floor(t / chordDuration) % chords.length;
    const localT = t - Math.floor(t / chordDuration) * chordDuration;
    const chord = chords[chordIdx];

    const attack = Math.min(1.0, localT / 0.85);
    const release = Math.min(1.0, (chordDuration - localT) / 1.1);
    const chordEnv = Math.sin((attack * Math.PI) / 2) * Math.sin((release * Math.PI) / 2);

    let sigL = 0;
    let sigR = 0;

    if (audioMood === 'meditation-zen') {
      // Engine A: Tibetan Singing Bowls (inharmonic partials + warm OM drone, NO rain)
      const bowlInterval = 4.8;
      const bowlNum = Math.floor(t / bowlInterval);
      const bowlAge = t - bowlNum * bowlInterval;
      const f0 = BOWL_FREQS[bowlNum % BOWL_FREQS.length];
      const strikeEnv = Math.min(1, bowlAge / 0.04) * Math.exp(-bowlAge * 0.65);

      const bowlL =
        0.55 * Math.sin(2 * Math.PI * f0 * t) +
        0.28 * Math.sin(2 * Math.PI * (f0 * 2.756 + 0.4) * t) * Math.exp(-bowlAge * 0.45) +
        0.12 * Math.sin(2 * Math.PI * f0 * 5.404 * t) * Math.exp(-bowlAge * 0.9);
      const bowlR =
        0.55 * Math.sin(2 * Math.PI * (f0 - 0.3) * t) +
        0.28 * Math.sin(2 * Math.PI * (f0 * 2.756 - 0.4) * t) * Math.exp(-bowlAge * 0.45) +
        0.12 * Math.sin(2 * Math.PI * f0 * 5.404 * t) * Math.exp(-bowlAge * 0.9);

      const omDrone = 0.14 * Math.sin(2 * Math.PI * 136.1 * t) + 0.06 * Math.sin(2 * Math.PI * 68.05 * t);
      sigL = bowlL * strikeEnv * 0.42 + omDrone;
      sigR = bowlR * strikeEnv * 0.42 + omDrone;
    } else if (audioMood === 'healing-relief') {
      // Engine B: Deep 174Hz / 285Hz / 528Hz Healing Drone + slow 2.5Hz delta stereo warmth (NO rain)
      const fBase = HEALING_FREQS[chordIdx % 3];
      const fHarm = HEALING_FREQS[(chordIdx + 2) % HEALING_FREQS.length];
      const swell = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.08 * t);

      const lowL = 0.28 * Math.sin(2 * Math.PI * fBase * t) + 0.12 * Math.sin(2 * Math.PI * (fBase * 0.5) * t);
      const lowR =
        0.28 * Math.sin(2 * Math.PI * (fBase + 2.5) * t) + 0.12 * Math.sin(2 * Math.PI * (fBase * 0.5) * t);

      const overL = 0.14 * Math.sin(2 * Math.PI * fHarm * t) * swell;
      const overR = 0.14 * Math.sin(2 * Math.PI * (fHarm + 1.2) * t) * swell;

      sigL = (lowL + overL) * (0.7 + 0.3 * chordEnv);
      sigR = (lowR + overR) * (0.7 + 0.3 * chordEnv);
    } else if (audioMood === 'yoga-flow') {
      // Engine C: Uplifting Acoustic Harp Arpeggios + Bright Airy Pad (NO rain)
      const stepDur = 0.55;
      const stepIdx = Math.floor(localT / stepDur);
      const noteAge = localT - stepIdx * stepDur;
      const noteFreq = chord[stepIdx % chord.length];
      const harpEnv = Math.min(1, noteAge / 0.015) * Math.exp(-noteAge * 2.4);
      const harpTone =
        0.65 * Math.sin(2 * Math.PI * noteFreq * t) +
        0.25 * Math.sin(2 * Math.PI * noteFreq * 2 * t) * Math.exp(-noteAge * 3.5) +
        0.10 * Math.sin(2 * Math.PI * noteFreq * 3 * t) * Math.exp(-noteAge * 5.0);

      let pad = 0;
      for (let n = 0; n < 3; n++) {
        pad += Math.sin(2 * Math.PI * chord[n] * t) * 0.05 * chordEnv;
      }
      const pan = (stepIdx % 2 === 0 ? 0.62 : 0.38);
      sigL = harpTone * harpEnv * 0.28 * (1 - pan * 0.3) + pad;
      sigR = harpTone * harpEnv * 0.28 * (0.7 + pan * 0.3) + pad;
    } else if (audioMood === 'study-focus') {
      // Engine D: Warm Minimal Rhodes Electric Piano + gentle 10Hz subtle alpha pulse (NO rain)
      const alphaPulse = 0.90 + 0.10 * Math.sin(2 * Math.PI * 10.0 * t);
      for (let n = 0; n < chord.length; n++) {
        const f = chord[n];
        const noteAge = localT - n * 0.38;
        const rhodesEnv = noteAge > 0 ? Math.min(1, noteAge / 0.02) * Math.exp(-noteAge * 0.95) : 0;
        const tone = Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(2 * Math.PI * f * 2 * t);
        const amp = (0.09 * chordEnv + 0.11 * rhodesEnv) / chord.length;
        sigL += tone * amp * alphaPulse;
        sigR += Math.sin(2 * Math.PI * (f + 0.6) * t) * amp * alphaPulse;
      }
    } else {
      // Engines E/F/G: rain-piano, ocean-ambient, forest-calm
      for (let n = 0; n < chord.length; n++) {
        const f = chord[n];
        const detune = (n % 2 === 0 ? 1 : -1) * 0.0018;
        const pan = 0.35 + (n / Math.max(1, chord.length - 1)) * 0.3;
        const toneL = Math.sin(2 * Math.PI * f * (1 + detune) * t) + 0.22 * Math.sin(2 * Math.PI * f * 2 * t);
        const toneR = Math.sin(2 * Math.PI * f * (1 - detune) * t) + 0.22 * Math.sin(2 * Math.PI * f * 2 * t);
        const noteAge = localT - n * 0.45;
        const pluckEnv = noteAge > 0 ? Math.min(1, noteAge / 0.03) * Math.exp(-noteAge * 1.15) : 0;
        const amp = (0.11 * chordEnv + 0.09 * pluckEnv) / chord.length;
        sigL += toneL * amp * (1 - pan * 0.4);
        sigR += toneR * amp * (0.6 + pan * 0.4);
      }
    }

    // Add nature texture ONLY for rain / ocean / gentle forest breeze (zero rain on meditation/yoga/healing/study)
    let natureL = 0;
    let natureR = 0;
    if (audioMood === 'rain-piano' || audioMood === 'ocean-ambient' || audioMood === 'forest-calm') {
      const wL = randL();
      const wR = randR();
      b0L = 0.997 * b0L + wL * 0.029;
      b1L = 0.985 * b1L + wL * 0.032;
      b2L = 0.950 * b2L + wL * 0.048;
      const pinkL = b0L + b1L + b2L + wL * 0.018;

      b0R = 0.997 * b0R + wR * 0.029;
      b1R = 0.985 * b1R + wR * 0.032;
      b2R = 0.950 * b2R + wR * 0.048;
      const pinkR = b0R + b1R + b2R + wR * 0.018;

      let gain = 0.032;
      if (audioMood === 'rain-piano') {
        gain = 0.088 * (0.85 + 0.15 * Math.sin(2 * Math.PI * 0.07 * t));
      } else if (audioMood === 'ocean-ambient') {
        const wave = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.11 * t);
        gain = 0.025 + 0.13 * Math.pow(wave, 1.8);
      } else {
        // Gentle forest breeze swell
        gain = 0.02 + 0.025 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.06 * t));
      }
      natureL = pinkL * gain;
      natureR = pinkR * gain;
    }

    const globalFadeIn = Math.min(1, t / 0.5);
    const globalFadeOut = Math.min(1, (durationSeconds - t) / 0.8);
    const globalEnv = globalFadeIn * globalFadeOut;

    const outL = Math.max(-0.95, Math.min(0.95, (sigL + natureL) * globalEnv));
    const outR = Math.max(-0.95, Math.min(0.95, (sigR + natureR) * globalEnv));

    const offset = i * 4;
    pcm.writeInt16LE(Math.round(outL * 32767), offset);
    pcm.writeInt16LE(Math.round(outR * 32767), offset + 2);
  }

  const header = createWavHeader(pcm.length);
  await fs.writeFile(outWavPath, Buffer.concat([header, pcm]));
}

async function listAudioFiles(dir) {
  if (!fsSync.existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && ['.mp3', '.wav', '.m4a', '.aac', '.flac'].includes(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(dir, e.name));
}

async function findLocalMusicTracks(rootDir, topicFolder) {
  const baseDir = path.join(rootDir, 'assets', 'music');
  if (topicFolder) {
    const topicTracks = await listAudioFiles(path.join(baseDir, topicFolder));
    if (topicTracks.length) return topicTracks;
  }
  return listAudioFiles(baseDir);
}

/**
 * Synthesize a pure stereo rain or ocean wave nature ambience WAV (no musical notes) for layering under real music.
 */
async function synthesizePureNatureWav({ outWavPath, durationSeconds, audioMood }) {
  const totalSamples = Math.floor(durationSeconds * SAMPLE_RATE);
  const pcm = Buffer.allocUnsafe(totalSamples * CHANNELS * 2);

  let b0L = 0, b1L = 0, b2L = 0;
  let b0R = 0, b1R = 0, b2R = 0;
  let seedL = 44556677;
  let seedR = 88990011;

  const randL = () => {
    seedL = (seedL * 1664525 + 1013904223) >>> 0;
    return seedL / 2147483648 - 1.0;
  };
  const randR = () => {
    seedR = (seedR * 1664525 + 1013904223) >>> 0;
    return seedR / 2147483648 - 1.0;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const wL = randL();
    const wR = randR();
    b0L = 0.997 * b0L + wL * 0.029;
    b1L = 0.985 * b1L + wL * 0.032;
    b2L = 0.950 * b2L + wL * 0.048;
    const pinkL = b0L + b1L + b2L + wL * 0.018;

    b0R = 0.997 * b0R + wR * 0.029;
    b1R = 0.985 * b1R + wR * 0.032;
    b2R = 0.950 * b2R + wR * 0.048;
    const pinkR = b0R + b1R + b2R + wR * 0.018;

    let gain = 0.12 * (0.85 + 0.15 * Math.sin(2 * Math.PI * 0.07 * t));
    if (audioMood === 'ocean-ambient') {
      const wave = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.11 * t);
      gain = 0.035 + 0.16 * Math.pow(wave, 1.8);
    }

    const outL = Math.max(-0.95, Math.min(0.95, pinkL * gain));
    const outR = Math.max(-0.95, Math.min(0.95, pinkR * gain));
    const offset = i * 4;
    pcm.writeInt16LE(Math.round(outL * 32767), offset);
    pcm.writeInt16LE(Math.round(outR * 32767), offset + 2);
  }

  const header = createWavHeader(pcm.length);
  await fs.writeFile(outWavPath, Buffer.concat([header, pcm]));
}

export function computeShortTimingPlan(plannedDuration, voiceDurationSec, voiceStartDelaySec = 0.25) {
  const safeVoiceDur = Math.max(1, Number(voiceDurationSec || 35));
  const voiceEndSec = Number((voiceStartDelaySec + safeVoiceDur).toFixed(2));
  const durationSeconds = Math.min(58, Math.max(Number(plannedDuration || 42), Math.ceil(voiceEndSec + 2.2)));
  // Fade music ONLY after speech finishes (+ 0.35s quiet breath) so last spoken words NEVER fade or clip
  const fadeOutStart = Number(
    Math.min(durationSeconds - 0.6, Math.max(voiceEndSec + 0.35, durationSeconds - 1.5)).toFixed(2)
  );
  const fadeOutDur = Number(Math.max(0.5, durationSeconds - fadeOutStart).toFixed(2));
  return { voiceEndSec, durationSeconds, fadeOutStart, fadeOutDur };
}

/**
 * Stage 4: Claim-free YouTube Audio Library local music (or 100% original 7-engine synth) + optional Gemini Guided Voiceover.
 */
export async function runStage4Audio({
  rootDir,
  jobDir,
  seoPlan,
  excludeMusicKeys = new Set(),
  voiceMode = 'none',
  voiceName = 'Vindemiatrix',
  customLines = null,
}) {
  console.log(`\n[Stage 4] Producing 100% Content-ID-safe stereo audio (voiceMode=${voiceMode})...`);
  const { format, durationSeconds: plannedDuration, creative } = seoPlan;

  let voiceInfo = null;
  if (voiceMode === 'guided' || voiceMode === 'intro' || voiceMode === 'episode') {
    voiceInfo = await synthesizeGuidedVoice({
      jobDir,
      topic: seoPlan.topic,
      audioMood: creative.audioMood,
      durationSeconds: plannedDuration,
      voiceName,
      voiceMode,
      endingHook: ['guided', 'episode', 'intro'].includes(voiceMode) ? creative.spokenEndingHook || null : null,
      contentFormat: creative.contentFormat || seoPlan.contentFormat || null,
      episodeNumber: creative.episodeNumber || seoPlan.episodeNumber || null,
      nextTeaser: creative.nextTeaser || seoPlan.nextTeaser || null,
      customLines,
      rootDir,
      channelKey: seoPlan?.channelKey || 'ch1',
    });
  }

  let voiceEndSec = null;
  let shortTiming = null;
  if (voiceInfo && voiceMode === 'guided' && format === 'short') {
    shortTiming = computeShortTimingPlan(plannedDuration, voiceInfo.voiceDurationSec, 0.25);
    voiceEndSec = shortTiming.voiceEndSec;
  }
  const rawDuration =
    shortTiming
      ? shortTiming.durationSeconds
      : voiceInfo && voiceMode === 'episode'
      ? Math.max(plannedDuration, Math.ceil(voiceInfo.voiceDurationSec + 10))
      : plannedDuration;
  const durationSeconds = format === 'short' ? Math.min(58, rawDuration) : rawDuration;
  if (voiceInfo && format === 'short') {
    console.log(
      `[Stage 4] Short voice check: voice=${voiceInfo.voiceDurationSec}s | voiceEnd=${voiceEndSec}s | finalVideo=${durationSeconds}s | fadeOut=${shortTiming?.fadeOutStart}s`
    );
  }
  const targetTracks = format === 'long' && durationSeconds >= 300 ? 3 : 2;

  const localTracks = await findLocalMusicTracks(rootDir, creative.topicFolder);
  let tracks = [];
  let trackKeys = [];
  let fromMixkit = false;

  if (localTracks.length) {
    const freshLocal = localTracks.filter((p) => !excludeMusicKeys.has(extractAssetKey(p)));
    const pool = freshLocal.length >= 1 ? freshLocal : localTracks;
    tracks = pool.slice(0, targetTracks);
    trackKeys = tracks.map((p) => extractAssetKey(p));
  }

  // Mixkit MP3 downloads are disabled by default to protect against third-party Content ID hijacking
  if (!tracks.length && process.env.ALLOW_MIXKIT_MUSIC === 'true') {
    const mixkitTracks = await fetchMixkitMusic({
      rootDir,
      topicFolder: creative.topicFolder,
      maxTracks: targetTracks,
      excludeKeys: excludeMusicKeys,
    });
    if (mixkitTracks.length) {
      tracks = mixkitTracks.map((t) => t.path);
      trackKeys = mixkitTracks.map((t) => t.assetKey || extractAssetKey(t.path));
      fromMixkit = true;
    }
  }

  const outM4a = path.join(jobDir, 'master-audio.m4a');
  const tmpMusicBed = path.join(jobDir, 'music-bed.m4a');
  const musicTarget = voiceInfo ? tmpMusicBed : outM4a;
  const tmpWav = path.join(jobDir, 'synth-raw.wav');
  const tmpNatureWav = path.join(jobDir, 'nature-layer.wav');
  const tmpMix = path.join(jobDir, 'local-mix.m4a');

  const fadeOutStart = shortTiming
    ? shortTiming.fadeOutStart
    : Math.max(0.5, durationSeconds - Math.min(3, durationSeconds * 0.15));
  const fadeOutDur = shortTiming
    ? shortTiming.fadeOutDur
    : Math.min(3, durationSeconds * 0.15);
  const needsNatureLayer = creative.audioMood === 'rain-piano' || creative.audioMood === 'ocean-ambient';

  let sourceType;
  let sourceDetail;

  if (tracks.length >= 1) {
    const prefix = fromMixkit ? 'mixkit' : 'local';
    if (tracks.length >= 2) {
      sourceType = `${prefix}-multitrack`;
      sourceDetail = `${tracks.length} tracks (${creative.topicFolder})`;
      const picked = tracks.slice(0, 6);
      const inputs = picked.flatMap((t) => ['-i', t]);
      const fcParts = picked.map(
        (_, i) =>
          `[${i}:a]silenceremove=start_periods=1:start_threshold=-45dB,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${i}]`
      );
      let prev = 'a0';
      for (let i = 1; i < picked.length; i++) {
        const outLbl = i === picked.length - 1 ? 'amix' : `ax${i}`;
        fcParts.push(`[${prev}][a${i}]acrossfade=d=4:c1=tri:c2=tri[${outLbl}]`);
        prev = outLbl;
      }

      await execFileAsync(ffmpegPath, [
        '-y',
        ...inputs,
        '-filter_complex',
        fcParts.join(';'),
        '-map',
        '[amix]',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        tmpMix,
      ]);
    } else {
      sourceType = `${prefix}-single`;
      sourceDetail = tracks[0];
      await execFileAsync(ffmpegPath, [
        '-y',
        '-i',
        tracks[0],
        '-af',
        'silenceremove=start_periods=1:start_threshold=-45dB',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        tmpMix,
      ]);
    }

    if (needsNatureLayer) {
      const natDur = Math.min(durationSeconds, 120);
      await synthesizePureNatureWav({
        outWavPath: tmpNatureWav,
        durationSeconds: natDur,
        audioMood: creative.audioMood,
      });
      await execFileAsync(ffmpegPath, [
        '-y',
        '-stream_loop',
        '-1',
        '-i',
        tmpMix,
        '-stream_loop',
        '-1',
        '-i',
        tmpNatureWav,
        '-filter_complex',
        `[0:a]volume=0.92[m];[1:a]lowpass=f=5200,volume=0.22[n];[m][n]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart.toFixed(
          2
        )}:d=${fadeOutDur.toFixed(2)}[outa]`,
        '-map',
        '[outa]',
        '-t',
        String(durationSeconds),
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        outM4a === musicTarget ? outM4a : musicTarget,
      ]);
      await fs.rm(tmpNatureWav, { force: true });
      sourceDetail += ` + ${creative.audioMood} ambience`;
    } else {
      await execFileAsync(ffmpegPath, [
        '-y',
        '-stream_loop',
        '-1',
        '-i',
        tmpMix,
        '-t',
        String(durationSeconds),
        '-af',
        `loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart.toFixed(
          2
        )}:d=${fadeOutDur.toFixed(2)}`,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        musicTarget,
      ]);
    }
    await fs.rm(tmpMix, { force: true });
  } else {
    sourceType = 'synthesized-ambient';
    sourceDetail = creative.audioMood;
    const synthDuration = Math.min(durationSeconds, 180);
    await synthesizeAmbientWav({ outWavPath: tmpWav, durationSeconds: synthDuration, audioMood: creative.audioMood });

    const lowpassHz = creative.audioMood === 'healing-relief' ? 4200 : 7500;
    const inputArgs = durationSeconds > synthDuration ? ['-stream_loop', '-1', '-i', tmpWav] : ['-i', tmpWav];
    await execFileAsync(ffmpegPath, [
      '-y',
      ...inputArgs,
      '-t',
      String(durationSeconds),
      '-af',
      `lowpass=f=${lowpassHz},aecho=0.8:0.88:55|105:0.25|0.16,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart.toFixed(
        2
      )}:d=${fadeOutDur.toFixed(2)}`,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      musicTarget,
    ]);
    await fs.rm(tmpWav, { force: true });
  }

  if (voiceInfo) {
    sourceType = `${voiceMode === 'intro' ? 'spoken-intro' : voiceMode === 'episode' ? 'episode-narration' : 'guided-voice'}+${sourceType}`;
    sourceDetail = `${voiceInfo.voiceName} (${voiceMode}) over ${sourceDetail}`;
    const introDuckEnd = Math.max(84, Math.ceil((voiceInfo.voiceDurationSec || 80) + 4));
    const fcMix =
      voiceMode === 'episode'
        ? `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0.58[mb];[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=1500|1500,asplit=2[vsc][vmix];[mb][vsc]sidechaincompress=threshold=0.018:ratio=4.5:attack=160:release=1400[duck];[vmix]volume=1.18[v];[duck][v]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-16:TP=-1.5:LRA=10,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart.toFixed(
            2
          )}:d=${fadeOutDur.toFixed(2)}[outa]`
        : voiceMode === 'intro'
        ? `[0:a]volume=enable='between(t,0.8,${introDuckEnd})':volume=0.34:eval=frame[m];[1:a]adelay=1200|1200,volume=1.18[v];[m][v]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-16:TP=-1.5:LRA=10,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(
            2
          )}:d=${fadeOutDur.toFixed(2)}[outa]`
        : `[0:a]volume=0.26[m];[1:a]adelay=250|250,volume=1.22[v];[m][v]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-15:TP=-1.5:LRA=9,afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart.toFixed(
            2
          )}:d=${fadeOutDur.toFixed(2)}[outa]`;
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i',
      tmpMusicBed,
      '-i',
      voiceInfo.voiceWavPath,
      '-filter_complex',
      fcMix,
      '-map',
      '[outa]',
      '-t',
      String(durationSeconds),
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      outM4a,
    ]);
    await fs.rm(tmpMusicBed, { force: true });
  }

  const stat = await fs.stat(outM4a);
  const audioInfo = {
    sourceType,
    sourceDetail,
    voiceMode,
    voiceInfo,
    voiceEndSec,
    trackKeys,
    durationSeconds,
    effectiveDuration: durationSeconds,
    outputPath: outM4a,
    bytes: stat.size,
    generatedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '04-audio.json'), JSON.stringify(audioInfo, null, 2) + '\n', 'utf8');
  console.log(`[Stage 4] Audio mastered (${sourceType} -> ${sourceDetail}, ${(stat.size / 1024).toFixed(1)} KB)`);
  return audioInfo;
}
