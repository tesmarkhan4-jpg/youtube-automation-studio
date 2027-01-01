import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { pickUniqueEndingHook } from './ending-hooks.mjs';
import { detectScriptStyle } from './voice-engine.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { getDataRoot } from './cloud-state.mjs';

async function findLatestLongFormVideo(rootDir) {
  const candidates = [];
  const dataRoot = getDataRoot(rootDir);
  for (const base of [dataRoot, rootDir]) {
    try {
      const snap = JSON.parse(await fs.readFile(path.join(base, 'assets', 'dashboard-snapshot.json'), 'utf8'));
      for (const v of snap?.videos || []) {
        if (v?.id && v.privacyStatus === 'public' && Number(v.durationSeconds || 0) >= 180) {
          candidates.push({ id: v.id, title: v.title || 'our latest calm episode', publishedAt: v.publishedAt || '' });
        }
      }
      if (candidates.length) break;
    } catch {
      // try next
    }
  }
  if (!candidates.length) {
    try {
      const jobs = JSON.parse(await fs.readFile(path.join(dataRoot, 'assets', 'recent-cloud-jobs.json'), 'utf8'));
      for (const j of Array.isArray(jobs) ? jobs : []) {
        if (j?.format === 'long' && j?.youtubeUrl) {
          const id = String(j.youtubeUrl).split('/').pop();
          if (id) candidates.push({ id, title: j.title || 'our latest calm episode', publishedAt: j.uploadedAtUtc || '' });
        }
      }
    } catch {
      // ignore
    }
  }
  candidates.sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  return candidates[0] || null;
}

const CH2_PLAYLIST_MAP = {
  psychology: {
    id: 'PLRhCCr1gph-Y',
    label: 'Human Psychology & Quiet Confidence',
    url: 'https://www.youtube.com/playlist?list=PLRhCCr1gph-Y',
  },
  social: {
    id: 'PLRkpLmOY-zu4',
    label: 'Body Language & Social Intelligence',
    url: 'https://www.youtube.com/playlist?list=PLRkpLmOY-zu4',
  },
  essays: {
    id: 'PLEqI_yDofGoQ',
    label: 'Deep Behavioral Breakdowns',
    url: 'https://www.youtube.com/playlist?list=PLEqI_yDofGoQ',
  },
};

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

const VISUAL_THEME_POOLS = {
  'sunrise-amber': [
    'golden sunrise nature meadow',
    'morning coffee warm sunlight window',
    'autumn forest sunlight calm',
    'pastel dawn clouds sky',
    'golden hour tea table cozy',
    'warm sunlight through curtains',
    'peaceful sunrise valley mist',
    'yellow wheat field breeze sunset',
  ],
  'ocean-mist': [
    'turquoise ocean waves twilight',
    'peaceful beach sunset calm',
    'calm sea horizon morning',
    'gentle ocean shoreline dusk',
    'blue water ripples sunlight',
    'coastal cliffs misty morning',
    'soft sea foam sandy beach',
    'sailboat calm sunset ocean',
  ],
  'forest-sage': [
    'misty green forest morning',
    'calm mountain lake reflection',
    'sunlight green forest leaves',
    'peaceful waterfall nature forest',
    'mossy woodland stream calm',
    'bamboo forest gentle breeze',
    'green meadow morning dew',
    'pine trees mist sunrise',
  ],
  'velvet-lavender': [
    'twilight purple clouds sky',
    'starry night calm lake',
    'pink dusk sky horizon',
    'glowing lantern peaceful evening',
    'soft lavender field sunset',
    'crescent moon dusk clouds',
    'purple mountain twilight calm',
    'evening sky stars time lapse',
  ],
  'midnight-gold': [
    'rain on window night',
    'candlelight cozy dark',
    'warm fireplace cozy evening',
    'city lights rain window',
    'forest rain drops closeup',
    'night rain street reflection',
    'cozy lamp reading room night',
    'calm dark lake moonlight',
  ],
};

