/**
 * Guided Human Voice & Episode Narration Engine (Gemini 2.5 Flash Native TTS + Optional ElevenLabs + Warm Close-Mic EQ)
 * Supports 4 distinct content formats: story-episode, meditation-episode, universal-women, and heartbreak-support.
 * Also supports full 4-chapter narrated Long-Form Episodes (voiceMode = 'episode') with 7s musical breathing pauses.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';
import { getDataRoot } from './cloud-state.mjs';

const execFileAsync = promisify(execFile);

export const VOICE_PROFILES = {
  Sulafat: {
    gender: 'female',
    description: 'Warm, deep, empathetic sister-to-sister female voice',
  },
  Achernar: {
    gender: 'female',
    description: 'Whisper-soft, intimate late-night calm female voice',
  },
  Aoede: {
    gender: 'female',
    description: 'Gentle, tender, soothing reassuring female voice',
  },
  Vindemiatrix: {
    gender: 'female',
    description: 'Soft, calm, slow breath-paced female voice',
  },
  Enceladus: {
    gender: 'male',
    description: 'Low, soft, calm late-night reassuring male voice',
  },
  Charon: {
    gender: 'male',
    description: 'Deep, grounded, documentary-style human male narrator',
  },
};

export function detectScriptStyle(topic = '', contentFormatOverride = null) {
  const cf = String(contentFormatOverride || '').toLowerCase();
  if (cf === 'psychology') return 'psychology';
  if (cf === 'to-the-woman') return 'to-the-woman';
  if (cf === 'story-episode') return 'story-episode';
  if (cf === 'meditation-episode') return 'meditation-episode';
  if (cf === 'universal-women') return 'universal-women';
  if (cf === 'heartbreak-healing' || cf === 'heartbreak-support') return 'heartbreak-support';

  const t = String(topic || '').toLowerCase();
  if (/\b(to the woman who|to the girl who|letter to|dear woman|dear girl)\b/.test(t)) {
    return 'to-the-woman';
  }
  if (/\b(episode \d+|story episode|calming story|relaxing story|bedtime story|short story|chapter|she stopped|she finally|she learned|quiet morning she)\b/.test(t)) {
    return 'story-episode';
  }
  if (/\b(meditation episode|guided meditation|guided relaxation|guided breathing|body scan|unclench|grounding|mindfulness|ocean breath|five slow breaths)\b/.test(t)) {
    return 'meditation-episode';
  }
  if (/\b(betrayal|betrayed|cheated|cheating|unfaithful|infidelity|husband|marriage|divorce|divorced|broken trust|cheating husband)\b/.test(t)) {
    return 'heartbreak-support';
  }
  if (/\b(woman|women|girl|girls|mother|mothers|student|students|working women|overthinking|mental stress|exhausted|tired|burnout|anxiety|heavy heart|lonely|self worth|self compassion|behind in life|please everyone)\b/.test(t)) {
    return 'universal-women';
  }
  return 'meditation';
}

function moodAudioPhrase(audioMood = 'ocean-ambient') {
  switch (audioMood) {
    case 'ocean-ambient':
      return 'gentle ocean waves';
    case 'forest-calm':
      return 'soft forest ambience and acoustic warmth';
    case 'meditation-zen':
      return 'warm Tibetan singing bowls';
    case 'healing-relief':
      return 'soft healing pads';
    case 'yoga-flow':
      return 'gentle morning harp and soft chords';
    case 'study-focus':
      return 'warm ambient chords';
    case 'rain-piano':
    default:
      return 'soft rain and gentle piano';
  }
}

const FALLBACK_PSYCHOLOGY_SCRIPTS = [
  [
    "Have you noticed how quiet people rarely rush to speak, yet they catch everything?",
    "While everyone else is busy trying to sound impressive, a quiet observer watches tone, timing, and body language.",
    "They don't react to every small provocation, because silence forces the other person to reveal their real intent.",
    "Next time someone tries to pull you into drama, pause for three seconds and just look calmly.",
    "You'll be surprised how fast they start explaining themselves.",
    "Like this if you've seen this work, drop your thoughts below, share with a friend, and subscribe for more.",
  ],
  [
    "Here is a quiet truth most people learn too late: being too available lowers your value.",
    "When you reply instantly to every message and drop your plans for people who barely try, they stop noticing your effort.",
    "Respect grows naturally when your time has clear boundaries.",
    "Start investing that same energy into your own work, health, and peace of mind.",
    "The right people will match your respect, and the wrong ones will filter themselves out.",
    "Save this with a like, comment what you think, share with someone who needs it, and subscribe.",
  ],
];

const FALLBACK_DIRECT_LETTER_SCRIPTS = [
  [
    'To the woman smiling all day while exhausted inside, hear me.',
    'Nobody saw how heavy your chest felt while helping everyone else.',
    'Take one slow breath right now and drop your shoulders softly.',
    'You are allowed to rest tonight without explaining your tiredness.',
    'Be gentle with your own heart, you carried enough today.',
    'Like to save this, drop a heart, share with a friend, and subscribe.',
  ],
  [
    'To the girl awake feeling behind in life tonight, pause here.',
    'Stop measuring your quiet path against strangers online.',
    'Inhale slowly and soften your jaw, your pace is completely okay.',
    'Every hard season gave you quiet strength you cannot see yet.',
    'Your best chapter is unfolding gently, one calm step at a time.',
    'Like to save, comment enough, share with a sister, and subscribe.',
  ],
  [
    'To the woman caring for everyone else first, this minute is yours.',
    'You pour warmth into others while leaving your own cup empty.',
    'Exhale slowly tonight and receive the peace you give freely.',
    'Saying no without guilt protects your calm and gentle heart.',
    'Tomorrow only asks for one soft step, never perfection.',
    'Like if needed, comment peace, share with a friend, and subscribe.',
  ],
];

const FALLBACK_STORY_SHORT_SCRIPTS = [
  [
    'Episode 1: She stopped explaining herself to people who never listened.',
    'One sunset, she put her phone away and drank tea in silence.',
    'Take one gentle breath with her and let your shoulders drop.',
    'Peace returned when she stopped begging to be understood.',
    'In Episode 2, we share the coffee morning that changed everything.',
    'Like this chapter, comment Ep 2, share with a friend, and subscribe.',
  ],
  [
    'She used to fix every worry before letting herself rest.',
    'One morning, she opened the curtains and sat still for ten minutes.',
    'Breathe in softly right now and unclench your jaw as you exhale.',
    'Nothing fell apart when she cared for her own quiet mind.',
    'In the next episode, she puts her peace first without guilt.',
    'Like to save, comment yes, share with a sister, and subscribe.',
  ],
  [
    'Everyone said she was falling behind because her life felt quieter.',
    'She closed her phone and saw how far she had already walked.',
    'Inhale calmly right now and let comparison fade on your exhale.',
    'Her softest season started when she stopped racing other people.',
    'In our next episode, she finds quiet confidence at sunrise.',
    'Like this story, comment calm, share tonight, and subscribe for Ep 2.',
  ],
];

const FALLBACK_MEDITATION_SHORT_SCRIPTS = [
  [
    'Stop scrolling and unclench your jaw for forty seconds.',
    'Soften your forehead and relax the muscles around your eyes.',
    'Breathe in slowly for four counts, one, two, three, four.',
    'Exhale longer and let today slide off your shoulders.',
    'Nothing needs fixing right now, you are safe to rest.',
    'Like if relaxed, comment lighter, share this breath, and subscribe.',
  ],
  [
    'Pause right here if your mind feels crowded tonight.',
    'Rest one hand on your chest and feel your slow breath.',
    'Inhale softly through your nose, letting your ribs expand.',
    'Exhale slowly, releasing tension from your hands and jaw.',
    'You have done enough today, let yourself simply rest.',
    'Like to save, comment calm, share with a friend, and subscribe.',
  ],
];

const FALLBACK_UNIVERSAL_WOMEN_SHORT_SCRIPTS = [
  [
    'Stop scrolling if you stayed strong while nobody asked how you are.',
    'Work, study, or quiet worries leave heavy marks nobody sees.',
    'Take one slow breath and drop your shoulders softly.',
    'You are not behind, you are living your own timeline.',
    'Give yourself the kindness tonight you offer your friends.',
    'Like if needed, comment enough, share with a friend, and subscribe.',
  ],
  [
    'Girl, pause here if you smile while feeling tired inside.',
    'Put down the pressure to prove anything for a moment.',
    'Inhale warmly through your nose and let your eyes rest.',
    'Exhale every thought telling you today fell short.',
    'You deserve gentle days and peace inside your mind.',
    'Like to save, drop a heart, share with your bestie, and subscribe.',
  ],
];

const FALLBACK_HEARTBREAK_SCRIPTS = [
  [
    'Pause here if someone you loved broke your trust tonight.',
    'You gave honest love, his betrayal was never your flaw.',
    'Take one slow breath and let your shoulders drop softly.',
    'You are not broken, just tired from hurting alone.',
    'Your faithful heart is rare and worth protecting.',
    'Like if comforted, comment a heart, share with a sister, and subscribe.',
  ],
  [
    'Stop scrolling if you lie awake feeling alone after divorce.',
    'Starting over takes quiet courage most people never see.',
    'Put down the blame tonight, wanting loyalty was never wrong.',
    'Inhale gently with one hand over your heart, exhale softly.',
    'Calmer, brighter mornings are making their way to you.',
    'Like to save, comment healing, share with a friend, and subscribe.',
  ],
];

const FALLBACK_MEDITATION_SCRIPTS = {
  'rain-piano': [
    'Stop scrolling for a quiet minute and close your eyes with me.',
    'Drop your shoulders and take one slow, deep breath into your chest.',
    'You do not have to carry today any longer, just rest in this gentle sound.',
    'Whenever you want to listen again tomorrow, tap subscribe so calm stays close.',
  ],
  'healing-relief': [
    'Pause right where you are and unclench your jaw slowly.',
    'Breathe in softly, and let every heavy thought leave as you exhale.',
    'Nothing needs to be fixed in this moment, just let yourself rest.',
    'If you want to pause here with me again, click subscribe before you move on.',
  ],
  focus: [
    'Take one quiet breath right now to reset your busy mind.',
    'You do not have to finish everything at once, pick just one small step.',
    'Let the noise fade behind the calm music so your mind feels steady.',
    'Tap subscribe if you want another calm reset waiting tomorrow.',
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

async function callGeminiJson(prompt, temperature = 0.78, timeoutMs = 18000) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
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
              temperature,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
      if (!rawText) continue;
      return JSON.parse(rawText);
    } catch {
      // try next model cleanly
    }
  }
  return null;
}

async function loadSelfThinkingDirectives(rootDir = null, channelKey = 'ch1') {
  if (!rootDir) return [];
  try {
    const chKey = channelKey === 'ch2' ? 'ch2' : 'ch1';
    const dataRoot = getDataRoot(rootDir);
    const pbPath = path.join(dataRoot, 'assets', 'self-thinking-playbook.json');
    const pb = JSON.parse(await fs.readFile(pbPath, 'utf8'));
    const entry = pb?.[chKey];
    if (!entry) return [];
    const lines = [];
    if (Array.isArray(entry.scriptDirectives) && entry.scriptDirectives.length) {
      lines.push(...entry.scriptDirectives.slice(0, 4).map((d) => `- ${String(d).trim()}`));
    }
    if (Array.isArray(entry.avoidPatterns) && entry.avoidPatterns.length) {
      lines.push(...entry.avoidPatterns.slice(0, 2).map((a) => `- AVOID: ${String(a).trim()}`));
    }
    return lines;
  } catch {
    return [];
  }
}

export async function generateGuidedScript({
  topic,
  audioMood,
  durationSeconds = 42,
  endingHook = null,
  contentFormat = null,
  episodeNumber = null,
  nextTeaser = null,
  rootDir = null,
  channelKey = 'ch1',
}) {
  const scriptStyle = detectScriptStyle(topic, contentFormat);
  const isCompactShort = durationSeconds <= 35;
  const isSweetSpotShort = durationSeconds > 35 && durationSeconds <= 46;
  const isExtendedShort = durationSeconds > 46 && durationSeconds <= 60;
  const targetLines = isCompactShort
    ? 4
    : isSweetSpotShort
    ? 6
    : isExtendedShort
    ? 7
    : Math.max(6, Math.min(8, Math.round(durationSeconds / 6.5)));

  const cleanEndingHook = endingHook ? sanitizeSpokenLine(endingHook) : '';
  const cleanTeaser = nextTeaser ? sanitizeSpokenLine(nextTeaser) : '';
  const epTag = episodeNumber ? `Episode ${episodeNumber}` : '';

  const applyEndingAndTeaser = (lines) => {
    const out = lines.map(sanitizeSpokenLine).filter(Boolean);
    if (!out.length) return out;
    if (cleanTeaser && out.length >= 4 && !out.some((l) => l.toLowerCase().includes('next episode') || l.toLowerCase().includes('episode '))) {
      out[out.length - 2] = cleanTeaser;
    }
    if (cleanEndingHook) {
      out[out.length - 1] = cleanEndingHook;
    } else if (out.length >= 2 && !/subscribe/i.test(out[out.length - 1])) {
      out[out.length - 1] =
        scriptStyle === 'psychology'
          ? 'Subscribe to Quiet Signal for tomorrow.'
          : 'Stay close and subscribe for tomorrow night.';
    }
    return out;
  };

  if (process.env.GEMINI_API_KEY) {
    // Gemini 2.5 preview TTS speaks warmly & slowly (~1.55-1.65 words/sec), so keep word counts tight so every Short finishes cleanly!
    const wordBudget =
      durationSeconds <= 22
        ? '26 to 34 words TOTAL across all 4 ultra-punchy lines (Line 1: instant 0.0s tension/emotion hook, Lines 2-3: sharp insight or deep comfort, Line 4: crisp 5-6 word closing line) so voice finishes cleanly in 16 to 20 seconds for maximum replay retention'
        : durationSeconds <= 28
        ? '32 to 40 words TOTAL across all 4 crisp lines (Line 1: instant 0.0s hook, Lines 2-3: heartfelt or counter-intuitive truth, Line 4: short natural closing line) so voice finishes cleanly in 19 to 24 seconds'
        : scriptStyle === 'psychology' && durationSeconds <= 35
        ? '34 to 42 words TOTAL across all 4 lines so voice finishes cleanly in 20 to 26 seconds'
        : isCompactShort
        ? '34 to 44 words TOTAL across all 4 lines (including the closing line) so slow narration finishes cleanly in 22 to 27 seconds'
        : isSweetSpotShort
        ? '52 to 68 words TOTAL across all 6 lines (including the closing line) so slow narration finishes cleanly in 33 to 42 seconds'
        : isExtendedShort
        ? '68 to 82 words TOTAL across all 7 lines (including the closing line) so slow narration finishes cleanly in 43 to 51 seconds'
        : `reads calmly in about ${Math.max(22, durationSeconds - 6)} seconds`;

    const finalLineDirective = cleanEndingHook
      ? isCompactShort
        ? `Final Line = use this exact short, natural closing line verbatim (under 2.5 seconds): "${cleanEndingHook}"`
        : `Final Line = use this exact closing line verbatim: "${cleanEndingHook}"`
      : isCompactShort
      ? 'Final Line = one short, warm, non-begging closing line (6 to 9 words) inviting them to subscribe for tomorrow.'
      : 'Final Line = a warm, natural invitation covering Like, Comment, Share, and Subscribe.';

    const teaserDirective = cleanTeaser
      ? `Second-to-last line = gently include this teaser naturally: "${cleanTeaser}"`
      : '';

    let roleInstruction = '';
    if (scriptStyle === 'psychology') {
      roleInstruction = [
        `Write a crisp, natural, human-sounding spoken script about human behavior and psychology.`,
        `Topic context: "${topic}".`,
        `Tone: Like a sharp, observant real human creator talking naturally on camera or mic. Use natural contractions (don't, you've, it's, here's).`,
        `NEVER sound like an AI narrator or motivational poster. Start immediately with a punchy curiosity hook in Line 1.`,
      ].join('\n');
    } else if (scriptStyle === 'to-the-woman') {
      roleInstruction = [
        `Write an intimate, deeply shareable direct-letter short opening with "To the woman who..." or "To the girl who..." speaking straight to her heart.`,
        `Topic context: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `DO NOT assume marriage betrayal unless the topic specifically asks. Name her hidden exhaustion, overthinking, caring for everyone first, or feeling behind, guide one gentle breath, and leave her feeling deeply seen.`,
      ].join('\n');
    } else if (scriptStyle === 'story-episode') {
      roleInstruction = [
        `Write a warm, deeply relatable, soothing mini-story spoken directly like a caring storyteller sitting beside EVERY woman and girl (${epTag || 'Story Episode'}).`,
        `Topic context: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `Story Arc: Open gently naming ${epTag || 'this quiet story'}. Describe a vivid everyday moment ANY woman (student, worker, mother, single woman, wife) can recognize in herself. Lead to a soft realization about self-respect, letting go of pressure, or choosing peace. Include one calming breathing cue near the middle.`,
        teaserDirective,
      ].filter(Boolean).join('\n');
    } else if (scriptStyle === 'meditation-episode') {
      roleInstruction = [
        `Write a deeply calming, slow-paced guided relaxation and breathing episode (${epTag || 'Meditation Episode'}) speaking warmly to EVERY woman and girl.`,
        `Topic context: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `Flow: Open softly inviting her to pause and close her eyes. Guide physical release (jaw, forehead, shoulders, hands) and slow four-count nasal inhale / longer exhale cues. Reassure her tired mind that nothing needs fixing right now.`,
        teaserDirective,
      ].filter(Boolean).join('\n');
    } else if (scriptStyle === 'universal-women') {
      roleInstruction = [
        `Write a deeply human, intimate 1-on-1 spoken encouragement script for EVERY woman and girl (students, working women, mothers, single women, wives).`,
        `Topic context: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `DO NOT assume she is married or cheated on. Speak broadly to silent exhaustion, comparison, feeling behind, overthinking, self-doubt, or needing quiet rest. Guide one slow breath and make her feel sincerely understood.`,
      ].join('\n');
    } else if (scriptStyle === 'heartbreak-support') {
      roleInstruction = [
        `Write a deeply human, intimate 1-on-1 spoken healing script speaking directly to a woman like a caring close friend sitting right beside her.`,
        `Topic context: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `Arc: Open warmly, validate betrayal/divorce/broken trust/mental stress with compassion (never anger or revenge), guide one slow calming breath, and remind her of her dignity and quiet strength.`,
      ].join('\n');
    } else {
      roleInstruction = [
        `Write a warm, deeply human close-mic spoken relaxation script talking directly to one listener like a caring friend beside them.`,
        `Topic: "${topic}" | Background audio mood: ${moodAudioPhrase(audioMood)}.`,
        `Arc: Gentle direct hook, slow breathing cue, calm reassurance.`,
      ].join('\n');
    }

    const selfThinkingLines = await loadSelfThinkingDirectives(rootDir, channelKey);
    const playbookSection = selfThinkingLines.length
      ? ['SELF-THINKING CHANNEL PLAYBOOK (LEARNED FROM REAL ANALYTICS):', ...selfThinkingLines]
      : [];

    const prompt = [
      roleInstruction,
      ...playbookSection,
      `Line 1 MUST be a 2-second scroll-stopper emotional hook addressing the listener directly right at 0.0s (no slow greetings like "Hey welcome back").`,
      `Length: STRICTLY ${targetLines} natural spoken lines (${wordBudget}).`,
      finalLineDirective,
      `Strict Rules: Focus on genuine calm, comfort, and hope. NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO curly quotes, NO AI buzzwords (sanctuary, tapestry, journey, soundscape, unhurried, crafted to, designed to, melt away, tranquil, nervous system, racing thoughts, immerse yourself, serene escape, effortless, breathtaking).`,
      `Return STRICT JSON only: {"lines": ["line 1", "line 2", ...]}`,
    ].join('\n');

    const parsed = await callGeminiJson(prompt, 0.78, 16000);
    if (Array.isArray(parsed?.lines) && parsed.lines.length >= 3) {
      const clean = applyEndingAndTeaser(parsed.lines.slice(0, 10));
      if (clean.length >= 3) {
        return { scriptStyle, lines: clean };
      }
    }
  }

  let baseLines;
  if (scriptStyle === 'psychology') {
    baseLines = FALLBACK_PSYCHOLOGY_SCRIPTS[Math.floor(Math.random() * FALLBACK_PSYCHOLOGY_SCRIPTS.length)];
  } else if (scriptStyle === 'to-the-woman') {
    baseLines = FALLBACK_DIRECT_LETTER_SCRIPTS[Math.floor(Math.random() * FALLBACK_DIRECT_LETTER_SCRIPTS.length)];
  } else if (scriptStyle === 'story-episode') {
    baseLines = FALLBACK_STORY_SHORT_SCRIPTS[Math.floor(Math.random() * FALLBACK_STORY_SHORT_SCRIPTS.length)];
    if (episodeNumber) {
      baseLines = baseLines.map((l, idx) =>
        idx === 0 ? l.replace(/Episode 1/gi, `Episode ${episodeNumber}`) : l
      );
    }
  } else if (scriptStyle === 'meditation-episode') {
    baseLines = FALLBACK_MEDITATION_SHORT_SCRIPTS[Math.floor(Math.random() * FALLBACK_MEDITATION_SHORT_SCRIPTS.length)];
  } else if (scriptStyle === 'universal-women') {
    baseLines = FALLBACK_UNIVERSAL_WOMEN_SHORT_SCRIPTS[Math.floor(Math.random() * FALLBACK_UNIVERSAL_WOMEN_SHORT_SCRIPTS.length)];
  } else if (scriptStyle === 'heartbreak-support') {
    baseLines = FALLBACK_HEARTBREAK_SCRIPTS[Math.floor(Math.random() * FALLBACK_HEARTBREAK_SCRIPTS.length)];
  } else {
    const moodKey = FALLBACK_MEDITATION_SCRIPTS[audioMood] ? audioMood : 'rain-piano';
    baseLines = FALLBACK_MEDITATION_SCRIPTS[moodKey];
  }

  return { scriptStyle, lines: applyEndingAndTeaser(baseLines.slice(0, targetLines)) };
}

const FALLBACK_STORY_EPISODE_CHAPTERS = [
  [
    'Welcome back, sit somewhere comfortable, and let me share a quiet story with you tonight.',
    'This chapter is for every woman and girl who has been carrying more than anyone notices.',
    'All day long, she tried to answer every message, solve every small problem, and keep everyone happy.',
    'By the time evening arrived, her voice was soft from exhaustion and her mind felt completely full.',
    'She poured a warm cup, stepped away from the bright screen, and let the room grow peaceful.',
  ],
  [
    'For a long time, she believed resting meant she was letting someone down.',
    'She replayed old conversations while folding laundry, wondering if she had said too much or too little.',
    'Maybe you recognize that quiet habit too, checking on everyone else while forgetting your own heart.',
    'On that evening, something gentle shifted inside her chest as she listened to the calm outside.',
    'Take a slow breath with her right now, and drop your shoulders away from your ears.',
  ],
  [
    'She opened a small notebook and wrote down one honest sentence: I am allowed to stop explaining myself.',
    'No dramatic goodbye was needed, no sharp words, only a calm decision to protect her peace.',
    'Little by little, she stopped rushing into rooms that left her feeling small or drained.',
    'When mornings felt quiet again, she realized her gentle heart had never been a weakness.',
    'It was the quiet strength that carried her through every difficult season to this peaceful moment.',
  ],
  [
    'Tonight, let yourself borrow a little of her quiet courage as you rest.',
    'Nothing needs to be solved before sunrise, and tomorrow only asks for one calm step.',
    'Breathe out slowly and give yourself permission to let tonight simply be soft and safe.',
    'In the next episode, we continue this quiet series with a gentle new chapter for your peace.',
    'If you want to listen to me again in our next story episode, tap subscribe so I am right here waiting for you.',
  ],
];

const FALLBACK_MEDITATION_EPISODE_CHAPTERS = [
  [
    'Welcome to this quiet guided meditation episode, made softly for your body and mind.',
    'Find a gentle place to sit or lie back where nobody needs anything from you right now.',
    'Let your eyes rest closed, or soften your gaze gently toward the quiet movement on screen.',
    'Take one slow welcoming breath in through your nose, and let it go with an easy sigh.',
    'Everything you carried before pressing play can wait patiently outside this room.',
  ],
  [
    'Bring your gentle attention up to your forehead and notice if it feels tight or furrowed.',
    'On your next breath out, let the skin across your brow smooth out and rest quietly.',
    'Allow your jaw to separate just slightly, releasing every word you held back today.',
    'Now breathe in slowly for four calm counts: one, two, three, four.',
    'Hold softly, then exhale gently for six counts, letting your shoulders drop low away from your ears.',
  ],
  [
    'Move your calm focus down to your hands, noticing whether your fingers are curled or resting flat.',
    'Unclench your palms gently and let them feel warm, open, and supported.',
    'If busy thoughts drift across your mind, do not fight them or judge yourself for thinking.',
    'Simply notice the thought like a cloud passing slowly across a wide evening sky.',
    'Return gently back to your breathing, safe and steady inside this peaceful pause.',
  ],
  [
    'Remind yourself silently that you are doing the best you can with what you have today.',
    'You deserve quiet moments that restore your warmth without needing to earn them first.',
    'Take one last deep, nourishing breath in, and release the rest of today on a soft exhale.',
    'In our next meditation episode, we continue building calm habits for peaceful days and restful nights.',
    'If you want to breathe with me again in our next meditation episode, tap subscribe so I am always one gentle click away.',
  ],
];

const FALLBACK_PSYCHOLOGY_ESSAY_CHAPTERS = [
  [
    'Have you ever noticed how quickly people decide what they think about someone before a single real conversation happens?',
    'That fast judgment feels personal when you are on the receiving end, yet it usually has very little to do with you.',
    'Most people carry unfinished stories in their head, and they filter new faces through old experiences.',
    'When you start noticing that pattern, social tension loses half its weight almost overnight.',
    'Let us break down how this quiet psychological habit actually plays out in everyday rooms.',
  ],
  [
    'Psychologists call the first layer projection, which simply means blaming someone else for a trait we dislike in ourselves.',
    'Think about the loudest critic at work or the friend who constantly assumes the worst intentions from everyone around them.',
    'People who feel secure rarely spend spare energy picking apart strangers or inventing hidden motives.',
    'Whenever someone reacts with sudden sharpness to a calm person, pay attention to what triggered them.',
    'It is usually a mirror pointing straight back at their own stress or unspoken insecurity.',
  ],
  [
    'The second layer is mental shortcuts, because our brains get tired and try to judge fast instead of reading clearly.',
    'That is why people confuse loud talking with real confidence, and confuse quiet observation with weakness.',
    'In reality, quiet people are often gathering twice as much data before they decide who earns their trust.',
    'You can watch this happen in any meeting where one person pauses for three seconds before answering.',
    'The whole room immediately leans in and listens because stillness signals genuine self control.',
  ],
  [
    'Once you see this clearly, you stop trying to convince every room to understand you right away.',
    'You let your consistency, calm tone, and clear boundaries do the talking instead of defending yourself.',
    'People who know how to read behavior stay steady even when someone tries to pull them into drama.',
    'In our next breakdown on Quiet Signal, we look at the subtle habits that earn respect without raising your voice.',
    'If this breakdown clicked for you, hit like, comment which pattern stood out most, share it with someone sharp, and subscribe to Quiet Signal.',
  ],
];

/**
 * Generates a 4-chapter (~3.5 to 5 min) narrated Story, Guided Meditation, or Psychology Essay Episode for 16:9 Long-Form uploads.
 */
