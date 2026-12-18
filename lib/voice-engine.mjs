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
    'If he broke your trust and left you crying alone, stop scrolling for twenty seconds.',
    'You showed up with real love and real loyalty, and his betrayal was never your fault.',
    'Someone failing to protect a good woman never lowers your worth.',
    'Drop a heart below, and subscribe so you never feel alone on heavy nights.',
  ],
  [
    'If someone you married made you feel unseen or replaced, please hear this softly.',
    'Loving deeply was never your mistake, and you did not deserve the pain he gave you.',
    'Your faithful heart is rare, and you are still more than enough.',
    'Type I am enough below, and tap subscribe for daily healing words.',
  ],
  [
    'Pause right here girl, and take one quiet breath with me.',
    'What he chose to break says everything about his character, and nothing about your worth.',
    'Be gentle with yourself tonight because better days are still ahead of you.',
    'Write I choose peace in the comments, and subscribe for soft comfort every night.',
  ],
  [
    'If you are lying awake replaying promises he did not keep, listen closely.',
    'You gave real devotion to someone too careless to honor what he held.',
    'Hold onto your dignity tonight because his dishonesty only exposed him, never you.',
    'Tap like if your heart needed this, and subscribe so I can sit beside you tomorrow.',
  ],
  [
    'To every faithful wife silently crying behind locked doors tonight, breathe with me.',
    'A loyal heart never begs for basic respect twice once your eyes open.',
    'Your tears are not weakness, they are proof that you loved honestly.',
    'Comment I deserve loyalty below, and subscribe to heal one evening at a time.',
  ],
  [
    'Do not scroll past this if betrayal left you questioning everything good inside you.',
    'Nothing lacking in you caused another grown person to cross the line.',
    'Let yourself rest from carrying blame that was never yours to hold.',
    'Leave a heart below, and hit subscribe for gentle encouragement every single day.',
  ],
  [
    'Stop for just twenty quiet seconds if your chest still aches from broken vows.',
    'You trusted wholeheartedly because your heart is honest, never blame yourself for that.',
    'Slowly, step by step, your peace is returning back into your own hands.',
    'Type Healing tonight in the comments, and tap subscribe for gentle comfort tomorrow.',
  ],
  [
    'Girl, if tonight feels unbearably quiet after learning the truth, stay right here.',
    'Real love builds safety, and walking toward peace does not mean you failed.',
    'Speak kindly to yourself tonight because you still carry a priceless heart.',
    'Reply Me if you needed these words, and subscribe for warm nightly comfort.',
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

export async function generateGuidedScript({ topic, audioMood, durationSeconds = 24, endingHook = null }) {
  const scriptStyle = detectScriptStyle(topic);
  const isCompactShort = durationSeconds <= 35;
  const targetLines = isCompactShort ? 4 : Math.max(4, Math.min(7, Math.round(durationSeconds / 5.5)));
  const cleanEndingHook = endingHook ? sanitizeSpokenLine(endingHook) : '';

  const applyEndingHook = (lines) => {
    const out = lines.map(sanitizeSpokenLine).filter(Boolean);
    if (!out.length) return out;
    if (cleanEndingHook) {
      out[out.length - 1] = cleanEndingHook;
    } else if (!/subscribe/i.test(out[out.length - 1])) {
      out[out.length - 1] = sanitizeSpokenLine(`${out[out.length - 1].replace(/[.!?]+$/, '')}, and subscribe for daily comfort.`);
    }
    return out;
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const finalLineDirective = cleanEndingHook
      ? `Final Line = use this exact closing line verbatim: "${cleanEndingHook}"`
      : `Final Line = warm Subscribe + comment prompt like "Drop a heart below, and subscribe for daily comfort."`;

    const prompt =
      scriptStyle === 'heartbreak-support'
        ? [
            `Write a deeply human, tear-touching 2nd-person spoken comfort script ("you", "girl") for a woman hurt by betrayal or a cheating husband.`,
            `Topic context: "${topic}".`,
            `Length: STRICTLY ${targetLines} short natural spoken lines (${isCompactShort ? '38 to 54 words TOTAL across all 4 lines so it reads naturally in 18 to 24 seconds' : `reads in about ${Math.max(18, durationSeconds - 4)} seconds`}).`,
            `Structure: Line 1 = immediate 0-second scroll-stopping emotional hook speaking right to her pain. Lines 2-3 = tender validation + reminder that betrayal reflects him, never her worth. ${finalLineDirective}`,
            `Rules: NO preaching, NO blame on her, NO anger, NO revenge, NO self-harm imagery, NO medical claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO AI buzzwords (sanctuary, tapestry, journey, soundscape, unhurried).`,
            `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
          ].join('\n')
        : [
            `Write a warm, deeply human close-mic spoken reflection script for a calming YouTube Short.`,
            `Topic: "${topic}" | Mood: "${audioMood}".`,
            `Length: STRICTLY ${targetLines} short conversational lines (${isCompactShort ? '36 to 52 words TOTAL across all 4 lines so it finishes cleanly in 18 to 24 seconds' : `reads in about ${Math.max(18, durationSeconds - 4)} seconds`}).`,
            `Structure: Line 1 = immediate hook ("Stop scrolling..."). Lines 2-3 = grounding calm reassurance. ${finalLineDirective}`,
            `Rules: NO ellipses (...), NO em-dashes, NO en-dashes, NO robotic intros ("Welcome"), NO AI cliches (sanctuary, soundscape, tranquil, melt away, journey, unhurried).`,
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
          const clean = applyEndingHook(parsed.lines.slice(0, 7));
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
    'Take a slow, quiet breath and let your shoulders fall away from your ears tonight.',
    'If your mind has been replaying heavy conversations or broken trust all day, you can put that weight down here.',
    'Nothing needs to be solved while this soft rain plays beside you.',
    'Let the gentle piano carry your thoughts into deeper, safer rest step by step.',
    'Before you close your eyes, tap subscribe so this quiet space stays ready for tomorrow night too.',
    'Now breathe out slowly, rest your head back, and let the calm evening carry you to sleep.',
  ],
  [
    'Welcome into a quiet corner away from all the noise of today.',
    'You carried enough on your own, and for the next thirty minutes, nobody is asking anything from you.',
    'Listen to the steady rain on the glass and let your chest soften with every slow exhale.',
    'Even when trust has been hurt or your heart feels tired, gentle peace still belongs to you tonight.',
    'Tap Like or leave your city below if this helps you unwind, and subscribe for fresh healing nights.',
    'Close your eyes softly now and let the piano guide you into unbroken sleep.',
  ],
  [
    'Stop fighting your thoughts for a moment and just settle comfortably into your pillow.',
    'Whenever nights feel lonely or your mind will not slow down, soft rhythm helps your breathing steady itself.',
    'Each drop of rain outside is a quiet reminder that heavy chapters eventually soften and pass.',
    'You showed up with a sincere heart, and tonight your only job is simply to rest.',
    'Hit subscribe whenever you need steady comfort, and let us know what time you are resting in the comments.',
    'Enjoy thirty peaceful minutes ahead, breathing easy until morning arrives.',
  ],
];

/**
 * Generates an intimate 6-line (~55-75s) spoken opening introduction for long-form sleep & healing sessions.
 */
export async function generateLongIntroScript({ topic, audioMood }) {
  const scriptStyle = detectScriptStyle(topic);
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const prompt = [
      'Write a deeply soothing, intimate 6-line spoken opening introduction for a 30-minute healing sleep & soft rain piano YouTube video.',
      `Topic: "${topic}" | Mood: "${audioMood}"`,
      'Length: Strictly 6 short calm spoken sentences (~95 to 125 words total so it takes 50 to 70 seconds slowly spoken).',
      'Flow: Lines 1-4 help the listener relax their shoulders, let go of overthinking, emotional hurt, or loneliness. Line 5 softly invites them to subscribe and drop their city or a heart below. Line 6 gently transitions them into uninterrupted rain and piano music for sleep.',
      'Strict Rules: NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO robotic buzzwords (sanctuary, soundscape, nervous system, crafted to, melt away, tranquil, tapestry).',
      'Return STRICT JSON only: {"lines": ["line 1", "line 2", "line 3", "line 4", "line 5", "line 6"]}',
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
              generationConfig: { temperature: 0.75, responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const raw = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.lines) && parsed.lines.length >= 4) {
          const clean = parsed.lines.map(sanitizeSpokenLine).filter(Boolean).slice(0, 7);
          if (clean.length >= 4) return { scriptStyle, lines: clean };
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

  if (targetMaxSec && targetMaxSec <= 35) {
    const rawBuf = await fs.readFile(outputWavPath);
    const durSec = getWavDurationSec(rawBuf);
    if (durSec && durSec > targetMaxSec) {
      const tempo = Math.max(1.04, Math.min(1.22, Number((durSec / targetMaxSec).toFixed(3))));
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
          'Speak warmly, intimately, and tenderly right beside the microphone like a loving close sister comforting a woman late at night.',
          'Hold a sincere, compassionate, caring tone at a natural, steady conversational flow with brief natural breaths between sentences (do not drag out long silent gaps).',
          'Read ONLY these exact words with zero commentary:\n\n' + fullScript,
        ].join(' ')
      : [
          'Speak warmly, gently, and naturally close to the microphone in a steady, reassuring late-night human tone with brief natural breaths (no long dragged pauses).',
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
  durationSeconds = 24,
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
    voiceMode === 'intro' ? 82 : durationSeconds <= 35 ? Math.max(20, durationSeconds - 1) : null;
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
