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
    /\b(betrayal|betrayed|cheated|cheating|unfaithful|infidelity|heartbreak|heartbroken|broken heart|husband|marriage|divorce|divorced|lonely|grief|crying|let go|self worth|abandoned|emotional pain|women|girls|wife|overthinking|mental stress|exhausted|tired|burnout|anxiety|heavy heart|unseen|unappreciated|broken trust|healing)\b/.test(
      t
    )
  ) {
    return 'heartbreak-support';
  }
  return 'meditation';
}

const FALLBACK_HEARTBREAK_SCRIPTS = [
  [
    'Hey, pause everything for one quiet minute and stay right here with me.',
    'If someone you gave your whole heart to cheated on you and broke your trust, I know how deeply your chest hurts tonight.',
    'You showed up with real love and honesty, and his betrayal was never a mistake you made.',
    'When a good woman carries that kind of silent pain all day, it wears down her mind and leaves her exhausted.',
    'Take one slow breath in with me right now, and drop your shoulders as you breathe out.',
    'You are not broken, you are simply tired from holding too much alone for too long.',
    'Step by step, your peace and your smile will come back stronger than before.',
    'If you are carrying something heavy in silence tonight, leave even one quiet word below so you do not hold it alone, and stay close for tomorrow.',
  ],
  [
    'Girl, if you are lying awake after divorce or separation feeling completely alone, listen closely to my voice.',
    'Starting over when you imagined a whole lifetime with someone takes a quiet courage most people never see.',
    'It is okay if some days feel heavy and your mind keeps replaying every old promise and goodbye.',
    'Let yourself put down the blame tonight, because wanting loyalty and respect was never asking for too much.',
    'Place one hand over your heart and take a slow, gentle breath in, then let it out softly.',
    'Nothing inside you died with that chapter, your warmth and your kindness are still completely yours.',
    'Better, calmer mornings are already waiting ahead of you, even if you cannot see them yet.',
    'Keep this tucked in your liked videos for lonely nights, and know I am right here with you through every quiet evening.',
  ],
  [
    'Hey, slow down for just a moment if your mind will not stop overthinking tonight.',
    'I know what it feels like to smile all day while your head is exhausted from silent worries and stress.',
    'You do not have to figure out your whole future at two in the morning.',
    'Every heavy conversation, every betrayal, every tired feeling can wait outside this room while you breathe.',
    'Inhale slowly through your nose, hold it gently, and release the tension sitting inside your jaw and shoulders.',
    'You have already survived every hard day that once felt impossible, and you are stronger than this tired night.',
    'Be soft with yourself tonight, because you deserve peace just as much as everyone you care for.',
    'Stay close with me so whenever life feels loud again, my voice is already waiting right here to breathe with you.',
  ],
  [
    'If you are tired from life, tired of being strong for everyone, and tired of hiding tears, stay right here.',
    'Nobody checks on the woman who always keeps the house together while her own heart is quietly falling apart.',
    'Whether it was a broken marriage, constant mental stress, or loving someone who never valued you, your pain is real.',
    'For the next few seconds, stop trying to be brave and just let yourself feel safe and calm.',
    'Take one deep breath in, and let every ounce of heaviness drift away on the exhale.',
    'Even on your lowest nights, your faithful heart is still rare and worth protecting.',
    'Tomorrow only asks for one small step forward, not perfection.',
    'I am right here with you tonight. Let me know how your heart is doing if sharing helps lighten it, then rest easy.',
  ],
  [
    'To every woman who feels unseen and unappreciated in her own home tonight, please hear me softly.',
    'Loving deeply and staying loyal when someone chooses lies or distance is one of the loneliest pains there is.',
    'You never deserved to question your own worth just because someone forgot how to care for you.',
    'Take a slow breath with me right now, and let your eyes soften for a minute.',
    'His choices only ever showed who he was willing to be, never how much love you deserve.',
    'Your tears are not weakness, they are proof that your heart loved sincerely and honestly.',
    'Hold your head gently up, because healing begins the moment you stop carrying blame that was never yours.',
    'Keep this calm corner nearby whenever you need a warm friend beside you, you never have to walk alone.',
  ],
  [
    'Do not rush past this if betrayal trauma still hits your chest when the room goes quiet.',
    'Some nights the memories come back without warning and make your whole body feel tense and tired.',
    'Sit back, unclench your hands, and let my voice keep you company right now.',
    'What happened to you was unfair, yet it did not erase your dignity, your softness, or your future.',
    'Breathe in calm and steady, and breathe out the ache you carried all day.',
    'You are allowed to heal slowly, one quiet evening and one honest breath at a time.',
    'Brighter, safer peace is slowly making its way back into your life.',
    'Hold onto this quiet moment in your favorites whenever your mind gets heavy. Just breathe and let yourself rest.',
  ],
];