export async function generateLongEpisodeScript({
  topic,
  audioMood,
  contentFormat = 'story-episode',
  episodeNumber = 1,
  nextTeaser = null,
  endingHook = null,
}) {
  const isPsychology = contentFormat === 'psychology';
  const isMeditation = contentFormat === 'meditation-episode';
  const epTitle = isMeditation ? `Meditation Episode ${episodeNumber}` : `Episode ${episodeNumber}`;
  const cleanTeaser = nextTeaser ? sanitizeSpokenLine(nextTeaser) : '';
  const cleanEndingHook = endingHook ? sanitizeSpokenLine(endingHook) : '';

  if (process.env.GEMINI_API_KEY) {
    const prompt = isPsychology
      ? [
          `Write a sharp, engaging, real-human 4-chapter behavioral psychology breakdown for the YouTube channel "Quiet Signal".`,
          `Topic: "${topic}".`,
          `Tone: Sounds like an intelligent, observant human creator talking directly to one viewer. Use natural contractions (don't, it's, you've, they're, isn't). Zero robotic motivational fluff.`,
          `Structure: Return 4 chapters, each with 5 conversational sentences (~360 to 440 words total across 20 lines so it reads clearly in 3.5 to 4.5 minutes with brief pauses between chapters).`,
          `- Chapter 1: Strong curiosity hook with a real everyday observation that makes the viewer nod immediately.`,
          `- Chapter 2: The hidden psychological pattern behind why people act this way, with concrete real-world examples.`,
          `- Chapter 3: The subtle mistake most people make and the smarter, calmer way observant people handle it.`,
          `- Chapter 4: Crisp practical takeaway, line 4 teases our next Quiet Signal breakdown, and line 5 ends verbatim with "${cleanEndingHook || 'If this breakdown clicked for you, hit like, comment which pattern stood out most, share it with someone sharp, and subscribe to Quiet Signal.'}"`,
          `Strict Rules: NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO curly quotes, NO AI buzzwords (sanctuary, tapestry, journey, soundscape, unhurried, crafted to, designed to, melt away, tranquil, nervous system, racing thoughts, immerse yourself, serene escape, effortless, breathtaking).`,
          `Return STRICT JSON only: {"chapters": [["c1 line1", ...], ["c2 line1", ...], ["c3 line1", ...], ["c4 line1", ...]]}`,
        ].join('\n')
      : [
          isMeditation
            ? `Write a deeply soothing 4-chapter guided meditation and breathing script (${epTitle}) for EVERY woman and girl.`
            : `Write a heartwarming, deeply calming 4-chapter relaxing story episode (${epTitle}) speaking warmly to EVERY woman and girl (students, workers, mothers, single women, wives).`,
          `Topic: "${topic}" | Background audio: ${moodAudioPhrase(audioMood)}.`,
          `Structure: Return 4 chapters, each with 5 calm conversational sentences (~380 to 460 words total across all 20 lines so it reads softly in 3.5 to 5 minutes with brief music pauses between chapters).`,
          `- Chapter 1: Warm welcome naming ${epTitle} and settling into peace.`,
          isMeditation
            ? `- Chapter 2: Gentle slow breathing (4-count inhale, 6-count exhale) and relaxing jaw, eyes, and shoulders.`
            : `- Chapter 2: Vivid, relatable everyday moment where a woman quietly carries too much and begins slowing down.`,
          isMeditation
            ? `- Chapter 3: Soft mindfulness releasing worries like clouds drifting by, relaxing hands and chest.`
            : `- Chapter 3: Gentle emotional turning point choosing peace, self-respect, and kindness toward herself.`,
          `- Chapter 4: Peaceful closing, include "${cleanTeaser || 'In the next episode, we continue this quiet journey together.'}" as line 4, and end line 5 verbatim with "${cleanEndingHook || `If you want to listen to me again in the next episode, tap subscribe so I am right here waiting for you.`}"`,
          `Strict Rules: NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO curly quotes, NO AI buzzwords (sanctuary, tapestry, journey, soundscape, unhurried, crafted to, designed to, melt away, tranquil, nervous system, racing thoughts, immerse yourself, serene escape, effortless, breathtaking).`,
          `Return STRICT JSON only: {"chapters": [["c1 line1", ...], ["c2 line1", ...], ["c3 line1", ...], ["c4 line1", ...]]}`,
        ].join('\n');

    const parsed = await callGeminiJson(prompt, isPsychology ? 0.78 : 0.76, 25000);
    if (Array.isArray(parsed?.chapters) && parsed.chapters.length === 4) {
      const cleanChapters = parsed.chapters
        .map((ch) => (Array.isArray(ch) ? ch.map(sanitizeSpokenLine).filter(Boolean).slice(0, 6) : []))
        .filter((ch) => ch.length >= 3);
      if (cleanChapters.length === 4) {
        const lastCh = cleanChapters[3];
        if (!isPsychology && cleanTeaser && lastCh.length >= 2) {
          lastCh[lastCh.length - 2] = cleanTeaser;
        }
        if (cleanEndingHook && lastCh.length >= 1) {
          lastCh[lastCh.length - 1] = cleanEndingHook;
        }
        return {
          scriptStyle: isPsychology ? 'psychology' : isMeditation ? 'meditation-episode' : 'story-episode',
          chapters: cleanChapters,
          lines: cleanChapters.flat(),
        };
      }
    }
  }

  const base = (
    isPsychology
      ? FALLBACK_PSYCHOLOGY_ESSAY_CHAPTERS
      : isMeditation
      ? FALLBACK_MEDITATION_EPISODE_CHAPTERS
      : FALLBACK_STORY_EPISODE_CHAPTERS
  ).map((ch) => ch.map(sanitizeSpokenLine));
  if (!isPsychology && episodeNumber && base[0]?.[0]) {
    base[0][0] = isMeditation
      ? `Welcome to Meditation Episode ${episodeNumber}, made softly for your body and mind.`
      : `Welcome to Episode ${episodeNumber}, sit somewhere comfortable, and let me share a quiet story with you tonight.`;
  }
  if (!isPsychology && cleanTeaser && base[3]?.length >= 2) {
    base[3][base[3].length - 2] = cleanTeaser;
  }
  if (cleanEndingHook && base[3]?.length >= 1) {
    base[3][base[3].length - 1] = cleanEndingHook;
  }
  return {
    scriptStyle: isPsychology ? 'psychology' : isMeditation ? 'meditation-episode' : 'story-episode',
    chapters: base,
    lines: base.flat(),
  };
}

