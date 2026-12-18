import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'Type I am enough below, and subscribe so you never feel alone on quiet nights.',
    title: 'YOU ARE ENOUGH',
    sub: 'COMMENT BELOW & SUBSCRIBE',
    engagementPrompt: "Type 'I am enough' below and subscribe so you never feel alone on heavy nights.",
    pinnedComment: "If these words reached you tonight, type 'I am enough' below and tap subscribe for daily comfort.",
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'Drop a heart if this reached you, and tap subscribe for daily healing words.',
    title: 'HEAL STEP BY STEP',
    sub: 'DROP A HEART & SUBSCRIBE',
    engagementPrompt: 'Drop a heart below if you needed this reminder, and subscribe for daily healing words.',
    pinnedComment: 'Leave a heart in the comments if you needed this tonight, and subscribe to keep healing with us.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'Write I choose peace in the comments, and subscribe for soft comfort every night.',
    title: 'I CHOOSE PEACE',
    sub: 'COMMENT & SUBSCRIBE DAILY',
    engagementPrompt: "Write 'I choose peace' in the comments and subscribe for soft late-night comfort.",
    pinnedComment: "Reply 'I choose peace' if you are letting go tonight, and subscribe for gentle daily reminders.",
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'Tap like if your heart needed this, and subscribe so I can sit beside you tomorrow.',
    title: 'YOU ARE NOT ALONE',
    sub: 'LIKE & SUBSCRIBE FOR MORE',
    engagementPrompt: 'Tap Like if your heart needed this tonight, and subscribe for another comforting short tomorrow.',
    pinnedComment: 'Tap Like and subscribe if you want a comforting voice waiting for you tomorrow night too.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'Comment I deserve loyalty below, and subscribe to walk through healing one night at a time.',
    title: 'YOU DESERVED LOYALTY',
    sub: 'TYPE BELOW & SUBSCRIBE',
    engagementPrompt: "Comment 'I deserve loyalty' below and subscribe as you heal one quiet evening at a time.",
    pinnedComment: "Write 'I deserve loyalty' in the comments and hit subscribe so you have support every night.",
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'Share one word describing your mood tonight, and subscribe for tomorrow evening comfort.',
    title: 'TELL ME YOUR MOOD',
    sub: 'COMMENT 1 WORD & SUBSCRIBE',
    engagementPrompt: 'Share one word for how your heart feels tonight, and subscribe for tomorrow evening comfort.',
    pinnedComment: 'Drop one word for how you feel tonight and subscribe so I can reply directly to your comment.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'Leave a praying heart below, and subscribe if you want honest comfort every single day.',
    title: 'HONEST COMFORT DAILY',
    sub: 'LEAVE A HEART & SUBSCRIBE',
    engagementPrompt: 'Leave a heart below and subscribe if you want soft, honest encouragement every day.',
    pinnedComment: 'Drop a heart if this comforted your spirit, and hit subscribe for new daily encouragement.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Type Healing tonight in the comments, and hit subscribe for gentle encouragement tomorrow.',
    title: 'HEALING TONIGHT',
    sub: 'COMMENT & TAP SUBSCRIBE',
    engagementPrompt: "Type 'Healing tonight' below and subscribe for gentle evening encouragement.",
    pinnedComment: "Comment 'Healing tonight' and subscribe so tomorrow's comforting short finds you on time.",
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'Tap subscribe right now if you are rebuilding your strength, and leave a heart for someone else.',
    title: 'REBUILD YOUR STRENGTH',
    sub: 'SUBSCRIBE & LEAVE A HEART',
    engagementPrompt: 'Tap subscribe if you are rebuilding your strength, and leave a heart to encourage another woman.',
    pinnedComment: 'Subscribe if you are choosing healing, and leave a heart below for someone else hurting tonight.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'Save this short for a lonely hour, and subscribe so you always have a warm voice waiting.',
    title: 'SAVE FOR HEAVY HOURS',
    sub: 'SAVE & SUBSCRIBE NOW',
    engagementPrompt: 'Save this video for late nights and subscribe so you always have a calm voice nearby.',
    pinnedComment: 'Save this short when nights get quiet, and hit subscribe for daily comfort words.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'Tell me where you are watching from tonight, and subscribe for soft midnight support.',
    title: 'WARM MIDNIGHT SUPPORT',
    sub: 'DROP YOUR CITY & SUBSCRIBE',
    engagementPrompt: 'Tell us your country or city below and subscribe for warm midnight support.',
    pinnedComment: 'Where are you listening from tonight? Comment below and hit subscribe for daily comfort.',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'Comment I am letting go today, and subscribe to hear our next comforting short tomorrow.',
    title: 'I AM LETTING GO',
    sub: 'COMMENT & SUBSCRIBE TODAY',
    engagementPrompt: "Comment 'I am letting go' today and subscribe so you never miss our next comforting short.",
    pinnedComment: "Type 'I am letting go' if you are ready for peace, and subscribe for tomorrow's short.",
  },
  {
    id: 'sh-hb-13',
    spokenLine: 'Tap like if a weight lifted even slightly, and subscribe to grow stronger with us daily.',
    title: 'GROW STRONGER DAILY',
    sub: 'TAP LIKE & SUBSCRIBE',
    engagementPrompt: 'Tap Like if even a little weight lifted tonight, and subscribe to grow stronger with us.',
    pinnedComment: 'Tap Like and subscribe if these words eased your heart even a tiny bit tonight.',
  },
  {
    id: 'sh-hb-14',
    spokenLine: 'Write Better days ahead in the comments, and subscribe for steady warmth every evening.',
    title: 'BETTER DAYS AHEAD',
    sub: 'COMMENT & SUBSCRIBE',
    engagementPrompt: "Write 'Better days ahead' below and subscribe for steady warmth every evening.",
    pinnedComment: "Claim it in the comments: type 'Better days ahead' and subscribe for daily healing shorts.",
  },
  {
    id: 'sh-hb-15',
    spokenLine: 'Drop two hearts if you made it through today, and hit subscribe for peaceful rest.',
    title: 'YOU MADE IT TODAY',
    sub: 'DROP 2 HEARTS & SUBSCRIBE',
    engagementPrompt: 'Drop two hearts if you made it through today, and hit subscribe for peaceful evening rest.',
    pinnedComment: 'Proud of you for making it through today. Leave two hearts below and subscribe for gentle rest.',
  },
  {
    id: 'sh-hb-16',
    spokenLine: 'Reply Me if you needed these exact words, and subscribe for caring comfort each night.',
    title: 'WORDS MADE FOR YOU',
    sub: 'REPLY ME & SUBSCRIBE',
    engagementPrompt: "Reply 'Me' in the comments if these words found you on time, and subscribe for nightly comfort.",
    pinnedComment: "Reply 'Me' if you needed to hear this right now, and tap subscribe for caring comfort each night.",
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'Drop a heart if your breath slowed down, and subscribe for a new calm reset tomorrow.',
    title: 'DAILY CALM RESET',
    sub: 'DROP A HEART & SUBSCRIBE',
    engagementPrompt: 'Drop a heart if your breathing slowed down, and subscribe for a daily calm reset.',
    pinnedComment: 'Did this slow your breathing down? Leave a heart below and subscribe for daily calm resets.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'Save this twenty second reset for stressful days, and hit subscribe for daily peace.',
    title: 'SAVE FOR STRESSFUL DAYS',
    sub: 'SAVE & SUBSCRIBE DAILY',
    engagementPrompt: 'Save this short for busy days and subscribe to Quiet Heart Healing for daily peace.',
    pinnedComment: 'Save this reset for stressful moments, and subscribe for fresh calming shorts every day.',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Comment Calm below if tension eased in your shoulders, and subscribe for tonight sleep sounds.',
    title: 'LET TENSION LEAVE',
    sub: 'COMMENT CALM & SUBSCRIBE',
    engagementPrompt: "Comment 'Calm' below if your shoulders dropped, and subscribe for gentle sleep music tonight.",
    pinnedComment: "Type 'Calm' if your shoulders relaxed even slightly, and subscribe for our tonight sleep mix.",
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'Tell us your favorite sound between rain or piano, and subscribe for fresh daily mixes.',
    title: 'RAIN OR PIANO',
    sub: 'COMMENT & SUBSCRIBE',
    engagementPrompt: 'Comment Rain or Piano below and subscribe for fresh relaxing mixes every day.',
    pinnedComment: 'Which helps you relax faster, soft rain or gentle piano? Tell us below and subscribe!',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'Tap like if you feel lighter right now, and subscribe to bring calm into every day.',
    title: 'FEEL LIGHTER TODAY',
    sub: 'LIKE & SUBSCRIBE NOW',
    engagementPrompt: 'Tap Like if you feel a little lighter right now, and subscribe for daily relaxation.',
    pinnedComment: 'Tap Like if this eased your mind for 20 seconds, and subscribe for more calm daily pauses.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'Drop your city below while you unwind, and subscribe for deep sleep music tonight.',
    title: 'UNWIND TONIGHT',
    sub: 'DROP YOUR CITY & SUBSCRIBE',
    engagementPrompt: 'Drop your city in the comments and subscribe for tonight sleep music.',
    pinnedComment: 'What time is it where you are relaxing? Drop your city below and hit subscribe.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Type Rest easy in the comments if bedtime feels closer, and subscribe for calm nights.',
    title: 'REST EASY TONIGHT',
    sub: 'COMMENT & SUBSCRIBE',
    engagementPrompt: "Type 'Rest easy' below if you are getting ready for sleep, and subscribe for calm nights.",
    pinnedComment: "Write 'Rest easy' below before you put your phone down, and subscribe for nightly sleep tracks.",
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'Hit subscribe for peaceful nature pauses, and leave a leaf or wave emoji below.',
    title: 'PEACEFUL NATURE PAUSES',
    sub: 'SUBSCRIBE & COMMENT',
    engagementPrompt: 'Subscribe for peaceful nature breaks and leave a wave or leaf emoji in the comments.',
    pinnedComment: 'Subscribe for daily nature calm, and drop a wave or leaf emoji if you loved this scene.',
  },
  {
    id: 'sh-cm-09',
    spokenLine: 'Share this with someone overwhelmed today, and subscribe so peace is one tap away.',
    title: 'SHARE A CALM MOMENT',
    sub: 'SHARE & SUBSCRIBE TODAY',
    engagementPrompt: 'Share this short with someone overwhelmed today and subscribe for daily calm.',
    pinnedComment: 'Know someone having a loud day? Share this 20-second reset and subscribe for more.',
  },
  {
    id: 'sh-cm-10',
    spokenLine: 'Tap subscribe now to unlock our thirty minute evening mixes, and drop a moon below.',
    title: 'FULL SLEEP MIXES',
    sub: 'DROP A MOON & SUBSCRIBE',
    engagementPrompt: 'Drop a moon emoji below and subscribe for full 30-minute evening mixes.',
    pinnedComment: 'Leave a moon emoji below if you want our next full 30-minute sleep mix, and tap subscribe.',
  },
];

