import fs from 'node:fs/promises';
import path from 'node:path';
import { pickUniqueEndingHook } from './ending-hooks.mjs';
import { detectScriptStyle } from './voice-engine.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const PLAYLIST_MAP = {
  sleep: {
    id: 'PLD4GIv7I4PNU',
    label: 'Deep Sleep & Rain Sounds',
    url: 'https://www.youtube.com/playlist?list=PLD4GIv7I4PNU',
  },
  study: {
    id: 'PLScsMzbrNNWE',
    label: 'Study Focus & Deep Work',
    url: 'https://www.youtube.com/playlist?list=PLScsMzbrNNWE',
  },
  nature: {
    id: 'PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l',
    label: '4K Nature & Scenic Relaxation',
    url: 'https://www.youtube.com/playlist?list=PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l',
  },
  meditation: {
    id: 'PLU3hui9DJaL4',
    label: 'Mindfulness Meditation & Yoga',
    url: 'https://www.youtube.com/playlist?list=PLU3hui9DJaL4',
  },
  emotional: {
    id: 'PLKabd49GuZto',
    label: 'Emotional Comfort & Healing Words',
    url: 'https://www.youtube.com/playlist?list=PLKabd49GuZto',
  },
};

const EMOTION_LONG_THUMBS = [
  ['FOR HEAVY NIGHTS', 'QUIET SLEEP & HEALING'],
  ['LET IT OUT & SLEEP', 'SOFT RAIN & PIANO'],
  ['QUIET YOUR MIND', 'CALM BEDTIME RELIEF'],
  ['SAFE IN THE RAIN', 'DEEP NIGHT COMFORT'],
  ['HEAL WHILE YOU REST', 'PEACEFUL SLEEP AUDIO'],
];

function formatDurationLabel(seconds) {
  if (seconds >= 3600) {
    const hrs = Number((seconds / 3600).toFixed(1));
    return `${hrs} Hour${hrs === 1 ? '' : 's'}`;
  }
  if (seconds >= 60) {
    const mins = Math.round(seconds / 60);
    return `${mins} Minute${mins === 1 ? '' : 's'}`;
  }
  return `${seconds} Seconds`;
}