function getThemeMetadata(audioMood, captionTheme) {
  const map = {
    'ocean-ambient': { theme: 'ocean-serenity', topicFolder: 'ocean', targetPlaylistKey: 'sleep', thumbnailHook: 'OCEAN CALM', thumbnailSub: 'WAVES & SOFT CHORDS', defaultHashtags: ['#OceanWaves', '#GuidedMeditation', '#RelaxingMusic', '#CalmMind'] },
    'forest-calm': { theme: 'nature-4k', topicFolder: 'nature', targetPlaylistKey: 'nature', thumbnailHook: 'FOREST CALM', thumbnailSub: 'GENTLE MORNING WOODS', defaultHashtags: ['#ForestCalm', '#PeacefulMusic', '#NatureSounds', '#WomensCalm'] },
    'meditation-zen': { theme: 'meditation-zen', topicFolder: 'meditation', targetPlaylistKey: 'meditation', thumbnailHook: 'INNER PEACE', thumbnailSub: 'SINGING BOWLS & BREATH', defaultHashtags: ['#MeditationMusic', '#GuidedMeditation', '#Mindfulness', '#CalmMind'] },
    'healing-relief': { theme: 'healing-aurora', topicFolder: 'healing', targetPlaylistKey: 'meditation', thumbnailHook: 'GENTLE RELIEF', thumbnailSub: 'WARM HEALING CALM', defaultHashtags: ['#HealingMusic', '#StressRelief', '#RelaxingMusic', '#CalmWomen'] },
    'yoga-flow': { theme: 'yoga-sunrise', topicFolder: 'yoga', targetPlaylistKey: 'meditation', thumbnailHook: 'SOFT MORNING', thumbnailSub: 'PEACEFUL START', defaultHashtags: ['#MorningCalm', '#YogaMusic', '#PeacefulMusic', '#GentleReset'] },
    'study-focus': { theme: 'study-focus', topicFolder: 'study', targetPlaylistKey: 'study', thumbnailHook: 'CLEAR MIND', thumbnailSub: 'QUIET AMBIENT CALM', defaultHashtags: ['#DeepFocus', '#CalmMusic', '#OverthinkingRelief', '#AmbientMusic'] },
    'rain-piano': { theme: 'sleep-glow', topicFolder: 'sleep', targetPlaylistKey: 'sleep', thumbnailHook: 'RAIN & PIANO', thumbnailSub: 'SOFT NIGHT COMFORT', defaultHashtags: ['#RainSounds', '#PianoAndRain', '#SleepMusic', '#NightCalm'] },
  };
  const base = map[audioMood] || map['ocean-ambient'];
  const visualQueries = VISUAL_THEME_POOLS[captionTheme] || VISUAL_THEME_POOLS['ocean-mist'];
  return { ...base, visualQueries };
}

function defaultBadgeLabel(contentFormat, episodeNumber) {
  if (contentFormat === 'psychology') return 'HUMAN BEHAVIOR';
  if (contentFormat === 'to-the-woman') return 'TO THE WOMAN';
  if (contentFormat === 'story-episode') {
    return episodeNumber ? `STORY · EPISODE ${episodeNumber}` : 'QUIET STORY';
  }
  if (contentFormat === 'meditation-episode') {
    return episodeNumber ? `MEDITATION · EPISODE ${episodeNumber}` : 'GUIDED MEDITATION';
  }
  if (contentFormat === 'heartbreak-healing') return 'HEART TO HEART';
  return 'FOR EVERY WOMAN';
}