const LONG_OUTRO_HOOKS = [
  {
    id: 'lg-01',
    title: 'SUBSCRIBE FOR NIGHTLY PEACE',
    sub: 'COMMENT YOUR CITY & TAP LIKE IF THIS HELPED YOU REST',
    engagementPrompt: 'Did this video help you unwind? Tap Like, drop your city below, and subscribe for nightly sleep & healing mixes.',
    pinnedComment: 'Where in the world are you resting right now? Comment your city below and subscribe so we keep sharing peaceful nights.',
  },
  {
    id: 'lg-02',
    title: 'JOIN QUIET HEART HEALING FOR SLEEP',
    sub: 'HIT SUBSCRIBE & WRITE "PEACE" BEFORE YOU DRIFT OFF',
    engagementPrompt: 'Tap Like if you feel calmer now, subscribe to Quiet Heart Healing, and comment Peace before resting.',
    pinnedComment: "Write 'Peace' in the comments if this track eased your mind tonight, and subscribe for fresh mixes every day.",
  },
  {
    id: 'lg-03',
    title: 'KEEP THIS PLAYLIST IN YOUR NIGHTS',
    sub: 'SUBSCRIBE & TELL US: RAIN SOUNDS OR SOFT PIANO NEXT?',
    engagementPrompt: 'Would you love pure rain sounds or gentle piano next? Comment your pick below, tap Like, and subscribe.',
    pinnedComment: 'What helps you sleep fastest: steady rain on a window or warm solo piano? Reply below and subscribe!',
  },
  {
    id: 'lg-04',
    title: 'YOU DESERVE CALM, UNINTERRUPTED REST',
    sub: 'TAP SUBSCRIBE FOR DAILY EMOTIONAL COMFORT & SLEEP MUSIC',
    engagementPrompt: 'Share how long you listened in the comments, tap Like to save your spot, and subscribe for daily rest.',
    pinnedComment: 'How many minutes did it take before your mind quieted down tonight? Comment below and hit subscribe.',
  },
  {
    id: 'lg-05',
    title: 'SAVE FOR HEAVY OR SLEEPLESS NIGHTS',
    sub: 'DROP A HEART & SUBSCRIBE SO CALM IS ALWAYS READY',
    engagementPrompt: 'Save this video for sleepless hours, drop a heart below, and subscribe so gentle music is always waiting.',
    pinnedComment: 'Drop a heart if this kept you company tonight, and subscribe for new calming sessions tomorrow.',
  },
  {
    id: 'lg-06',
    title: 'NEED LONGER 1-HOUR MIXES NEXT?',
    sub: 'COMMENT "1 HOUR" & SUBSCRIBE FOR OUR NEXT RELEASE',
    engagementPrompt: 'Want an extended 1-hour version of this mood? Comment 1 Hour below, tap Like, and subscribe.',
    pinnedComment: "Type '1 Hour' below if you want a longer version of this exact mix, and tap subscribe so you catch it.",
  },
  {
    id: 'lg-07',
    title: 'BREATHE EASY & LET TODAY GO',
    sub: 'SUBSCRIBE & SHARE 1 WORD FOR HOW YOU FEEL NOW',
    engagementPrompt: 'Leave 1 word describing how you feel after listening, tap Like, and subscribe for daily calm.',
    pinnedComment: 'Before you close this tab, share 1 word for how your mind feels right now and hit subscribe.',
  },
  {
    id: 'lg-08',
    title: 'SUBSCRIBE FOR DAILY FOCUS & HEALING',
    sub: 'TURN ON NOTIFICATIONS FOR MORNING YOGA & NIGHT RAIN',
    engagementPrompt: 'Subscribe and tap the bell for both morning focus tracks and late-night healing rain.',
    pinnedComment: 'Do you listen mostly at bedtime or while studying/working? Tell us below and subscribe for both.',
  },
  {
    id: 'lg-09',
    title: 'SLEEP DEEPER EVERY SINGLE NIGHT',
    sub: 'TAP LIKE TO BOOKMARK & SUBSCRIBE FOR FRESH SOUNDS',
    engagementPrompt: 'Tap Like to add this to your liked library for quick bedtime access, and subscribe for daily releases.',
    pinnedComment: 'Tap Like so this stays in your Liked Videos for tonight, and subscribe for tomorrow evening peace.',
  },
  {
    id: 'lg-10',
    title: 'WHAT SHOULD WE CREATE NEXT?',
    sub: 'SUBSCRIBE & REQUEST YOUR FAVORITE SOUND IN COMMENTS',
    engagementPrompt: 'Request ocean waves, fireplace crackling, forest wind, or piano in the comments and subscribe.',
    pinnedComment: 'Request your favorite calming scene below (ocean, forest, rain, piano) and subscribe so we build it next.',
  },
  {
    id: 'lg-11',
    title: 'SHARE PEACE WITH SOMEONE YOU LOVE',
    sub: 'SUBSCRIBE TO QUIET HEART HEALING FOR HEART-WARMING CALM',
    engagementPrompt: 'Send this calm session to a friend having a tough week, and subscribe to stay connected.',
    pinnedComment: 'Share this with anyone needing a quiet break today, and subscribe to Quiet Heart Healing for daily comfort.',
  },
  {
    id: 'lg-12',
    title: 'THANK YOU FOR RESTING WITH US',
    sub: 'SUBSCRIBE FOR TOMORROW NIGHT RAIN & HEALING PIANO',
    engagementPrompt: 'Thank you for listening tonight. Tap Like, leave a moon emoji below, and subscribe for tomorrow night.',
    pinnedComment: 'Drop a moon emoji if you made it smoothly into rest tonight, and subscribe for tomorrow evening calm.',
  },
];