const FALLBACK_MEDITATION_SCRIPTS = {
  'rain-piano': [
    'Stop scrolling for twenty calm seconds and close your eyes with me.',
    'Drop your shoulders and take one slow, deep breath into your chest.',
    'You do not have to carry today any longer, just rest in this quiet rain.',
    'Drop a moon or heart below if this helped your mind slow down.',
  ],
  'healing-relief': [
    'Pause right where you are and unclench your jaw slowly.',
    'Breathe in softly, and let every heavy thought leave as you exhale.',
    'Nothing needs to be fixed in this moment, just let yourself rest.',
    'Comment calm below if you needed this gentle break tonight.',
  ],
  focus: [
    'Take one quiet breath right now to reset your busy mind.',
    'You do not have to finish everything at once, pick just one small step.',
    'Let the noise fade behind the rain so your mind feels clear and steady.',
    'Drop a checkmark below when you are ready to focus.',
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

export async function generateGuidedScript({ topic, audioMood, durationSeconds = 48, endingHook = null }) {
  const scriptStyle = detectScriptStyle(topic);
  const isCompactShort = durationSeconds <= 35;
  const isDeepShort = durationSeconds >= 40 && durationSeconds <= 60;
  const targetLines = isCompactShort ? 4 : isDeepShort ? 8 : Math.max(6, Math.min(9, Math.round(durationSeconds / 5.5)));
  const cleanEndingHook = endingHook ? sanitizeSpokenLine(endingHook) : '';

  const applyEndingHook = (lines) => {
    const out = lines.map(sanitizeSpokenLine).filter(Boolean);
    if (!out.length) return out;
    if (cleanEndingHook) {
      out[out.length - 1] = cleanEndingHook;
    } else if (out.length >= 2 && !/(here with you|not alone|come back|rest)/i.test(out[out.length - 1])) {
      out[out.length - 1] = 'You do not have to carry tonight alone. Come back here anytime your heart feels heavy, and I will sit right here with you.';
    }
    return out;
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const finalLineDirective = cleanEndingHook
      ? `Final Line = use this exact closing line verbatim: "${cleanEndingHook}"`
      : `Final Line = a heartfelt, INDIRECT engagement hook disguised as genuine care (e.g. "Keep this tucked in your liked videos for heavy nights, leave even one quiet word below so you do not carry it alone, and stay close so my voice is waiting tomorrow." NEVER say "hit subscribe", "smash like", or sound transactional.)`;

    const prompt =
      scriptStyle === 'heartbreak-support'
        ? [
            `Write a deeply human, intimate 1-on-1 spoken healing script speaking directly to a woman like a caring close friend sitting right beside her.`,
            `Topic context: "${topic}".`,
            `Length: STRICTLY ${targetLines} natural spoken lines (${isCompactShort ? '38 to 54 words TOTAL across all 4 lines so it reads in 18 to 24 seconds' : isDeepShort ? '92 to 120 words TOTAL across all 8 lines so it reads warmly and unhurriedly in 42 to 48 seconds' : `reads in about ${Math.max(22, durationSeconds - 4)} seconds`}).`,
            `Emotional Arc:`,
            `- Opening lines: Warm, gentle scroll-stopping direct address ("Hey, pause with me for a minute...") talking straight to her hidden heaviness.`,
            `- Middle lines: Directly name and validate what happened to her (cheated by husband, divorce grief, betrayal, 2 AM overthinking, mental stress, or feeling exhausted from carrying life alone). Make her feel deeply understood, never judged.`,
            `- Relaxation & motivation lines: Guide one slow calming breath (drop shoulders, unclench jaw), reassure her of her dignity and quiet strength, and make her feel "I am right here with you."`,
            `- ${finalLineDirective}`,
            `Strict Rules: Focus on GENUINE HEALING, RELAXING, AND HOPE, NOT pushing likes/comments/subscribes. NO preaching, NO blame on her, NO anger, NO revenge, NO self-harm imagery, NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO AI buzzwords (sanctuary, tapestry, journey, soundscape, unhurried, crafted to, melt away, tranquil).`,
            `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
          ].join('\n')
        : [
            `Write a warm, deeply human close-mic spoken relaxation script talking directly to one listener like a caring friend beside them.`,
            `Topic: "${topic}" | Mood: "${audioMood}".`,
            `Length: STRICTLY ${targetLines} short conversational lines (${isCompactShort ? '36 to 52 words TOTAL' : isDeepShort ? '90 to 116 words TOTAL so it reads warmly in 42 to 48 seconds' : `reads in about ${Math.max(22, durationSeconds - 4)} seconds`}).`,
            `Structure: Opening = gentle direct hook ("Hey, pause with me for a moment..."). Middle = slow breathing cue + calm emotional reassurance and relaxation. ${finalLineDirective}`,
            `Rules: Focus on genuine relaxation and comfort, NOT pushy engagement begging. NO ellipses (...), NO em-dashes, NO en-dashes, NO robotic intros ("Welcome"), NO AI cliches (sanctuary, soundscape, tranquil, melt away, journey, unhurried, crafted to).`,
            `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
          ].join('\n');

    const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.78,
                responseMimeType: 'application/json',
              },
            }),
            signal: AbortSignal.timeout(15000),
          }
        );

        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const rawText = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed?.lines) && parsed.lines.length >= 3) {
          const clean = applyEndingHook(parsed.lines.slice(0, 9));
          if (clean.length >= 3) {
            return { scriptStyle, lines: clean };
          }
        }
      } catch {
        // try next Gemini model cleanly
      }
    }
  }

  if (scriptStyle === 'heartbreak-support') {
    const pick =
      FALLBACK_HEARTBREAK_SCRIPTS[Math.floor(Math.random() * FALLBACK_HEARTBREAK_SCRIPTS.length)];
    return { scriptStyle, lines: applyEndingHook(pick.slice(0, targetLines)) };
  }

  const moodKey = FALLBACK_MEDITATION_SCRIPTS[audioMood] ? audioMood : 'rain-piano';
  return { scriptStyle, lines: applyEndingHook(FALLBACK_MEDITATION_SCRIPTS[moodKey].slice(0, targetLines)) };
}