/**
 * Generates an intimate 8-line (~75-95s) spoken presence opening for 1-hour Long-Form sleep & relaxation mixes.
 */
export async function generateLongIntroScript({ topic, audioMood, endingHook = null }) {
  const scriptStyle = detectScriptStyle(topic);
  const soundLabel = moodAudioPhrase(audioMood);
  const cleanHook = endingHook
    ? sanitizeSpokenLine(endingHook)
    : 'If this brought you calm, tap like to save it, comment where you are listening from, share it with a tired friend, and subscribe for tomorrow night.';

  if (process.env.GEMINI_API_KEY) {
    const prompt = [
      `Write a deeply soothing, intimate 8-line spoken opening for a 1-hour calming sleep and ${soundLabel} YouTube video.`,
      'Speak directly 1-on-1 to EVERY tired woman and girl (students, working women, mothers, single women, wives) like a caring close friend sitting right beside her.',
      `Topic: "${topic}" | Background audio: "${soundLabel}"`,
      'Length: Strictly 8 calm conversational sentences (~125 to 155 words total so it reads softly in 75 to 95 seconds).',
      `Flow: Lines 1-2 open with a warm emotional hook so she stays past the first 5 seconds. Lines 3-4 validate silent exhaustion, overthinking, stress, or heavy nights gently (do NOT assume husband betrayal unless the topic specifically asks for it). Lines 5-6 guide two slow calming breaths dropping shoulders and jaw. Line 7 MUST use this exact warm 4-action invitation (Like, Comment, Share, Subscribe) verbatim: "${cleanHook}". Line 8 transitions peacefully into uninterrupted ${soundLabel} for deep rest.`,
      'Strict Rules: NO medical cure claims, NO ellipses (...), NO em-dashes, NO en-dashes, NO robotic buzzwords (sanctuary, soundscape, nervous system, crafted to, designed to, melt away, tranquil, tapestry, unhurried, journey).',
      'Return STRICT JSON only: {"lines": ["line 1", "line 2", "line 3", "line 4", "line 5", "line 6", "line 7", "line 8"]}',
    ].join('\n');

    const parsed = await callGeminiJson(prompt, 0.76, 16000);
    if (Array.isArray(parsed?.lines) && parsed.lines.length >= 6) {
      const clean = parsed.lines.map(sanitizeSpokenLine).filter(Boolean).slice(0, 9);
      if (clean.length >= 6) {
        if (clean.length >= 7) clean[clean.length - 2] = cleanHook;
        return { scriptStyle, lines: clean };
      }
    }
  }

  const fallbacks = [
    [
      'Pause right here and take one slow breath with me before tonight gets any heavier.',
      'I am right here with you, away from all the noise and heavy expectations of today.',
      'Whether you feel exhausted from work, studies, family care, overthinking, or quiet loneliness, you can put that weight down here.',
      'Nothing needs to be solved or fixed before sunrise tonight.',
      'Breathe in softly, let your shoulders fall away from your ears, and unclench your jaw as you exhale.',
      'You gave so much of yourself today, and tonight your only job is simply to rest calmly.',
      cleanHook,
      `Close your eyes gently now, and let the ${soundLabel} carry you into deep, peaceful sleep.`,
    ],
    [
      'If your mind feels crowded tonight, sit back and let yourself finally exhale.',
      'I know how tiring it feels to stay strong and polite all day while your own mind feels quietly overloaded.',
      'For the next hour, nobody is asking anything from you except to rest.',
      'Let every replay of old conversations fade softly behind the steady warmth of this audio.',
      'Take one slow breath into your chest, hold it gently, and breathe out all the tightness in your shoulders.',
      'Better, calmer mornings are already ahead of you, one gentle step at a time.',
      cleanHook,
      `Rest your head back now and let the ${soundLabel} keep you safe and calm through the night.`,
    ],
  ];
  return {
    scriptStyle,
    lines: fallbacks[Math.floor(Math.random() * fallbacks.length)].map(sanitizeSpokenLine),
  };
}