async function readUsedHooksState(dataRoot) {
  const filePath = path.join(dataRoot, USED_HOOKS_REL);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, 'utf8'));
    if (raw && typeof raw === 'object') {
      return {
        updatedAt: raw.updatedAt || null,
        recentShortHeartbreak: Array.isArray(raw.recentShortHeartbreak) ? raw.recentShortHeartbreak : [],
        recentShortCalm: Array.isArray(raw.recentShortCalm) ? raw.recentShortCalm : [],
        recentLong: Array.isArray(raw.recentLong) ? raw.recentLong : [],
      };
    }
  } catch {
    // fresh state
  }
  return {
    updatedAt: null,
    recentShortHeartbreak: [],
    recentShortCalm: [],
    recentLong: [],
  };
}

async function writeUsedHooksState(dataRoot, state) {
  const filePath = path.join(dataRoot, USED_HOOKS_REL);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
}

/**
 * Selects a non-repeating Subscribe + engagement ending hook matched to format & mood.
 */
export async function pickUniqueEndingHook({
  rootDir = process.cwd(),
  format = 'short',
  scriptStyle = 'meditation',
  audioMood = 'rain-piano',
} = {}) {
  const dataRoot = getDataRoot(rootDir);
  const state = await readUsedHooksState(dataRoot);

  let pool = LONG_OUTRO_HOOKS;
  let stateKey = 'recentLong';
  if (format === 'short') {
    if (scriptStyle === 'heartbreak-support' || audioMood === 'heartbreak-comfort') {
      pool = SHORT_HEARTBREAK_HOOKS;
      stateKey = 'recentShortHeartbreak';
    } else {
      pool = SHORT_CALM_HOOKS;
      stateKey = 'recentShortCalm';
    }
  }

  let recentIds = Array.isArray(state[stateKey]) ? state[stateKey] : [];
  let available = pool.filter((h) => !recentIds.includes(h.id));
  if (!available.length) {
    // Only reset once the entire pool has been cycled, avoiding the very last used item
    const lastId = recentIds[0] || null;
    recentIds = lastId ? [lastId] : [];
    available = pool.filter((h) => h.id !== lastId);
    if (!available.length) available = pool;
  }

  const chosen = available[Math.floor(Math.random() * available.length)] || pool[0];
  state[stateKey] = [chosen.id, ...recentIds.filter((id) => id !== chosen.id)].slice(0, pool.length);
  state.updatedAt = new Date().toISOString();
  await writeUsedHooksState(dataRoot, state).catch(() => {});

  const result = {
    id: chosen.id,
    spokenLine: sanitizeText(chosen.spokenLine || ''),
    title: sanitizeText(chosen.title || ''),
    sub: sanitizeText(chosen.sub || ''),
    engagementPrompt: sanitizeText(chosen.engagementPrompt || ''),
    pinnedComment: sanitizeText(chosen.pinnedComment || ''),
  };

  if (result.spokenLine) assertCleanCopy('endingHook.spokenLine', result.spokenLine);
  assertCleanCopy('endingHook.title', result.title);
  assertCleanCopy('endingHook.sub', result.sub);
  assertCleanCopy('endingHook.engagementPrompt', result.engagementPrompt);
  assertCleanCopy('endingHook.pinnedComment', result.pinnedComment);

  return result;
}