const FALLBACK_LONG_INTRO_SCRIPTS = [
  [
    'Hey, sit back and take a slow, quiet breath with me tonight.',
    'I am right here with you, away from all the noise and heavy expectations of today.',
    'If your heart hurts from broken trust, divorce grief, or someone who failed to value you, you can put that weight down here.',
    'If your mind has been racing with overthinking and mental stress, nothing needs to be solved tonight.',
    'Breathe in softly, let your shoulders fall away from your ears, and unclench your jaw as you exhale.',
    'You gave so much of yourself with sincere love, and tonight your only job is simply to rest and heal.',
    'Keep this tucked in your liked videos for sleepless nights, and stay close with us whenever your heart needs quiet company.',
    'Close your eyes gently now, and let the soft rain and piano carry you into deep, peaceful sleep.',
  ],
  [
    'Pause for a quiet minute, girl, and let yourself finally exhale.',
    'I know how exhausting it feels to stay strong for everyone all day while your own chest feels heavy inside.',
    'Whether betrayal, loneliness, or constant stress kept you awake lately, you do not have to carry it alone tonight.',
    'Let every replay of old conversations fade softly behind the sound of steady evening rain.',
    'Take one slow breath into your chest, hold it gently, and breathe out all the tightness in your body.',
    'Your kindness was never a mistake, and better, calmer mornings are slowly making their way back to you.',
    'Stay close anytime your heart needs a gentle friend beside it, and leave a quiet word below if sharing helps lighten tonight.',
    'Rest your head back now and let the warm piano keep you company through the night.',
  ],
];

/**
 * Generates an intimate 8-line (~75-95s) spoken presence opening for long-form healing sleep sessions.
 */