function formatTs(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function titleCase(str) {
  return String(str)
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
    .replace(/\b4k\b/gi, '4K')
    .replace(/\bhd\b/gi, 'HD');
}

function inferMoodAndTheme(topic, moodOverride) {
  const t = `${topic} ${moodOverride || ''}`.toLowerCase();

  // 0. Heartbreak / Betrayal / Emotional Comfort for Women (warm sister-to-sister comfort, policy-safe, zero hate)
  if (
    moodOverride === 'heartbreak-comfort' ||
    /\b(betrayal|betrayed|cheated|cheating|unfaithful|infidelity|heartbreak|heartbroken|broken heart|husband|marriage pain|divorce|lonely wife|grief|crying|let go|self worth|abandoned|emotional pain)\b/.test(t)
  ) {
    return {
      audioMood: 'rain-piano',
      theme: 'sleep-glow',
      topicFolder: 'sleep',
      targetPlaylistKey: 'emotional',
      visualQueries: [
        'rain window night',
        'candlelight cozy dark',
        'misty sunrise nature',
        'ocean waves twilight',
        'woman window rain',
        'city lights rain',
        'calm lake morning',
        'warm fireplace cozy',
        'forest rain drops',
        'soft clouds sunset',
      ],
      shortHookText: 'It was never\nyour fault.',
      thumbnailHook: 'YOU ARE ENOUGH',
      thumbnailSub: 'SOFT HEALING WORDS',
      defaultHashtags: ['#shorts', '#HeartbreakHealing', '#BetrayalTrauma', '#InfidelityRecovery', '#WomensHealing', '#EmotionalComfort'],
      extraSeoTags: [
        'healing after betrayal',
        'cheating husband comfort',
        'betrayal trauma healing',
        'heartbreak healing words',
        'infidelity recovery for women',
        'words for broken heart',
        'self worth after cheating',
        'emotional healing shorts',
        'calming female voice',
        'late night comfort',
        'healing from infidelity',
        'broken trust healing',
      ],
      seoTopicParagraph:
        'Listen softly whenever late-night heartbreak, broken trust, betrayal trauma, or marriage pain feels too heavy to carry alone. These warm spoken words and gentle rain piano sounds are made for quiet emotional comfort and rebuilding self worth.',
      defaultLeadShort: `If someone broke your trust and left your heart heavy tonight, please hear this softly. You did not deserve that pain, and your worth was never measured by what someone failed to protect.\nListen slowly with gentle rain and quiet piano on Quiet Heart Healing.`,
      defaultLeadLong: `A gentle, quiet space for any woman carrying silent heartbreak, betrayal, or lonely nights. Rest your mind with soft piano and warm evening rain while letting your heart breathe at its own pace.`,
    };
  }

  // 1. Pain Relief / Healing (strictly YouTube medical-policy-safe: comfort & stress relief, no cure claims)
  if (
    moodOverride === 'healing-relief' ||
    /\b(pain|relief|heal|healing|headache|migraine|back pain|recovery|solfeggio|528|174|285)\b/.test(t)
  ) {
    return {
      audioMood: moodOverride || 'healing-relief',
      theme: 'healing-aurora',
      topicFolder: 'healing',
      targetPlaylistKey: 'meditation',
      visualQueries: [
        'northern lights aurora',
        'calm twilight forest',
        'misty mountains morning',
        'calm lake reflection',
        'sunlight forest trees',
        'soft waterfall nature',
      ],
      shortHookText: 'Let tension go.\nBreathe into gentle calm.',
      thumbnailHook: 'PAIN RELIEF',
      thumbnailSub: 'DEEP HEALING CALM',
      defaultHashtags: ['#PainRelief', '#HealingMusic', '#StressRelief', '#RelaxingMusic'],
      defaultLeadShort: `Take a quiet moment to let go of tension and rest with soothing comfort and healing music.\nPlay the full meditation playlist on Quiet Heart Healing whenever you need gentle calm.`,
      defaultLeadLong: `Settle into gentle comfort and stress relief with soothing healing music made for deep relaxation and rest.\nPlay softly while resting, breathing slowly, or unwinding after a tiring day.`,
    };
  }

  // 2. Yoga & Morning Flow
  if (moodOverride === 'yoga-flow' || /\b(yoga|stretch|pilates|sunrise|morning flow|asana|chakra)\b/.test(t)) {
    return {
      audioMood: moodOverride || 'yoga-flow',
      theme: 'yoga-sunrise',
      topicFolder: 'yoga',
      targetPlaylistKey: 'meditation',
      visualQueries: ['golden sunrise misty valley', 'morning yoga nature forest', 'calm lake sunrise sunlight'],
      shortHookText: 'Stretch and breathe.\nStart your day calm.',
      thumbnailHook: 'YOGA FLOW',
      thumbnailSub: 'PEACEFUL MORNING CALM',
      defaultHashtags: ['#YogaMusic', '#MorningYoga', '#PeacefulMusic', '#RelaxingMusic'],
      defaultLeadShort: `Stretch, breathe deeply, and start your day gently with peaceful morning yoga music.\nFollow the Meditation & Yoga playlist on Quiet Heart Healing for longer daily sessions.`,
      defaultLeadLong: `Flow smoothly through yoga, stretching, or slow morning breathing with warm, uplifting acoustic music.\nSteady pacing helps keep your breath calm and your mind focused from start to finish.`,
    };
  }

  // 3. Meditation & Mindfulness
  if (moodOverride === 'meditation-zen' || /\b(meditat|mindful|zen|tibetan|bowl|anxiety|breath)\b/.test(t)) {
    return {
      audioMood: moodOverride || 'meditation-zen',
      theme: 'meditation-zen',
      topicFolder: 'meditation',
      targetPlaylistKey: 'meditation',
      visualQueries: ['calm misty lake sunrise', 'peaceful zen valley', 'soft mountain light meditation'],
      shortHookText: 'Take a deep breath.\nLet your mind rest.',
      thumbnailHook: 'INNER PEACE',
      thumbnailSub: 'SINGING BOWLS & CALM',
      defaultHashtags: ['#MeditationMusic', '#Mindfulness', '#InnerPeace', '#CalmMind'],
      defaultLeadShort: `Pause for a moment of mindfulness with warm singing bowls and calm meditation music.\nListen whenever you need to clear your head and slow down.`,
      defaultLeadLong: `Find quiet stillness with gentle singing bowls and calm meditation music made for mindfulness, breathwork, and stress relief.\nClose your eyes, slow your breathing, and let your mind rest.`,
    };
  }

  // 4. Deep Focus, Study & Winter Ambience
  const isWinter = /\b(winter|snow|snowfall|fireplace|cozy)\b/.test(t);
  if (moodOverride === 'study-focus' || isWinter || /\b(study|focus|work|concentrat|exam|reading|pomodoro)\b/.test(t)) {
    return {
      audioMood: moodOverride || 'study-focus',
      theme: isWinter ? 'winter-cozy' : 'study-focus',
      topicFolder: 'study',
      targetPlaylistKey: 'study',
      visualQueries: isWinter
        ? ['winter snowfall forest', 'snowy mountains calm', 'cozy winter cabin']
        : ['calm misty forest morning', 'autumn woods quiet stream', 'cozy study nature view'],
      shortHookText: isWinter ? 'Take 20 seconds.\nWatch the snow fall.' : 'Save this sound\nfor your next study session.',
      thumbnailHook: isWinter ? 'WINTER CALM' : 'DEEP FOCUS',
      thumbnailSub: isWinter ? 'SNOWFALL & PIANO' : 'STUDY & CONCENTRATE',
      defaultHashtags: ['#DeepFocus', '#StudyMusic', '#ConcentrationMusic', '#AmbientMusic'],
      defaultLeadShort: `Stay focused without distractions with clean ambient study music.\nSave this track and explore the Study Focus playlist on Quiet Heart Healing for 1-hour sessions.`,
      defaultLeadLong: `Boost your concentration while studying, reading, or working with clean ambient focus music.\nNo lyrics and no sudden volume spikes so your attention stays steady.`,
    };
  }

  // 5. Ocean Waves & Sea
  if (moodOverride === 'ocean-ambient' || /\b(ocean|wave|waves|sea|beach|tide)\b/.test(t)) {
    return {
      audioMood: moodOverride || 'ocean-ambient',
      theme: 'ocean-serenity',
      topicFolder: 'ocean',
      targetPlaylistKey: 'sleep',
      visualQueries: ['calm ocean waves sunset', 'peaceful sea coast', 'blue water waves'],
      shortHookText: 'Stop scrolling.\nListen to these ocean waves.',
      thumbnailHook: 'OCEAN CALM',
      thumbnailSub: 'WAVES & SOFT PIANO',
      defaultHashtags: ['#OceanWaves', '#SleepMusic', '#RelaxingMusic', '#StressRelief'],
      defaultLeadShort: `Listen to steady ocean waves and soft ambient chords for quick stress relief.\nCheck the Deep Sleep playlist on Quiet Heart Healing for longer night mixes.`,
      defaultLeadLong: `Relax and sleep easier with gentle ocean waves paired with warm ambient music.\nGreat for bedtime listening, quiet reading, or calming down after work.`,
    };
  }

  // 6. Sleep & Rain
  if (moodOverride === 'rain-piano' || /\b(rain|thunder|storm|sleep|sleeping|night|dark|insomnia)\b/.test(t)) {
    return {
      audioMood: moodOverride || 'rain-piano',
      theme: 'sleep-glow',
      topicFolder: 'sleep',
      targetPlaylistKey: 'sleep',
      visualQueries: [
        'rain on window',
        'cozy rain night',
        'misty dark forest',
        'rain drops leaf',
        'candlelight evening rain',
        'calm night lake',
      ],
      shortHookText: 'Close your eyes.\nBreathe with the rain.',
      thumbnailHook: 'RAIN & PIANO',
      thumbnailSub: 'DEEP SLEEP & CALM',
      defaultHashtags: ['#RainSounds', '#SleepMusic', '#PianoAndRain', '#DeepSleep'],
      defaultLeadShort: `Close your eyes and unwind with steady rain sounds and soft piano music.\nExplore the Deep Sleep playlist on Quiet Heart Healing whenever you want longer mixes.`,
      defaultLeadLong: `Fall asleep faster with soft piano melodies and steady rain sounds at a gentle, comforting volume.\nPlay beside your bed at night or while resting in a quiet room.`,
    };
  }

  // 7. General 4K Nature & Relaxing Music
  return {
    audioMood: moodOverride || 'forest-calm',
    theme: 'nature-4k',
    topicFolder: 'nature',
    targetPlaylistKey: 'nature',
    visualQueries: ['scenic mountain lake', 'green forest waterfall', 'birds nature landscape'],
    shortHookText: 'Stop scrolling.\nBreathe for 20 seconds.',
    thumbnailHook: 'PURE 4K CALM',
    thumbnailSub: 'SCENIC NATURE & MUSIC',
    defaultHashtags: ['#4KNature', '#RelaxingMusic', '#NatureSounds', '#CalmMusic'],
    defaultLeadShort: `Take a peaceful 20-second break with 4K nature scenery and calming acoustic music.\nVisit Quiet Heart Healing for full-length relaxation films and playlists.`,
    defaultLeadLong: `Enjoy peaceful nature landscapes paired with soft acoustic music for quiet breaks, reading, or playing on your TV at home.\nSimple, calm visuals and gentle audio to help you unwind.`,
  };
}

function estimateTagWeight(tags) {
  return tags.reduce((acc, t, idx) => {
    const quoted = /\s/.test(t) ? t.length + 2 : t.length;
    return acc + quoted + (idx > 0 ? 1 : 0);
  }, 0);
}

function buildSafeTags(candidates, maxWeight = 480, maxCount = 22) {
  const out = [];
  const seen = new Set();
  for (const raw of candidates) {
    const clean = sanitizeText(String(raw)).replace(/[<>#]/g, '').trim();
    const key = clean.toLowerCase();
    if (!clean || clean.length < 2 || seen.has(key)) continue;
    const next = [...out, clean];
    if (estimateTagWeight(next) > maxWeight) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

function buildChapters(durationSeconds, format) {
  if (format === 'short' || durationSeconds <= 60) {
    return [
      ['0:00', 'Calm Opening'],
      [formatTs(Math.floor(durationSeconds * 0.5)), 'Deep Relaxing Moment'],
    ];
  }
  return [
    ['0:00', 'Calm Opening'],
    [formatTs(Math.floor(durationSeconds * 0.35)), 'Steady Ambient Flow'],
    [formatTs(Math.floor(durationSeconds * 0.72)), 'Peaceful Closing Fade'],
  ];
}

export function buildFullDescription({
  lead,
  spokenLines = [],
  seoTopicParagraph = '',
  chapters,
  engagementPrompt,
  hashtags,
}) {
  const chapterBlock = chapters.map(([ts, lbl]) => `${ts} ${lbl}`).join('\n');
  const cleanSpoken = Array.isArray(spokenLines)
    ? spokenLines.map((l) => sanitizeText(l)).filter(Boolean)
    : [];

  const blocks = [lead];
  if (cleanSpoken.length) {
    blocks.push('', 'Spoken Words:', ...cleanSpoken.map((l) => `- ${l}`));
  }
  if (seoTopicParagraph && sanitizeText(seoTopicParagraph)) {
    blocks.push('', sanitizeText(seoTopicParagraph));
  }
  blocks.push(
    '',
    'Chapters:',
    chapterBlock,
    '',
    'More Playlists on Quiet Heart Healing:',
    `- ${PLAYLIST_MAP.emotional.label}: ${PLAYLIST_MAP.emotional.url}`,
    `- ${PLAYLIST_MAP.sleep.label}: ${PLAYLIST_MAP.sleep.url}`,
    `- ${PLAYLIST_MAP.study.label}: ${PLAYLIST_MAP.study.url}`,
    `- ${PLAYLIST_MAP.nature.label}: ${PLAYLIST_MAP.nature.url}`,
    `- ${PLAYLIST_MAP.meditation.label}: ${PLAYLIST_MAP.meditation.url}`,
    '',
    engagementPrompt,
    '',
    hashtags.join(' ')
  );

  return sanitizeText(blocks.join('\n'));
}

export async function enrichSeoPlanWithTranscript({ seoPlan, voiceInfo, jobDir }) {
  const spokenLines = Array.isArray(voiceInfo?.lines)
    ? voiceInfo.lines.map((l) => sanitizeText(l)).filter(Boolean)
    : [];
  if (!spokenLines.length || !seoPlan) return seoPlan;

  const description = buildFullDescription({
    lead: seoPlan.lead,
    spokenLines,
    seoTopicParagraph: seoPlan.seoTopicParagraph || '',
    chapters: seoPlan.chapters || buildChapters(seoPlan.durationSeconds || 30, seoPlan.format || 'short'),
    engagementPrompt: seoPlan.engagementPrompt,
    hashtags: seoPlan.hashtags || ['#shorts'],
  });

  assertCleanCopy('seoPlan.description (with spoken transcript)', description);

  const updated = {
    ...seoPlan,
    spokenLines,
    description,
    enrichedAtUtc: new Date().toISOString(),
  };

  if (jobDir) {
    await fs.writeFile(path.join(jobDir, '02-seo-plan.json'), JSON.stringify(updated, null, 2) + '\n', 'utf8');
  }
  return updated;
}

async function generateWithGemini({ topic, format, durationSeconds, voiceMode = 'none', research, defaults }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const promptPayload = {
    topic,
    format,
    durationSeconds,
    durationLabel: formatDurationLabel(durationSeconds),
    voiceMode,
    detectedMood: defaults.audioMood,
    longTailTargets: (research.longTailTargets || []).slice(0, 8),
    topRankingKeywords: (research.rankingKeywords || []).slice(0, 14).map((k) => k.keyword),
    topAutocomplete: research.autocompleteSuggestions.slice(0, 12),
    topCompetitorTags: research.topRecurringTags.slice(0, 15).map((t) => t.tag),
    topCompetitorTitles: research.competitors.slice(0, 5).map((c) => c.title),
  };

  const guidedNote =
    voiceMode === 'guided'
      ? [
          'GUIDED VOICE SHORT SEO FOCUS:',
          '- Optimize title, descriptionLead, engagementPrompt, and pinnedComment specifically for a spoken emotional comfort YouTube Short.',
          '- For Shorts, keep title punchy and under 72 chars with #shorts at the end, and NEVER include exact second counts like (25 Seconds) in the title.',
          '- Use search-friendly pain-point phrasing and relatable hook wording so viewers searching late at night click and stay.',
          '- Keep engagementPrompt and pinnedComment encouraging an easy 1-word or emoji comment reply (e.g. "Type I am enough or drop a heart below if you needed this tonight").',
        ]
      : format === 'short'
      ? [
          'SHORTS TITLE RULE:',
          '- Keep title punchy and under 72 chars with #shorts at the end, and NEVER include exact second counts like (25 Seconds) in the title.',
        ]
      : [];

  const instruction = [
    'You are a top YouTube SEO strategist for the channel "Quiet Heart Healing" (relaxation, sleep, yoga, meditation, pain comfort, emotional comfort, study focus, 4K nature).',
    'Return ONLY valid JSON with these exact keys:',
    '{',
    '  "title": "max 92 chars, natural English, NO em-dashes, NO en-dashes, use | or : if needed",',
    '  "descriptionLead": "2 short natural human sentences describing the video and when to listen (never make medical cure claims)",',
    '  "engagementPrompt": "1 short friendly question asking viewers to comment and like",',
    '  "pinnedComment": "1 engaging pinned comment question",',
    '  "tags": ["15 to 20 targeted SEO tags"],',
    '  "hashtags": ["5 to 6 focused hashtags starting with # (always start with #shorts when format is short)"],',
    '  "thumbnailHook": "2 to 3 bold words in ALL CAPS",',
    '  "thumbnailSub": "2 to 4 words in ALL CAPS",',
    '  "thumbnailBadge": "2 to 3 words in ALL CAPS (e.g. 1 HOUR MIX or 35 SEC CALM)",',
    '  "shortHookText": "2 short lines for the first 4 seconds of a Short",',
    '  "visualQueries": ["3 short 2-4 word nature video search phrases"],',
    '  "targetPlaylistKey": "one of: sleep, study, nature, meditation, emotional"',
    '}',
    ...guidedNote,
    'STRICT STYLE RULES:',
    '- NEVER use em-dashes, en-dashes, curly quotes, or AI buzzwords (sanctuary, crafted to, designed to, nervous system, racing thoughts, soundscape, immerse yourself, serene escape, unhurried, effortless, melt away, breathtaking, tranquil, tapestry).',
    '- Write simple, direct, human English.',
    '',
    'Input data:',
    JSON.stringify(promptPayload),
  ].join('\n');

  const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: instruction }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[Stage 2] ${model} returned HTTP ${res.status}: ${errText.slice(0, 100)}`);
        continue;
      }

      const data = await res.json().catch(() => null);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
      if (!rawText) continue;
      return JSON.parse(rawText);
    } catch {
      // try next Gemini model
    }
  }
  console.warn('[Stage 2] Gemini models unavailable; using deterministic SEO planner.');
  return null;
}

/**
 * Stage 2: AI-Integrated SEO & Creative Plan across 7 distinct wellness pillars.
 */
export function buildFacebookReelCaption({ seoPlan, voiceInfo } = {}) {
  const spokenLines = Array.isArray(voiceInfo?.lines)
    ? voiceInfo.lines.map((l) => sanitizeText(l)).filter(Boolean)
    : [];
  const hookLine = spokenLines[0] || sanitizeText(String(seoPlan?.title || '').replace(/#shorts/gi, '').trim());
  const midLine = spokenLines[1] || sanitizeText(seoPlan?.lead || '').split('\n')[0] || '';
  const followCue = spokenLines.length
    ? spokenLines[spokenLines.length - 1]
    : 'If you want to listen to me again whenever nights feel heavy, tap Follow so I will be right here for you.';

  const fbTags = [
    '#EmotionalHealing',
    '#HealingAfterBetrayal',
    '#WomensHealing',
    '#OverthinkingRelief',
    '#QuietHeartHealing',
    '#Reels',
  ];

  const text = [
    hookLine,
    midLine && midLine !== hookLine ? midLine : '',
    '',
    followCue,
    '',
    fbTags.join(' '),
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();

  const cleaned = sanitizeText(text)
    .replace(/#shorts\b/gi, '')
    .replace(/\bsubscribe\b/gi, 'follow')
    .replace(/\s+\n/g, '\n')
    .trim();
  assertCleanCopy('fb.reelCaption', cleaned);
  return cleaned;
}

export async function runStage2SeoPlan({
  rootDir = null,
  topic,
  format,
  durationSeconds,
  mood,
  voiceMode = 'none',
  research,
  jobDir,
  platform = 'youtube',
}) {
  const isFacebook = String(platform || 'youtube').toLowerCase() === 'facebook';
  console.log(`\n[Stage 2] Building humanized SEO & creative plan (${format}, ${durationSeconds}s, voice=${voiceMode}, platform=${isFacebook ? 'facebook' : 'youtube'})...`);
  const defaults = inferMoodAndTheme(topic, mood);
  const durLabel = formatDurationLabel(durationSeconds);
  const effectiveRoot = rootDir || (jobDir ? path.resolve(jobDir, '..', '..') : process.cwd());
  const scriptStyle = voiceMode === 'guided' ? detectScriptStyle(topic) : 'meditation';
  const endingHook = await pickUniqueEndingHook({
    rootDir: effectiveRoot,
    format,
    scriptStyle,
    audioMood: defaults.audioMood,
    platform: isFacebook ? 'facebook' : 'youtube',
  });

  const aiPlan = await generateWithGemini({
    topic,
    format,
    durationSeconds,
    voiceMode,
    research,
    defaults,
  }).catch(() => null);
  const usedGemini = Boolean(aiPlan && aiPlan.title);

  const cleanTopicTitle = titleCase(topic);
  const fallbackTitle =
    format === 'short'
      ? `${cleanTopicTitle} | ${voiceMode === 'guided' ? 'Soft Healing Words' : 'Relax and Breathe'} #shorts`
      : `${cleanTopicTitle} | ${durLabel} for Deep Calm & Relaxation`;

  const rawTitle = sanitizeText(aiPlan?.title || fallbackTitle).slice(0, 96);
  const title =
    format === 'short' && !/#shorts/i.test(rawTitle) ? `${rawTitle.slice(0, 88)} #shorts` : rawTitle;

  const lead = sanitizeText(
    aiPlan?.descriptionLead || (format === 'short' ? defaults.defaultLeadShort : defaults.defaultLeadLong)
  );

  const engagementPrompt = sanitizeText(
    endingHook?.engagementPrompt ||
      aiPlan?.engagementPrompt ||
      (voiceMode === 'guided'
        ? "Type 'I am enough' below and subscribe if these words reached you tonight."
        : 'Where are you listening from today? Comment below, tap Like, and subscribe for daily calm.')
  );

  const pinnedComment = sanitizeText(
    endingHook?.pinnedComment ||
      aiPlan?.pinnedComment ||
      (voiceMode === 'guided'
        ? 'Drop a heart below if you needed this reminder tonight, and subscribe for daily comfort words.'
        : 'What time is it where you are watching? Drop your city below and subscribe for more relaxing mixes!')
  );

  const rawHashtags = [
    ...(Array.isArray(aiPlan?.hashtags) ? aiPlan.hashtags : []),
    ...(defaults.defaultHashtags || []),
  ]
    .map((h) => sanitizeText(String(h)).replace(/\s+/g, ''))
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`));

  const dedupedHashtags = [];
  const seenHash = new Set();
  if (format === 'short') {
    dedupedHashtags.push('#shorts');
    seenHash.add('#shorts');
  }
  for (const h of rawHashtags) {
    const key = h.toLowerCase();
    if (seenHash.has(key)) continue;
    seenHash.add(key);
    dedupedHashtags.push(h);
    if (dedupedHashtags.length >= 6) break;
  }
  const hashtags = dedupedHashtags.slice(0, 6);

  const seoTopicParagraph = defaults.seoTopicParagraph ? sanitizeText(defaults.seoTopicParagraph) : '';
  const chapters = buildChapters(durationSeconds, format);
  const description = buildFullDescription({
    lead,
    spokenLines: [],
    seoTopicParagraph,
    chapters,
    engagementPrompt,
    hashtags,
  });

  const candidateTags = [
    ...(research.longTailTargets || []).slice(0, 6),
    ...(Array.isArray(aiPlan?.tags) ? aiPlan.tags : []),
    topic,
    ...(research.rankingKeywords || []).slice(0, 12).map((k) => k.keyword),
    ...(defaults.extraSeoTags || []),
    ...research.autocompleteSuggestions.slice(0, 10),
    ...research.topRecurringTags.slice(0, 16).map((t) => t.tag),
    'quiet heart healing',
    'emotional healing',
  ];
  const tags = buildSafeTags(candidateTags, 480, 22);

  const emotionThumbPick =
    format === 'long' && (defaults.theme === 'sleep-glow' || defaults.audioMood === 'rain-piano')
      ? EMOTION_LONG_THUMBS[Math.floor(Math.random() * EMOTION_LONG_THUMBS.length)]
      : null;

  const targetPlaylistKey =
    PLAYLIST_MAP[aiPlan?.targetPlaylistKey] ? aiPlan.targetPlaylistKey : defaults.targetPlaylistKey;

  const seoPlan = {
    topic,
    format,
    durationSeconds,
    voiceMode,
    platform: isFacebook ? 'facebook' : 'youtube',
    plannerMode: usedGemini ? 'gemini-flash-latest' : 'research-deterministic',
    plannedAtUtc: new Date().toISOString(),
    title,
    description,
    lead,
    seoTopicParagraph,
    chapters,
    engagementPrompt,
    pinnedComment,
    tags,
    hashtags,
    categoryId: voiceMode === 'guided' ? '22' : '10',
    defaultLanguage: 'en',
    defaultAudioLanguage: 'en-US',
    targetPlaylist: PLAYLIST_MAP[targetPlaylistKey],
    creative: {
      audioMood: defaults.audioMood,
      theme: defaults.theme,
      topicFolder: defaults.topicFolder,
      thumbnailHook: sanitizeText(
        (emotionThumbPick ? emotionThumbPick[0] : aiPlan?.thumbnailHook) || defaults.thumbnailHook
      ).toUpperCase(),
      thumbnailSub: sanitizeText(
        (emotionThumbPick ? emotionThumbPick[1] : aiPlan?.thumbnailSub) || defaults.thumbnailSub
      ).toUpperCase(),
      thumbnailBadge: sanitizeText(
        aiPlan?.thumbnailBadge || (format === 'short' ? `${durationSeconds} SEC CALM` : durLabel.toUpperCase())
      ).toUpperCase(),
      shortHookText: sanitizeText(aiPlan?.shortHookText || defaults.shortHookText),
      endingHookId: endingHook?.id || null,
      spokenEndingHook: sanitizeText(endingHook?.spokenLine || ''),
      outroHookTitle: sanitizeText(endingHook?.title || 'SUBSCRIBE FOR DAILY PEACE').toUpperCase(),
      outroHookSub: sanitizeText(endingHook?.sub || 'COMMENT BELOW & SUBSCRIBE').toUpperCase(),
      visualQueries: [
        ...new Set([
          ...(Array.isArray(aiPlan?.visualQueries) ? aiPlan.visualQueries.slice(0, 3).map((q) => sanitizeText(q)) : []),
          ...defaults.visualQueries,
        ]),
      ],
    },
  };

  assertCleanCopy('seoPlan.title', seoPlan.title);
  assertCleanCopy('seoPlan.description', seoPlan.description);
  assertCleanCopy('seoPlan.pinnedComment', seoPlan.pinnedComment);

  const outPath = path.join(jobDir, '02-seo-plan.json');
  await fs.writeFile(outPath, JSON.stringify(seoPlan, null, 2) + '\n', 'utf8');
  console.log(
    `[Stage 2] Mode=${seoPlan.plannerMode} | Pillar=${defaults.audioMood} (${defaults.theme}) | Title="${seoPlan.title}"`
  );
  return seoPlan;
}