function inferMoodAndTheme(topic, moodOverride, contentFormatOverride = null, captionThemeOverride = null) {
  const t = `${topic} ${moodOverride || ''}`.toLowerCase();
  const explicitMood = ['rain-piano', 'ocean-ambient', 'forest-calm', 'meditation-zen', 'healing-relief', 'yoga-flow', 'study-focus'].includes(moodOverride)
    ? moodOverride
    : null;

  // Psychology & Human Behavior (Channel #2)
  if (contentFormatOverride === 'psychology' || moodOverride === 'psychology') {
    return {
      audioMood: 'study-focus',
      captionTheme: 'human-cinema',
      theme: 'study-focus',
      topicFolder: 'study',
      targetPlaylistKey: null,
      visualQueries: [
        'person thinking window night',
        'city night walking alone',
        'eye contact portrait moody',
        'coffee shop notebook thinking',
        'chess strategy closeup',
        'rainy city street lights',
        'man in suit walking',
        'confident portrait sunlight',
      ],
      shortHookText: 'Watch closely.\nMost people miss this.',
      thumbnailHook: 'HUMAN PSYCHOLOGY',
      thumbnailSub: 'QUIET TRUTH',
      defaultHashtags: ['#shorts', '#QuietSignal', '#Psychology', '#HumanBehavior', '#Mindset', '#SocialSkills'],
      extraSeoTags: [
        'quiet signal',
        'human psychology',
        'dark psychology',
        'body language',
        'social intelligence',
        'emotional control',
        'mindset shifts',
      ],
      seoTopicParagraph:
        'A sharp look at everyday human behavior, quiet confidence, and social awareness on Quiet Signal.',
      defaultLeadShort: `Most people miss this subtle detail in everyday conversations.\nWatch how human behavior actually works on Quiet Signal.`,
      defaultLeadLong: `A practical breakdown of human psychology, emotional control, and how people really think in everyday situations on Quiet Signal.`,
    };
  }

  // If caller explicitly selected a universal format, direct letter, story episode, or meditation episode, honor it strictly!
  if (explicitMood || ['to-the-woman', 'story-episode', 'meditation-episode', 'universal-women'].includes(contentFormatOverride)) {
    const chosenMood =
      explicitMood ||
      (contentFormatOverride === 'meditation-episode'
        ? 'meditation-zen'
        : contentFormatOverride === 'story-episode'
        ? 'forest-calm'
        : 'ocean-ambient');
    const chosenCaptionTheme =
      VISUAL_THEME_POOLS[captionThemeOverride]
        ? captionThemeOverride
        : chosenMood === 'yoga-flow' || chosenMood === 'healing-relief'
        ? 'sunrise-amber'
        : chosenMood === 'ocean-ambient'
        ? 'ocean-mist'
        : chosenMood === 'forest-calm'
        ? 'forest-sage'
        : chosenMood === 'meditation-zen'
        ? 'velvet-lavender'
        : 'midnight-gold';

    const meta = getThemeMetadata(chosenMood, chosenCaptionTheme);
    const playlistKey =
      contentFormatOverride === 'meditation-episode'
        ? 'meditation'
        : contentFormatOverride === 'to-the-woman' || contentFormatOverride === 'story-episode' || contentFormatOverride === 'universal-women'
        ? 'emotional'
        : meta.targetPlaylistKey;

    const formatTags =
      contentFormatOverride === 'story-episode'
        ? ['#shorts', '#CalmingStory', '#WomensStories', '#RelaxingStory', '#QuietHeartHealing']
        : contentFormatOverride === 'meditation-episode'
        ? ['#shorts', '#GuidedMeditation', '#Breathwork', '#CalmMind', '#QuietHeartHealing']
        : ['#shorts', '#WomensSupport', '#CalmWomen', '#EmotionalPeace', '#QuietHeartHealing'];

    const extraSeoTags =
      contentFormatOverride === 'story-episode'
        ? ['relaxing story for women', 'bedtime story episode', 'calm story to sleep', 'quiet heart healing', 'women peace story', 'soft spoken story']
        : contentFormatOverride === 'meditation-episode'
        ? ['guided meditation episode', 'breathing exercise calm', 'anxiety relief meditation', 'quiet heart healing', 'mindfulness for women', 'relaxation guidance']
        : ['encouragement for women', 'calm voice for women', 'overthinking relief', 'feeling behind in life', 'burnout recovery women', 'quiet heart healing'];

    return {
      audioMood: chosenMood,
      captionTheme: chosenCaptionTheme,
      theme: meta.theme,
      topicFolder: meta.topicFolder,
      targetPlaylistKey: playlistKey,
      visualQueries: meta.visualQueries,
      shortHookText: 'Pause with me.\nTake one slow breath.',
      thumbnailHook:
        contentFormatOverride === 'story-episode'
          ? 'CALMING STORY'
          : contentFormatOverride === 'meditation-episode'
          ? 'GUIDED CALM'
          : meta.thumbnailHook,
      thumbnailSub:
        contentFormatOverride === 'story-episode'
          ? 'QUIET HEART CHAPTER'
          : contentFormatOverride === 'meditation-episode'
          ? 'BREATHE & RELEASE'
          : meta.thumbnailSub,
      defaultHashtags: formatTags,
      extraSeoTags,
      seoTopicParagraph:
        contentFormatOverride === 'story-episode'
          ? 'A quiet, comforting story episode made for every woman and girl who wants a gentle pause from daily noise, pressure, and expectations.'
          : contentFormatOverride === 'meditation-episode'
          ? 'A slow, soothing guided meditation and breathing episode to soften your shoulders, quiet your mind, and help your whole body rest.'
          : 'Gentle spoken support made for every woman and girl: students, working women, mothers, single women, and wives needing a peaceful moment to breathe.',
      defaultLeadShort: `Pause for one calm minute and let this gentle voice keep you company.\nMade for every woman and girl on Quiet Heart Healing.`,
      defaultLeadLong: `Settle back into a quiet, calming session made for every woman and girl needing real rest, gentle breathing, and peaceful company.`,
    };
  }

  // 0. Heartbreak / Betrayal / Emotional Comfort for Women (warm sister-to-sister comfort, policy-safe, zero hate)
  if (
    moodOverride === 'heartbreak-comfort' ||
    contentFormatOverride === 'heartbreak-healing' ||
    /\b(betrayal|betrayed|cheated|cheating|unfaithful|infidelity|heartbreak|heartbroken|broken heart|husband|marriage pain|divorce|lonely wife|grief|crying|let go|self worth|abandoned|emotional pain)\b/.test(t)
  ) {
    const chosenCaptionTheme = VISUAL_THEME_POOLS[captionThemeOverride] ? captionThemeOverride : 'midnight-gold';
    return {
      audioMood: 'rain-piano',
      captionTheme: chosenCaptionTheme,
      theme: 'sleep-glow',
      topicFolder: 'sleep',
      targetPlaylistKey: 'emotional',
      visualQueries: VISUAL_THEME_POOLS[chosenCaptionTheme],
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

function normalizeHashtagToken(raw, maxLen = 15) {
  const cleaned = sanitizeText(String(raw || ''))
    .replace(/^#+/, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (/\b(hindi|urdu|tamil|telugu|malayalam|bangla|bengali|marathi|punjabi|gujarati|arabic)\b/i.test(cleaned)) {
    return '';
  }
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 2) return '';
  const body = words
    .map((w) => {
      if (w.length > 1 && /[A-Z]/.test(w.slice(1))) {
        return w.charAt(0).toUpperCase() + w.slice(1);
      }
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join('');
  if (body.length < 3 || body.length > maxLen) return '';
  if (/^(shorts?|youtubeshorts?|ytshorts?|fyp|foryou|foryoupage|viral|viralvideo|trending|reels?|explore|subscribe|quietsignal|quiethearthealing)$/i.test(body)) {
    return '';
  }
  return `#${body}`;
}

function hashtagsShareStem(a, b) {
  const aa = String(a || '').replace(/^#/, '').toLowerCase();
  const bb = String(b || '').replace(/^#/, '').toLowerCase();
  if (!aa || !bb) return false;
  if (aa === bb || aa.includes(bb) || bb.includes(aa)) return true;
  const prefixLen = Math.min(6, aa.length, bb.length);
  return prefixLen >= 5 && aa.slice(0, prefixLen) === bb.slice(0, prefixLen);
}

export async function pickUniqueShortHashtags({
  rootDir,
  channelKey = 'ch1',
  aiHashtags = [],
  research = null,
  topic = '',
  defaultHashtags = [],
  persist = true,
}) {
  const dataRoot = getDataRoot(rootDir);
  const statePath = path.join(dataRoot, 'assets', 'used-hashtags.json');
  let state = { ch1: [], ch2: [] };
  try {
    const parsed = JSON.parse(await fs.readFile(statePath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      state = {
        ch1: Array.isArray(parsed.ch1) ? parsed.ch1 : [],
        ch2: Array.isArray(parsed.ch2) ? parsed.ch2 : [],
      };
    }
  } catch {
    // fresh history
  }

  const chKey = channelKey === 'ch2' ? 'ch2' : 'ch1';
  const recentPairs = (state[chKey] || []).slice(0, 3);
  const recentUsed = new Set(recentPairs.flat().map((h) => String(h || '').toLowerCase()));

  const keywordPhrases = [
    ...(Array.isArray(research?.rankingKeywords) ? research.rankingKeywords.slice(0, 10).map((k) => k.keyword) : []),
    ...(Array.isArray(research?.topRecurringTags) ? research.topRecurringTags.slice(0, 8).map((t) => t.tag) : []),
  ];

  const topicWords = sanitizeText(String(topic || ''))
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(that|with|from|your|this|what|when|make|more|into|they|their|about|how|why|the|and|for|you|are|not|will|can|someone|people)$/i.test(w));
  const topicFallbacks = [];
  if (topicWords.length >= 2) topicFallbacks.push(`${topicWords[0]} ${topicWords[1]}`);
  if (topicWords.length >= 1) topicFallbacks.push(topicWords[0]);

  const rawCandidates = [
    ...(Array.isArray(aiHashtags) ? aiHashtags : []),
    ...keywordPhrases,
    ...topicFallbacks,
    ...(Array.isArray(defaultHashtags) ? defaultHashtags : []),
    ...(chKey === 'ch2'
      ? ['#HumanBehavior', '#BodyLanguage', '#PsychologyFacts', '#SocialSkills', '#PowerDynamics', '#EmotionalIQ']
      : ['#EmotionalHealing', '#SelfWorth', '#InnerPeace', '#CalmMind', '#HealingWords', '#OverthinkingRelief']),
  ];

  const candidates = [];
  const seen = new Set();
  for (const raw of rawCandidates) {
    const tag = normalizeHashtagToken(raw, 15);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(tag);
  }

  // Prefer 2 fresh, non-repeated, non-overlapping short topic hashtags (total suffix <= 38 chars)
  const canPickWith = (pickedList, candidate) => {
    if (pickedList.some((c) => hashtagsShareStem(c, candidate))) return false;
    const suffixLen = ['#shorts', ...pickedList, candidate].join(' ').length;
    return suffixLen <= 38;
  };

  const chosen = [];
  for (const tag of candidates) {
    if (!recentUsed.has(tag.toLowerCase()) && canPickWith(chosen, tag)) {
      chosen.push(tag);
      if (chosen.length >= 2) break;
    }
  }
  if (chosen.length < 2) {
    for (const tag of candidates) {
      if (canPickWith(chosen, tag)) {
        chosen.push(tag);
        if (chosen.length >= 2) break;
      }
    }
  }

  if (persist && chosen.length >= 1) {
    state[chKey] = [chosen, ...(state[chKey] || [])].slice(0, 12);
    try {
      await fs.mkdir(path.dirname(statePath), { recursive: true });
      await fs.writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
    } catch {
      // non-fatal persistence failure
    }
  }

  return ['#shorts', ...chosen.slice(0, 2)];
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
    if (/\b(hindi|urdu|tamil|telugu|malayalam|bangla|bengali|marathi|punjabi|gujarati|arabic)\b/i.test(clean)) continue;
    const next = [...out, clean];
    if (estimateTagWeight(next) > maxWeight) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

function buildChapters(durationSeconds, format, voiceMode = 'none', channelKey = 'ch1') {
  if (channelKey === 'ch2') {
    if (format === 'short' || durationSeconds <= 60) {
      return [
        ['0:00', 'The Quiet Signal'],
        [formatTs(Math.floor(durationSeconds * 0.5)), 'Core Psychology Insight'],
      ];
    }
    return [
      ['0:00', 'Opening Signal'],
      [formatTs(Math.floor(durationSeconds * 0.3)), 'Behavioral Breakdown'],
      [formatTs(Math.floor(durationSeconds * 0.65)), 'Real-World Pattern'],
      [formatTs(Math.floor(durationSeconds * 0.85)), 'Key Takeaway'],
    ];
  }
  if (format === 'short' || durationSeconds <= 60) {
    return [
      ['0:00', 'Calm Opening'],
      [formatTs(Math.floor(durationSeconds * 0.5)), 'Deep Relaxing Moment'],
    ];
  }
  if (voiceMode === 'episode') {
    return [
      ['0:00', 'Warm Welcome'],
      [formatTs(Math.floor(durationSeconds * 0.25)), 'Deepening Calm'],
      [formatTs(Math.floor(durationSeconds * 0.55)), 'Gentle Reflection'],
      [formatTs(Math.floor(durationSeconds * 0.80)), 'Closing & Next Episode'],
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
  includeChannelPlaylists = true,
  channelKey = 'ch1',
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
  blocks.push('', 'Chapters:', chapterBlock);
  if (channelKey === 'ch2') {
    blocks.push(
      '',
      'More Playlists on Quiet Signal:',
      `- ${CH2_PLAYLIST_MAP.psychology.label}: ${CH2_PLAYLIST_MAP.psychology.url}`,
      `- ${CH2_PLAYLIST_MAP.social.label}: ${CH2_PLAYLIST_MAP.social.url}`,
      `- ${CH2_PLAYLIST_MAP.essays.label}: ${CH2_PLAYLIST_MAP.essays.url}`
    );
  } else if (includeChannelPlaylists) {
    blocks.push(
      '',
      'More Playlists on Quiet Heart Healing:',
      `- ${PLAYLIST_MAP.emotional.label}: ${PLAYLIST_MAP.emotional.url}`,
      `- ${PLAYLIST_MAP.sleep.label}: ${PLAYLIST_MAP.sleep.url}`,
      `- ${PLAYLIST_MAP.study.label}: ${PLAYLIST_MAP.study.url}`,
      `- ${PLAYLIST_MAP.nature.label}: ${PLAYLIST_MAP.nature.url}`,
      `- ${PLAYLIST_MAP.meditation.label}: ${PLAYLIST_MAP.meditation.url}`
    );
  }
  blocks.push('', engagementPrompt, '', hashtags.join(' '));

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
    chapters:
      seoPlan.chapters ||
      buildChapters(seoPlan.durationSeconds || 30, seoPlan.format || 'short', seoPlan.voiceMode || 'none', seoPlan.channelKey || 'ch1'),
    engagementPrompt: seoPlan.engagementPrompt,
    hashtags: seoPlan.hashtags || ['#shorts'],
    includeChannelPlaylists: seoPlan.channelKey !== 'ch2',
    channelKey: seoPlan.channelKey || 'ch1',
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

async function generateWithGemini({ topic, format, durationSeconds, voiceMode = 'none', research, defaults, channelKey = 'ch1' }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const isCh2 = channelKey === 'ch2';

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

  const guidedNote = isCh2
    ? [
        'QUIET SIGNAL (HUMAN PSYCHOLOGY & LIFE WISDOM) OUTLIER SEO FOCUS:',
        '- Optimize for a sharp, real-human creator channel named "Quiet Signal" covering psychology, power dynamics, body language, social intelligence, emotional maturity, and high-value life wisdom.',
        '- Model winning 20x-100x outlier titles: tension/curiosity hook under 62 chars before #shorts, NO filler suffix like "| Human Psychology" or "| Quiet Signal". Examples: "Why Powerful People Ignore Your Compliments #shorts", "The Biggest Sign Someone Secretly Dislikes You #shorts".',
        format === 'short'
          ? '- Return EXACTLY 3 unique, high-ranking hashtags for this Short: "#shorts" first + 2 topic-specific high-search hashtags tailored to this video (NO generic filler like #fyp/#viral, and do NOT waste a slot on #QuietSignal).'
          : '- Keep title sharp, credible, and curiosity-driven.',
      ]
    : voiceMode === 'guided'
      ? [
          'GUIDED VOICE SHORT SEO FOCUS:',
          '- Optimize title, descriptionLead, engagementPrompt, and pinnedComment specifically for a spoken emotional comfort YouTube Short.',
          '- For Shorts, keep title punchy and under 72 chars with #shorts at the end, and NEVER include exact second counts like (25 Seconds) in the title.',
          '- NEVER output vague generic titles like "You Are Not Alone Tonight" or "Relaxing Video". ALWAYS use a specific high-CTR emotional hook such as "To the Woman Who...", "Stop Overthinking at 2 AM...", "Episode N: ...", or "Meditation Episode N: ...".',
          '- Keep engagementPrompt and pinnedComment encouraging an easy 1-word or emoji comment reply plus Like, Share, and Subscribe.',
        ]
      : format === 'short'
      ? [
          'SHORTS TITLE RULE:',
          '- Keep title punchy and under 72 chars with #shorts at the end, and NEVER include exact second counts like (25 Seconds) in the title.',
        ]
      : [];

  const instruction = [
    isCh2
      ? 'You are a top YouTube SEO strategist for the channel "Quiet Signal" (human psychology, social behavior, body language, quiet confidence, emotional control).'
      : 'You are a top YouTube SEO strategist for the channel "Quiet Heart Healing" (relaxation, sleep, yoga, meditation, pain comfort, emotional comfort, study focus, 4K nature).',
    'Return ONLY valid JSON with these exact keys:',
    '{',
    format === 'short'
      ? '  "title": "STRICTLY max 55 chars, complete natural sentence (no hashtags in title), front-load top keyword, curiosity hook, NO em-dashes, NO en-dashes",'
      : '  "title": "max 92 chars, front-load the top high-intent keyword naturally, curiosity/pattern-interrupt hook, NO em-dashes, NO en-dashes, use | or : if needed",',
    '  "descriptionLead": "2 short natural human sentences weaving the top 2 ranking long-tail keywords naturally for YouTube Search snippet ranking (never make medical cure claims)",',
    '  "engagementPrompt": "1 short friendly question asking viewers to comment and like",',
    '  "pinnedComment": "1 engaging pinned comment question",',
    '  "tags": ["15 to 20 targeted SEO tags"],',
    format === 'short'
      ? '  "hashtags": ["EXACTLY 3 hashtags: #shorts first + 2 unique topic-specific high-ranking hashtags (NO #fyp/#viral/#trending, NO brand tag slot)"],'
      : isCh2
      ? '  "hashtags": ["EXACTLY 5 focused hashtags starting with #: 3 high-volume discovery tags + 1 specific topic tag + #QuietSignal"],'
      : '  "hashtags": ["EXACTLY 5 focused hashtags starting with #: 3 high-volume discovery tags + 1 specific topic tag + #QuietHeartHealing"],',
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
  contentFormat = null,
  captionTheme = null,
  episodeNumber = null,
  nextTeaser = null,
  research,
  jobDir,
  platform = 'youtube',
  channelKey = 'ch1',
}) {
  const isCh2 = channelKey === 'ch2';
  const isFacebook = String(platform || 'youtube').toLowerCase() === 'facebook';
  const effContentFormat = contentFormat || (isCh2 ? 'psychology' : detectScriptStyle(topic));
  console.log(`\n[Stage 2] Building humanized SEO & creative plan (${format}, ${durationSeconds}s, voice=${voiceMode}, style=${effContentFormat}, channel=${channelKey}, platform=${isFacebook ? 'facebook' : 'youtube'})...`);
  const defaults = inferMoodAndTheme(topic, mood, effContentFormat, captionTheme);
  const resolvedCaptionTheme = isCh2
    ? 'human-cinema'
    : captionTheme && VISUAL_THEME_POOLS[captionTheme]
    ? captionTheme
    : defaults.captionTheme || (defaults.audioMood === 'ocean-ambient' ? 'ocean-mist' : defaults.audioMood === 'forest-calm' ? 'forest-sage' : defaults.audioMood === 'meditation-zen' ? 'velvet-lavender' : defaults.audioMood === 'yoga-flow' ? 'sunrise-amber' : 'midnight-gold');
  const badgeLabel = defaultBadgeLabel(effContentFormat, episodeNumber);
  const durLabel = formatDurationLabel(durationSeconds);
  const effectiveRoot = rootDir || (jobDir ? path.resolve(jobDir, '..', '..') : process.cwd());
  const scriptStyle = ['guided', 'episode'].includes(voiceMode) ? detectScriptStyle(topic, effContentFormat) : 'meditation';
  const endingHook = await pickUniqueEndingHook({
    rootDir: effectiveRoot,
    format,
    scriptStyle,
    audioMood: defaults.audioMood,
    contentFormat: effContentFormat,
    episodeNumber,
    nextTeaser,
    platform: isFacebook ? 'facebook' : 'youtube',
  });

  const aiPlan = await generateWithGemini({
    topic,
    format,
    durationSeconds,
    voiceMode,
    research,
    defaults,
    channelKey,
  }).catch(() => null);
  const usedGemini = Boolean(aiPlan && aiPlan.title);

  let hashtags;
  if (format === 'short') {
    hashtags = await pickUniqueShortHashtags({
      rootDir: effectiveRoot,
      channelKey,
      aiHashtags: aiPlan?.hashtags,
      research,
      topic,
      defaultHashtags: defaults.defaultHashtags,
    });
  } else {
    const rawHashtags = [
      ...(Array.isArray(aiPlan?.hashtags) ? aiPlan.hashtags : []),
      ...(defaults.defaultHashtags || []),
    ]
      .map((h) => sanitizeText(String(h)).replace(/\s+/g, ''))
      .filter(Boolean)
      .map((h) => (h.startsWith('#') ? h : `#${h}`));

    const dedupedHashtags = [];
    const seenHash = new Set();
    const brandTag = isCh2 ? '#QuietSignal' : '#QuietHeartHealing';
    for (const h of rawHashtags) {
      const key = h.toLowerCase();
      if (seenHash.has(key) || key === brandTag.toLowerCase()) continue;
      seenHash.add(key);
      dedupedHashtags.push(h);
      if (dedupedHashtags.length >= 4) break;
    }
    if (!seenHash.has(brandTag.toLowerCase())) {
      dedupedHashtags.push(brandTag);
    }
    hashtags = dedupedHashtags.slice(0, 5);
  }

  const cleanTopicTitle = titleCase(topic);
  const fallbackTitle =
    isCh2
      ? format === 'short'
        ? `${cleanTopicTitle.slice(0, 48)}`
        : `${cleanTopicTitle.slice(0, 56)} | Human Behavior Breakdown`
      : effContentFormat === 'story-episode' && episodeNumber
      ? `Episode ${episodeNumber}: ${cleanTopicTitle.replace(/^Episode \d+:?\s*/i, '').slice(0, 48)} | ${format === 'short' ? 'Calming Story' : `${durLabel} Calming Story`}`
      : effContentFormat === 'meditation-episode' && episodeNumber
      ? `Meditation Episode ${episodeNumber}: ${cleanTopicTitle.replace(/^Meditation Episode \d+:?\s*/i, '').slice(0, 40)} | ${format === 'short' ? 'Guided Calm' : `${durLabel} Guided Relaxation`}`
      : format === 'short'
      ? `${cleanTopicTitle.slice(0, 52)}`
      : `${cleanTopicTitle.slice(0, 56)} | ${durLabel} for Deep Calm & Relaxation`;

  const rawTitle = sanitizeText(aiPlan?.title || fallbackTitle).slice(0, 96);
  let title = rawTitle;
  if (format === 'short') {
    const cleanBaseTitle = rawTitle
      .replace(/#\S+/g, '')
      .replace(/[|\-:]\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const tagSuffix = hashtags.join(' ');
    const maxBaseLen = Math.max(24, 96 - tagSuffix.length - 1);
    let trimmedBase = cleanBaseTitle;
    if (trimmedBase.length > maxBaseLen) {
      const cut = trimmedBase.slice(0, maxBaseLen);
      const lastSpace = cut.lastIndexOf(' ');
      trimmedBase = (lastSpace > 18 ? cut.slice(0, lastSpace) : cut).replace(/[.,:;|!?-]+$/, '').trim();
    }
    const DANGLING_RE = /\s+(in|on|at|to|for|of|with|by|from|the|a|an|and|or|but|as|when|that|this|your|their)$/i;
    while (DANGLING_RE.test(trimmedBase) && trimmedBase.split(/\s+/).length > 4) {
      trimmedBase = trimmedBase.replace(DANGLING_RE, '').trim();
    }
    title = sanitizeText(`${trimmedBase} ${tagSuffix}`.trim()).slice(0, 98);
  }

  const lead = sanitizeText(
    aiPlan?.descriptionLead || (format === 'short' ? defaults.defaultLeadShort : defaults.defaultLeadLong)
  );

  const latestLong = format === 'short' && !isCh2 ? await findLatestLongFormVideo(effectiveRoot).catch(() => null) : null;
  const crossLinkLine = latestLong
    ? `Need a deeper calm session tonight? Listen to our full episode here: https://youtu.be/${latestLong.id}`
    : '';

  const rawEngagement = sanitizeText(
    endingHook?.engagementPrompt ||
      aiPlan?.engagementPrompt ||
      (['guided', 'episode'].includes(voiceMode)
        ? 'Tap like to save, comment a heart below, share with a friend, and subscribe to listen again tomorrow.'
        : 'Where are you listening from today? Like, comment below, share with a friend, and subscribe for daily calm.')
  );
  const engagementPrompt = crossLinkLine ? `${rawEngagement}\n\n${crossLinkLine}` : rawEngagement;

  const rawPinned = sanitizeText(
    endingHook?.pinnedComment ||
      aiPlan?.pinnedComment ||
      (['guided', 'episode'].includes(voiceMode)
        ? 'Drop a quiet heart below if you needed this calm moment today. Like, share with a friend, and subscribe to listen again soon.'
        : 'What time is it where you are watching? Drop your city below, like, share, and subscribe for more relaxing mixes!')
  );
  const pinnedComment = crossLinkLine ? `${rawPinned} Full calm video: https://youtu.be/${latestLong.id}` : rawPinned;

  const seoTopicParagraph = defaults.seoTopicParagraph ? sanitizeText(defaults.seoTopicParagraph) : '';
  const chapters = buildChapters(durationSeconds, format, voiceMode, channelKey);
  const description = buildFullDescription({
    lead,
    spokenLines: [],
    seoTopicParagraph,
    chapters,
    engagementPrompt,
    hashtags,
    includeChannelPlaylists: !isCh2,
    channelKey,
  });

  const rawTags = [
    ...(research.longTailTargets || []).slice(0, 6),
    ...(Array.isArray(aiPlan?.tags) ? aiPlan.tags : []),
    topic,
    ...(research.rankingKeywords || []).slice(0, 12).map((k) => k.keyword),
    ...(defaults.extraSeoTags || []),
    ...research.autocompleteSuggestions.slice(0, 10),
    ...research.topRecurringTags.slice(0, 16).map((t) => t.tag),
    ...(isCh2 ? ['quiet signal', 'human psychology', 'mindset'] : ['quiet heart healing', 'emotional healing']),
  ];
  const candidateTags = isCh2
    ? rawTags.filter((tg) => !/\b(sleep|rain|piano|healing|stress relief music|calming voice for anxiety)\b/i.test(String(tg)))
    : rawTags;
  const tags = buildSafeTags(candidateTags, 480, 22);

  const emotionThumbPick =
    format === 'long' && !isCh2 && voiceMode !== 'episode' && (defaults.theme === 'sleep-glow' || defaults.audioMood === 'rain-piano')
      ? EMOTION_LONG_THUMBS[Math.floor(Math.random() * EMOTION_LONG_THUMBS.length)]
      : null;

  const ch2Playlist =
    format === 'long'
      ? CH2_PLAYLIST_MAP.essays
      : /body language|room|trust|respect|intentions/i.test(topic)
      ? CH2_PLAYLIST_MAP.social
      : CH2_PLAYLIST_MAP.psychology;

  const targetPlaylistKey = isCh2
    ? null
    : PLAYLIST_MAP[aiPlan?.targetPlaylistKey]
    ? aiPlan.targetPlaylistKey
    : defaults.targetPlaylistKey;

  const seoPlan = {
    topic,
    format,
    durationSeconds,
    voiceMode,
    channelKey,
    contentFormat: effContentFormat,
    episodeNumber: episodeNumber || null,
    nextTeaser: nextTeaser ? sanitizeText(nextTeaser) : null,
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
    categoryId: isCh2 ? '27' : ['guided', 'episode', 'intro'].includes(voiceMode) ? '22' : '10',
    defaultLanguage: 'en',
    defaultAudioLanguage: 'en-US',
    targetPlaylist: isCh2 ? ch2Playlist : targetPlaylistKey ? PLAYLIST_MAP[targetPlaylistKey] : null,
    creative: {
      audioMood: defaults.audioMood,
      theme: defaults.theme,
      captionTheme: resolvedCaptionTheme,
      contentFormat: effContentFormat,
      episodeNumber: episodeNumber || null,
      nextTeaser: nextTeaser ? sanitizeText(nextTeaser) : null,
      badgeLabel: sanitizeText(badgeLabel),
      topicFolder: defaults.topicFolder,
      thumbnailHook: sanitizeText(
        (emotionThumbPick ? emotionThumbPick[0] : aiPlan?.thumbnailHook) || defaults.thumbnailHook
      ).toUpperCase(),
      thumbnailSub: sanitizeText(
        (emotionThumbPick ? emotionThumbPick[1] : aiPlan?.thumbnailSub) || defaults.thumbnailSub
      ).toUpperCase(),
      thumbnailBadge: sanitizeText(
        aiPlan?.thumbnailBadge || (format === 'short' ? `${durationSeconds} SEC CALM` : episodeNumber ? `EPISODE ${episodeNumber}` : durLabel.toUpperCase())
      ).toUpperCase(),
      shortHookText: sanitizeText(aiPlan?.shortHookText || defaults.shortHookText),
      endingHookId: endingHook?.id || null,
      spokenEndingHook: sanitizeText(endingHook?.spokenLine || ''),
      actionBarText: sanitizeText(endingHook?.actionBarText || 'Like to save · Comment below · Share with a friend · Subscribe for tomorrow'),
      outroHookTitle: sanitizeText(endingHook?.title || 'LIKE, COMMENT, SHARE & SUBSCRIBE').toUpperCase(),
      outroHookSub: sanitizeText(endingHook?.sub || 'LIKE · COMMENT · SHARE · SUBSCRIBE').toUpperCase(),
      visualQueries: isCh2
        ? defaults.visualQueries
        : [
            ...new Set([
              ...defaults.visualQueries,
              ...(Array.isArray(aiPlan?.visualQueries) ? aiPlan.visualQueries.slice(0, 2).map((q) => sanitizeText(q)) : []),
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