export async function generateLongIntroScript({ topic, audioMood }) {
  const scriptStyle = detectScriptStyle(topic);
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const prompt = [
      'Write a deeply soothing, intimate 8-line spoken opening for a 1-hour healing sleep and soft rain piano YouTube video.',
      'Speak directly 1-on-1 to a tired, hurting woman like a caring close friend sitting right beside her ("I am right here with you").',
      `Topic: "${topic}" | Mood: "${audioMood}"`,
      'Length: Strictly 8 calm conversational sentences (~125 to 155 words total so it reads softly in 75 to 95 seconds).',
      'Flow: Lines 1-2 open with warm direct presence. Lines 3-4 validate betrayal, divorce grief, overthinking, mental stress, or exhaustion. Lines 5-6 guide two slow calming breaths and remind her of her dignity and quiet strength. Line 7 weaves a soft, INDIRECT invitation to keep this tucked in her liked videos, share one word if holding pain, or stay close for tomorrow (NEVER pushy or transactional). Line 8 transitions peacefully into uninterrupted rain and piano for deep sleep.',
      'Strict Rules: NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO robotic buzzwords (sanctuary, soundscape, nervous system, crafted to, melt away, tranquil, tapestry, unhurried).',
      'Return STRICT JSON only: {"lines": ["line 1", "line 2", "line 3", "line 4", "line 5", "line 6", "line 7", "line 8"]}',
    ].join('\n');

    const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.76, responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const raw = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.lines) && parsed.lines.length >= 6) {
          const clean = parsed.lines.map(sanitizeSpokenLine).filter(Boolean).slice(0, 9);
          if (clean.length >= 6) return { scriptStyle, lines: clean };
        }
      } catch {
        // try next model cleanly
      }
    }
  }
  const pick = FALLBACK_LONG_INTRO_SCRIPTS[Math.floor(Math.random() * FALLBACK_LONG_INTRO_SCRIPTS.length)];
  return { scriptStyle, lines: pick.map(sanitizeSpokenLine) };
}

async function masterCloseMicVoice({ inputPath, inputArgs = [], outputWavPath, targetMaxSec = null }) {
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

  if (targetMaxSec && targetMaxSec <= 58) {
    const rawBuf = await fs.readFile(outputWavPath);
    const durSec = getWavDurationSec(rawBuf);
    if (durSec && durSec > targetMaxSec) {
      const tempo = Math.max(1.03, Math.min(1.12, Number((durSec / targetMaxSec).toFixed(3))));
      const tmpWav = `${outputWavPath}.tempo.wav`;
      await execFileAsync(ffmpegStatic, [
        '-y',
        '-i',
        outputWavPath,
        '-af',
        `atempo=${tempo}`,
        '-c:a',
        'pcm_s16le',
        '-ar',
        '48000',
        tmpWav,
      ]);
      await fs.rename(tmpWav, outputWavPath);
    }
  }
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
          'Speak slowly, warmly, intimately, and tenderly right beside the microphone like a loving close friend comforting a hurting woman late at night.',
          'Hold a sincere, deeply empathetic, reassuring human tone at an unhurried, calming breathing pace so every word feels personal, safe, and healing.',
          'Read ONLY these exact words with zero commentary:\n\n' + fullScript,
        ].join(' ')
      : [
          'Speak slowly, warmly, gently, and naturally close to the microphone in an unhurried, deeply reassuring late-night human tone with soft natural breaths.',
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
  durationSeconds = 48,
  voiceName = 'Sulafat',
  voiceMode = 'guided',
  endingHook = null,
}) {
  const chosenVoice = VOICE_PROFILES[voiceName] ? voiceName : 'Sulafat';
  const voiceProfile = VOICE_PROFILES[chosenVoice];

  const { scriptStyle, lines } =
    voiceMode === 'intro'
      ? await generateLongIntroScript({ topic, audioMood })
      : await generateGuidedScript({
          topic,
          audioMood,
          durationSeconds,
          endingHook,
        });

  const fullScript = lines.join(' ');
  const targetMaxSec =
    voiceMode === 'intro' ? 115 : durationSeconds <= 58 ? Math.max(22, durationSeconds - 2) : null;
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
          targetMaxSec,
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
      targetMaxSec,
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
