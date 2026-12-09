/**
 * Guided Human Voice Engine (Gemini 2.5 Flash Native TTS + Optional ElevenLabs + Warm Close-Mic EQ)
 * Produces genuinely human, intimate, emotionally resonant spoken words for relaxation and comfort Shorts.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);

export const VOICE_PROFILES = {
  Sulafat: {
    gender: 'female',
    description: 'Warm, deep, deeply empathetic sister-to-sister female voice (best for heartbreak comfort)',
  },
  Achernar: {
    gender: 'female',
    description: 'Whisper-soft, intimate late-night calm female voice (best for quiet tears & sleep)',
  },
  Aoede: {
    gender: 'female',
    description: 'Gentle, tender, soothing reassuring female voice',
  },
  Vindemiatrix: {
    gender: 'female',
    description: 'Soft, calm, unhurried breath-paced female voice',
  },
  Enceladus: {
    gender: 'male',
    description: 'Low, soft, calm late-night reassuring male voice',
  },
};

export function detectScriptStyle(topic = '') {
  const t = String(topic || '').toLowerCase();
  if (
    /\b(betrayal|betrayed|cheated|cheating|unfaithful|infidelity|heartbreak|heartbroken|broken heart|husband|marriage|divorce|lonely|grief|crying|let go|self worth|abandoned|emotional pain|women|girls|wife)\b/.test(
      t
    )
  ) {
    return 'heartbreak-support';
  }
  return 'meditation';
}

const FALLBACK_HEARTBREAK_SCRIPTS = [
  [
    'Pause right here for a second.',
    'If you gave someone your whole heart, and he still chose to break it...',
    'hear me tonight. That betrayal was never about what you lacked.',
    'You were loyal. You showed up with real love.',
    'His choice says everything about his character, and nothing about your worth.',
    'Let tonight be gentle with you. You are still whole, and you are enough.',
  ],
  [
    'Take one quiet breath, girl.',
    'If you have been crying in silence because the person you trusted hurt you...',
    'stop blaming yourself for someone else\'s careless hands.',
    'Loving deeply was never your mistake.',
    'You deserved honesty, safety, and softness every single day.',
    'Wipe your eyes slowly. Better days are still waiting for you.',
  ],
  [
    'Stay with me for thirty seconds tonight.',
    'When someone you married makes you feel unseen or replaced...',
    'it leaves an ache no one else can hear.',
    'Please remember that someone failing to value a diamond does not make it stone.',
    'Be soft with your own heart right now.',
    'You are worthy of gentle, faithful love.',
  ],
];

const FALLBACK_MEDITATION_SCRIPTS = {
  'rain-piano': [
    'Close your eyes for just a moment.',
    'Let the weight drop from your shoulders.',
    'Breathe in slowly... for four calm seconds.',
    'And let every heavy thought leave with your breath.',
    'Tonight, nothing needs to be fixed right now.',
    'Just rest in this quiet rain.',
  ],
  'healing-relief': [
    'Pause right where you are.',
    'Unclench your jaw, and soften your hands.',
    'Take a slow, deep breath into your chest.',
    'As you breathe out, let your shoulders fall.',
    'You do not have to carry today any longer.',
    'Let yourself rest right here.',
  ],
  focus: [
    'Take one quiet breath to reset your mind.',
    'You do not have to finish everything at once.',
    'Pick just one small thing in front of you.',
    'Let the noise fade behind your focus.',
    'Steady breath, clear mind.',
    'You are ready to begin.',
  ],
};

function sanitizeSpokenLine(line) {
  return String(line || '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/["`*#_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getWavDurationSec(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 44) return null;
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
    let offset = 12;
    let byteRate = 0;
    let dataSize = 0;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString('ascii', offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === 'fmt ' && offset + 8 + 12 <= buf.length) {
        byteRate = buf.readUInt32LE(offset + 16);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (byteRate > 0 && dataSize > 0) {
      return Number((dataSize / byteRate).toFixed(2));
    }
  } catch {
    // ignore header parse errors
  }
  return null;
}

export async function generateGuidedScript({ topic, audioMood, durationSeconds = 30 }) {
  const scriptStyle = detectScriptStyle(topic);
  const targetLines = Math.max(4, Math.min(7, Math.round(durationSeconds / 5.5)));

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const prompt =
      scriptStyle === 'heartbreak-support'
        ? [
            `Write a deeply human, tear-touching spoken comfort script in 2nd person ("you", "girl") for a woman whose heart was broken by betrayal or a cheating husband.`,
            `Topic context: "${topic}".`,
            `Length: ${targetLines} short natural spoken lines that read aloud comfortably in about ${Math.max(18, durationSeconds - 5)} seconds with unhurried pauses.`,
            `Voice & emotional tone: Imagine sitting beside a dear friend late at night while rain taps on the window. Speak directly to her pain gently, validate her loyalty and grief, remind her that someone else's betrayal reflects them not her worth, and leave her feeling seen, held, and valued.`,
            `Rules: NO preaching, NO blame on her, NO anger, NO revenge, NO self-harm imagery, NO medical claims, NO em-dashes, NO en-dashes, NO AI buzzwords like sanctuary, tapestry, journey, soundscape, unleash, radiate.`,
            `Use everyday heartfelt words and natural ellipses (...) for soft emotional pauses.`,
            `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
          ].join('\n')
        : [
            `Write a warm, deeply human close-mic spoken reflection script for a calming YouTube Short.`,
            `Topic: "${topic}" | Mood: "${audioMood}".`,
            `Length: ${targetLines} short conversational lines that take about ${Math.max(18, durationSeconds - 5)} seconds to speak slowly.`,
            `Tone: Like a caring close friend whispering beside a warm lamp at night.`,
            `Rules: NO em-dashes, NO en-dashes, NO robotic intros ("Welcome to this video"), NO AI cliches (sanctuary, soundscape, tranquil, melt away, journey). Use simple, grounded, human phrasing and natural "..." pauses.`,
            `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
          ].join('\n');

    try {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.75,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed?.lines) && parsed.lines.length >= 3) {
          const clean = parsed.lines.map(sanitizeSpokenLine).filter(Boolean).slice(0, 7);
          if (clean.length >= 3) {
            return { scriptStyle, lines: clean };
          }
        }
      }
    } catch {
      // fall through to curated fallback scripts
    }
  }

  if (scriptStyle === 'heartbreak-support') {
    const pick =
      FALLBACK_HEARTBREAK_SCRIPTS[Math.floor(Math.random() * FALLBACK_HEARTBREAK_SCRIPTS.length)];
    return { scriptStyle, lines: pick.slice(0, targetLines) };
  }

  const moodKey = FALLBACK_MEDITATION_SCRIPTS[audioMood] ? audioMood : 'rain-piano';
  return { scriptStyle, lines: FALLBACK_MEDITATION_SCRIPTS[moodKey].slice(0, targetLines) };
}

async function masterCloseMicVoice({ inputPath, inputArgs = [], outputWavPath }) {
  // Warm close-mic bedroom studio EQ: gentle 180Hz chest warmth, tame harsh 3.2kHz sibilance,
  // soft dynamic compression, zero metallic echo, broadcast loudness at -16 LUFS.
  const filterChain = [
    'highpass=f=75',
    'equalizer=f=180:width_type=o:width=1.2:g=2.5',
    'equalizer=f=3200:width_type=o:width=1.4:g=-1.5',
    'lowpass=f=9800',
    'acompressor=threshold=-20dB:ratio=2.2:attack=20:release=220',
    'aresample=48000',
    'pan=stereo|c0=c0|c1=c0',
    'loudnorm=I=-16:TP=-1.5:LRA=10',
  ].join(',');

  await execFileAsync(ffmpegStatic, [
    '-y',
    ...inputArgs,
    '-i',
    inputPath,
    '-af',
    filterChain,
    '-c:a',
    'pcm_s16le',
    '-ar',
    '48000',
    outputWavPath,
  ]);
}

async function synthesizeWithElevenLabs({ text, rawMp3Path }) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return null;

  const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': apiKey,
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: {
        stability: 0.38,
        similarity_boost: 0.78,
        style: 0.35,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`ElevenLabs HTTP ${res.status}`);
  }
  const arrBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrBuf);
  if (buf.length < 2000) {
    throw new Error('ElevenLabs returned empty audio buffer');
  }
  await fs.writeFile(rawMp3Path, buf);
  return { provider: 'elevenlabs (eleven_multilingual_v2)', voiceId };
}

async function synthesizeWithGeminiTts({ fullScript, scriptStyle, voiceName, rawPcmPath }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY missing');
  }

  const directionPrompt =
    scriptStyle === 'heartbreak-support'
      ? [
          'Speak slowly, warmly, and very softly right beside the microphone like a loving close sister comforting a woman late at night.',
          'Hold a tender, compassionate, tear-comforting tone with natural gentle breaths and slight emotional pauses at every ellipsis and period.',
          'Read ONLY these exact words with zero commentary:\n\n' + fullScript,
        ].join(' ')
      : [
          'Speak slowly, warmly, and gently close to the microphone in an unhurried, reassuring late-night human tone with soft pauses at ellipses and periods.',
          'Read ONLY these exact words with zero commentary:\n\n' + fullScript,
        ].join(' ');

  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: directionPrompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const inlineData = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inlineData?.data) {
    throw new Error('Gemini TTS response missing audio inlineData');
  }

  const pcmBuf = Buffer.from(inlineData.data, 'base64');
  await fs.writeFile(rawPcmPath, pcmBuf);

  const mimeMatch = String(inlineData.mimeType || '').match(/rate=(\d+)/i);
  const sampleRate = mimeMatch ? Number(mimeMatch[1]) : 24000;
  return {
    provider: 'gemini-2.5-flash-preview-tts',
    sampleRate,
  };
}

export async function synthesizeGuidedVoice({
  jobDir,
  topic,
  audioMood,
  durationSeconds = 30,
  voiceName = 'Sulafat',
}) {
  const chosenVoice = VOICE_PROFILES[voiceName] ? voiceName : 'Sulafat';
  const voiceProfile = VOICE_PROFILES[chosenVoice];

  const { scriptStyle, lines } = await generateGuidedScript({
    topic,
    audioMood,
    durationSeconds,
  });

  const fullScript = lines.join(' ... ');
  const voiceWavPath = path.join(jobDir, 'voice-warm.wav');
  const rawMp3Path = path.join(jobDir, 'voice-raw.mp3');
  const rawPcmPath = path.join(jobDir, 'voice-raw.pcm');

  let provider = 'gemini-2.5-flash-preview-tts';
  let usedElevenLabs = false;

  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const el = await synthesizeWithElevenLabs({ text: fullScript, rawMp3Path });
      if (el) {
        await masterCloseMicVoice({
          inputPath: rawMp3Path,
          outputWavPath: voiceWavPath,
        });
        provider = el.provider;
        usedElevenLabs = true;
      }
    } catch (err) {
      console.warn(`[Voice Engine] ElevenLabs failed (${err.message}); falling back to Gemini TTS`);
    }
  }

  if (!usedElevenLabs) {
    const gem = await synthesizeWithGeminiTts({
      fullScript,
      scriptStyle,
      voiceName: chosenVoice,
      rawPcmPath,
    });
    provider = gem.provider;
    await masterCloseMicVoice({
      inputPath: rawPcmPath,
      inputArgs: ['-f', 's16le', '-ar', String(gem.sampleRate), '-ac', '1'],
      outputWavPath: voiceWavPath,
    });
  }

  const wavBuf = await fs.readFile(voiceWavPath);
  const parsedSec = getWavDurationSec(wavBuf);
  const fallbackSec = Number((fullScript.split(/\s+/).length / 2.2).toFixed(2));
  const voiceDurationSec = parsedSec && parsedSec > 1 ? parsedSec : fallbackSec;

  const meta = {
    provider,
    voiceName: chosenVoice,
    voiceDescription: voiceProfile.description,
    scriptStyle,
    lines,
    fullScript,
    voiceWavPath,
    voiceDurationSec,
    generatedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '04-voice.json'), JSON.stringify(meta, null, 2), 'utf8');
  return meta;
}