export async function masterCloseMicVoice({ inputPath, inputArgs = [], outputWavPath, targetMaxSec = null }) {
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
      let remainingRatio = Math.max(1.02, durSec / targetMaxSec);
      const tempoFilters = [];
      // Chain smooth FFmpeg atempo filters (each <= 1.35) so voice NEVER exceeds targetMaxSec (zero cut-offs!)
      while (remainingRatio > 1.35) {
        tempoFilters.push('atempo=1.35');
        remainingRatio /= 1.35;
      }
      tempoFilters.push(`atempo=${Math.min(1.35, Number(remainingRatio.toFixed(4)))}`);
      const tmpWav = `${outputWavPath}.tempo.wav`;
      await execFileAsync(ffmpegStatic, [
        '-y',
        '-i',
        outputWavPath,
        '-af',
        tempoFilters.join(','),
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

  if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 2000) throw new Error('ElevenLabs returned empty audio buffer');
  await fs.writeFile(rawMp3Path, buf);
  return { provider: 'elevenlabs (eleven_multilingual_v2)', voiceId };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function extractAudioInlineData(data) {
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  for (const cand of candidates) {
    const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    const hit = parts.find((p) => p?.inlineData?.data && String(p.inlineData.data).length > 0);
    if (hit?.inlineData) return hit.inlineData;
  }
  return null;
}

export async function synthesizeWithGeminiTts({ fullScript, scriptStyle, voiceName, rawPcmPath }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY missing');

  let tonePrompt = 'Speak slowly, warmly, gently, and naturally close to the microphone in a soft, calm, deeply reassuring late-night human tone with natural breaths.';
  if (scriptStyle === 'psychology') {
    tonePrompt = 'Speak naturally, clearly, and conversationally like a real human creator sharing an intriguing psychology insight on a studio microphone, with crisp pacing and natural pauses.';
  } else if (scriptStyle === 'story-episode') {
    tonePrompt = 'Speak slowly, tenderly, and warmly like a caring friend reading a comforting bedtime story directly to one listener beside the microphone, with calm pauses between sentences.';
  } else if (scriptStyle === 'meditation-episode') {
    tonePrompt = 'Speak very softly, peacefully, and slowly right beside the microphone like a warm guided meditation teacher helping a tired woman breathe deeply and release tension.';
  } else if (scriptStyle === 'heartbreak-support') {
    tonePrompt = 'Speak slowly, warmly, intimately, and tenderly right beside the microphone like a loving close friend comforting a hurting woman late at night.';
  } else if (scriptStyle === 'universal-women') {
    tonePrompt = 'Speak warmly, sincerely, and gently like a caring sister speaking directly to a tired woman or girl who needs quiet reassurance and calm strength.';
  }

  const fallbackVoice = voiceName === 'Sulafat' ? 'Aoede' : 'Sulafat';
  const attempts = [
    { prompt: `${tonePrompt} Read ONLY these exact words with zero commentary:\n\n${fullScript}`, voice: voiceName, delayMs: 0 },
    { prompt: `${tonePrompt} Read ONLY these exact words with zero commentary:\n\n${fullScript}`, voice: voiceName, delayMs: 4000 },
    { prompt: `Read calmly and warmly:\n\n${fullScript}`, voice: voiceName, delayMs: 9000 },
    { prompt: `${fullScript}`, voice: fallbackVoice, delayMs: 16000 },
  ];

  let lastErr = null;
  for (let i = 0; i < attempts.length; i++) {
    const cfg = attempts[i];
    if (cfg.delayMs > 0) await sleep(cfg.delayMs);
    try {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: cfg.prompt }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: cfg.voice,
                  },
                },
              },
            },
          }),
          signal: AbortSignal.timeout(90_000),
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastErr = new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 160)}`);
        console.warn(`[Voice Engine] Gemini TTS attempt ${i + 1}/${attempts.length} failed (HTTP ${res.status}); retrying...`);
        continue;
      }

      const data = await res.json().catch(() => null);
      const inlineData = extractAudioInlineData(data);
      if (!inlineData?.data) {
        const finishReason = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || 'UNKNOWN';
        lastErr = new Error(`Gemini TTS response missing audio inlineData (finishReason=${finishReason})`);
        console.warn(`[Voice Engine] Gemini TTS attempt ${i + 1}/${attempts.length} returned empty audio (finishReason=${finishReason}, voice=${cfg.voice}); retrying...`);
        continue;
      }

      await fs.writeFile(rawPcmPath, Buffer.from(inlineData.data, 'base64'));
      const mimeMatch = String(inlineData.mimeType || '').match(/rate=(\d+)/i);
      const sampleRate = mimeMatch ? Number(mimeMatch[1]) : 24000;
      return { provider: 'gemini-2.5-flash-preview-tts', sampleRate, voiceUsed: cfg.voice };
    } catch (err) {
      lastErr = err;
      console.warn(`[Voice Engine] Gemini TTS attempt ${i + 1}/${attempts.length} error (${err?.message || err}); retrying...`);
    }
  }

  throw lastErr || new Error('Gemini TTS response missing audio inlineData');
}

async function synthesizeSingleChunk({ jobDir, tag, text, scriptStyle, chosenVoice, targetMaxSec = null }) {
  const wavPath = path.join(jobDir, `voice-${tag}.wav`);
  const rawMp3Path = path.join(jobDir, `voice-${tag}.mp3`);
  const rawPcmPath = path.join(jobDir, `voice-${tag}.pcm`);

  let provider = 'gemini-2.5-flash-preview-tts';
  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const el = await synthesizeWithElevenLabs({ text, rawMp3Path });
      if (el) {
        await masterCloseMicVoice({ inputPath: rawMp3Path, outputWavPath: wavPath, targetMaxSec });
        return { wavPath, provider: el.provider };
      }
    } catch (err) {
      console.warn(`[Voice Engine] ElevenLabs failed on ${tag} (${err.message}); falling back to Gemini TTS`);
    }
  }

  const gem = await synthesizeWithGeminiTts({ fullScript: text, scriptStyle, voiceName: chosenVoice, rawPcmPath });
  provider = gem.provider;
  await masterCloseMicVoice({
    inputPath: rawPcmPath,
    inputArgs: ['-f', 's16le', '-ar', String(gem.sampleRate), '-ac', '1'],
    outputWavPath: wavPath,
    targetMaxSec,
  });
  return { wavPath, provider };
}

export async function synthesizeGuidedVoice({
  jobDir,
  topic,
  audioMood,
  durationSeconds = 55,
  voiceName = 'Sulafat',
  voiceMode = 'guided',
  endingHook = null,
  contentFormat = null,
  episodeNumber = null,
  nextTeaser = null,
  customLines = null,
  rootDir = null,
  channelKey = 'ch1',
}) {
  const chosenVoice = VOICE_PROFILES[voiceName] ? voiceName : 'Sulafat';
  const voiceProfile = VOICE_PROFILES[chosenVoice];
  const voiceWavPath = path.join(jobDir, 'voice-warm.wav');

  if (voiceMode === 'episode') {
    const effFormat =
      contentFormat === 'meditation-episode' || /meditat/i.test(String(topic || ''))
        ? 'meditation-episode'
        : 'story-episode';
    const epData = await generateLongEpisodeScript({
      topic,
      audioMood,
      contentFormat: effFormat,
      episodeNumber: episodeNumber || 1,
      nextTeaser,
      endingHook,
    });

    const chapterWavs = [];
    const completedChapters = [];
    let provider = 'gemini-2.5-flash-preview-tts';
    for (let i = 0; i < epData.chapters.length; i++) {
      if (i > 0) await sleep(5000);
      const chLines = epData.chapters[i];
      const chText = chLines.join(' ');
      try {
        const chRes = await synthesizeSingleChunk({
          jobDir,
          tag: `ch-${i + 1}`,
          text: chText,
          scriptStyle: epData.scriptStyle,
          chosenVoice,
          targetMaxSec: null,
        });
        chapterWavs.push(chRes.wavPath);
        completedChapters.push(chLines);
        provider = chRes.provider;
      } catch (err) {
        console.warn(`[Voice Engine] Chapter ${i + 1} failed after retries (${err.message}); attempting 2-part split...`);
        const mid = Math.ceil(chLines.length / 2);
        const halves = [chLines.slice(0, mid), chLines.slice(mid)].filter((h) => h.length > 0);
        let recovered = false;
        for (let h = 0; h < halves.length; h++) {
          await sleep(4000);
          try {
            const subRes = await synthesizeSingleChunk({
              jobDir,
              tag: `ch-${i + 1}-p${h + 1}`,
              text: halves[h].join(' '),
              scriptStyle: epData.scriptStyle,
              chosenVoice,
              targetMaxSec: null,
            });
            chapterWavs.push(subRes.wavPath);
            completedChapters.push(halves[h]);
            provider = subRes.provider;
            recovered = true;
          } catch (subErr) {
            console.warn(`[Voice Engine] Chapter ${i + 1} part ${h + 1} skipped (${subErr.message})`);
          }
        }
        if (!recovered && chapterWavs.length < 2 && i === epData.chapters.length - 1) {
          throw err;
        }
      }
    }

    if (chapterWavs.length === 0) {
      throw new Error('Gemini TTS failed to synthesize any episode chapter audio');
    }

    // Create 7s clean stereo silence between chapters so background music gently swells during breathing pauses
    const pauseWavPath = path.join(jobDir, 'voice-pause-7s.wav');
    await execFileAsync(ffmpegStatic, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-t',
      '7',
      '-c:a',
      'pcm_s16le',
      pauseWavPath,
    ]);

    if (chapterWavs.length === 1) {
      await fs.copyFile(chapterWavs[0], voiceWavPath);
    } else {
      const inputs = [];
      const labels = [];
      chapterWavs.forEach((p, idx) => {
        const inpIdx = inputs.length / 2;
        inputs.push('-i', p);
        labels.push(`[${inpIdx}:a]`);
        if (idx < chapterWavs.length - 1) {
          const pIdx = inputs.length / 2;
          inputs.push('-i', pauseWavPath);
          labels.push(`[${pIdx}:a]`);
        }
      });

      await execFileAsync(ffmpegStatic, [
        '-y',
        ...inputs,
        '-filter_complex',
        `${labels.join('')}concat=n=${labels.length}:v=0:a=1[out]`,
        '-map',
        '[out]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '48000',
        '-ac',
        '2',
        voiceWavPath,
      ]);
    }

    const wavBuf = await fs.readFile(voiceWavPath);
    const usedLines = completedChapters.flat();
    const fullScript = usedLines.join(' ');
    const parsedSec = getWavDurationSec(wavBuf);
    const voiceDurationSec = parsedSec && parsedSec > 5 ? parsedSec : Number((fullScript.split(/\s+/).length / 2.1 + Math.max(0, chapterWavs.length - 1) * 7).toFixed(2));

    const meta = {
      provider,
      voiceName: chosenVoice,
      voiceDescription: voiceProfile.description,
      scriptStyle: epData.scriptStyle,
      contentFormat: effFormat,
      episodeNumber: episodeNumber || 1,
      chapters: completedChapters,
      lines: usedLines,
      fullScript,
      voiceWavPath,
      voiceDurationSec,
      generatedAtUtc: new Date().toISOString(),
    };
    await fs.writeFile(path.join(jobDir, '04-voice.json'), JSON.stringify(meta, null, 2), 'utf8');
    return meta;
  }

  let scriptStyle;
  let lines;
  if (Array.isArray(customLines) && customLines.length > 0) {
    scriptStyle = detectScriptStyle(topic, contentFormat);
    lines = customLines.map(sanitizeSpokenLine).filter(Boolean);
  } else {
    const gen =
      voiceMode === 'intro'
        ? await generateLongIntroScript({ topic, audioMood, endingHook })
        : await generateGuidedScript({
            topic,
            audioMood,
            durationSeconds,
            endingHook,
            contentFormat,
            episodeNumber,
            nextTeaser,
            rootDir,
            channelKey,
          });
    scriptStyle = gen.scriptStyle;
    lines = gen.lines;
  }

  const fullScript = lines.join(' ');
  // Keep compact Shorts strictly tight so slow TTS NEVER bloats a 20-24s Short into a 38-46s Short!
  const targetMaxSec =
    voiceMode === 'intro'
      ? 115
      : durationSeconds <= 28
      ? Math.max(18, durationSeconds - 2.0)
      : durationSeconds <= 58
      ? 54.5
      : null;

  const chunk = await synthesizeSingleChunk({
    jobDir,
    tag: 'warm-raw',
    text: fullScript,
    scriptStyle,
    chosenVoice,
    targetMaxSec,
  });
  await fs.copyFile(chunk.wavPath, voiceWavPath);
  await fs.rm(chunk.wavPath, { force: true }).catch(() => {});

  const wavBuf = await fs.readFile(voiceWavPath);
  const parsedSec = getWavDurationSec(wavBuf);
  const fallbackSec = Number((fullScript.split(/\s+/).length / 2.2).toFixed(2));
  const voiceDurationSec = parsedSec && parsedSec > 1 ? parsedSec : fallbackSec;

  const meta = {
    provider: chunk.provider,
    voiceName: chosenVoice,
    voiceDescription: voiceProfile.description,
    scriptStyle,
    contentFormat: contentFormat || scriptStyle,
    episodeNumber: episodeNumber || null,
    lines,
    fullScript,
    voiceWavPath,
    voiceDurationSec,
    generatedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '04-voice.json'), JSON.stringify(meta, null, 2), 'utf8');
  return meta;
}
