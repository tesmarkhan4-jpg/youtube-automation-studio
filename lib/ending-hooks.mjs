import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'If you want to listen to me again whenever your heart feels heavy, click the subscribe button so I will be right here for you.',
    title: 'LISTEN TO ME AGAIN',
    sub: 'TAP SUBSCRIBE · I AM HERE',
    engagementPrompt: 'If you want to listen to me again whenever nights feel heavy, tap subscribe so my voice is always waiting for you.',
    pinnedComment: 'If my voice eased tonight even slightly and you want to hear me again tomorrow, tap subscribe and stay close.',
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'If my voice softened your night and you want to hear me again tomorrow, tap subscribe before you close your eyes.',
    title: 'HEAR ME AGAIN TOMORROW',
    sub: 'TAP SUBSCRIBE TO STAY CLOSE',
    engagementPrompt: 'If my voice softened your night and you want to hear me again tomorrow, tap subscribe before you rest.',
    pinnedComment: 'Want a soft voice waiting beside you tomorrow night too? Tap subscribe so we never lose touch.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'Whenever loneliness returns and you want someone to talk to you again, press subscribe so you never lose this quiet space.',
    title: 'NEVER LOSE THIS SPACE',
    sub: 'PRESS SUBSCRIBE FOR COMFORT',
    engagementPrompt: 'Whenever loneliness returns and you want someone to talk to you again, press subscribe to keep this quiet space near.',
    pinnedComment: 'Whenever nights turn quiet and lonely, press subscribe so my voice is always easy to find again.',
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'If you want me keeping you company through your healing nights, tap the subscribe button and stay right here beside me.',
    title: 'HEAL RIGHT BESIDE ME',
    sub: 'TAP SUBSCRIBE · STAY NEAR',
    engagementPrompt: 'If you want me keeping you company while you heal, tap subscribe and stay right here beside me.',
    pinnedComment: 'I am glad you paused here tonight. Tap subscribe if you want me keeping you company tomorrow evening too.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'If you felt understood tonight and want to talk with me again soon, click subscribe so tomorrow night finds you gently.',
    title: 'FEEL UNDERSTOOD AGAIN',
    sub: 'CLICK SUBSCRIBE · QUIET HEART',
    engagementPrompt: 'If you felt understood tonight and want to talk with me again soon, click subscribe so tomorrow finds you.',
    pinnedComment: 'Want to talk with me again when the house goes quiet? Click subscribe and tell me one word for how you feel tonight.',
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'When two in the morning feels too quiet, tap subscribe so my voice is already waiting right here to breathe with you again.',
    title: 'HERE AT 2 AM FOR YOU',
    sub: 'TAP SUBSCRIBE · BREATHE AGAIN',
    engagementPrompt: 'When 2 AM feels too quiet, tap subscribe so my voice is already waiting to breathe with you again.',
    pinnedComment: 'So you never have to search for calm at 2 AM, tap subscribe and keep this voice right beside you.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'If these words calmed your tired chest and you want to listen again tomorrow, gently tap the subscribe button before you sleep.',
    title: 'CALM YOUR TIRED CHEST',
    sub: 'TAP SUBSCRIBE BEFORE SLEEP',
    engagementPrompt: 'If these words calmed your tired chest and you want to listen again tomorrow, tap subscribe before you sleep.',
    pinnedComment: 'Did your breathing slow down tonight? Tap subscribe if you would love to listen to me again tomorrow.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Whenever broken trust or old memories hurt again, click subscribe so you can come straight back and listen to me softly.',
    title: 'COME STRAIGHT BACK',
    sub: 'CLICK SUBSCRIBE · SAFE PLACE',
    engagementPrompt: 'Whenever broken trust or old memories hurt again, click subscribe so you can come straight back to my voice.',
    pinnedComment: 'When heavy memories come back without warning, tap subscribe so you know right where to find calm.',
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'If you want daily reassurance reminding you that you are still enough, press subscribe so I can sit with you every evening.',
    title: 'YOU ARE STILL ENOUGH',
    sub: 'PRESS SUBSCRIBE · EVERY NIGHT',
    engagementPrompt: 'If you want daily reassurance reminding you that you are still enough, press subscribe to hear from me every evening.',
    pinnedComment: 'Press subscribe if you want a warm reminder every evening that you are still more than enough.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'If you are healing after divorce or feeling unseen and want to hear me again, click subscribe so we walk forward together.',
    title: 'WALK FORWARD TOGETHER',
    sub: 'CLICK SUBSCRIBE · NEW CHAPTER',
    engagementPrompt: 'If you are healing after divorce and want to hear me again, click subscribe so we can walk forward together.',
    pinnedComment: 'Starting over takes quiet courage. Tap subscribe if you want my voice walking beside you through this chapter.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'Before you scroll away, tap subscribe only if you want a warm friend talking directly to your heart again tomorrow.',
    title: 'A FRIEND FOR YOUR HEART',
    sub: 'TAP SUBSCRIBE IF IT HELPED',
    engagementPrompt: 'Tap subscribe only if you want a warm friend talking directly to your heart again tomorrow night.',
    pinnedComment: 'No pressure ever. Tap subscribe only if my words helped you breathe easier and you want to listen again.',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'Whenever mental stress gets too loud and you want to hear my calm voice again, press the subscribe button so I am one tap away.',
    title: 'ONE TAP FROM CALM',
    sub: 'SUBSCRIBE FOR QUIET NIGHTS',
    engagementPrompt: 'Whenever mental stress gets too loud and you want to hear my voice again, subscribe so calm is one tap away.',
    pinnedComment: 'So calm is always one tap away when stress builds up, subscribe and keep this corner close.',
  },
  {
    id: 'sh-hb-13',
    spokenLine: 'If today left you completely exhausted and you want to listen to me again next time, tap subscribe and rest easy tonight.',
    title: 'FOR EXHAUSTED DAYS',
    sub: 'TAP SUBSCRIBE & REST EASY',
    engagementPrompt: 'If today left you exhausted and you want to listen to me again next time, tap subscribe and rest easy.',
    pinnedComment: 'Hope tonight feels lighter after listening. Tap subscribe if you want to hear me again next time life feels heavy.',
  },
  {
    id: 'sh-hb-14',
    spokenLine: 'You deserve gentle company on painful nights. Click subscribe if you want me right here talking you through healing again.',
    title: 'GENTLE NIGHT COMPANY',
    sub: 'CLICK SUBSCRIBE · HEAL WITH ME',
    engagementPrompt: 'You deserve gentle company on painful nights. Click subscribe if you want me talking you through healing again.',
    pinnedComment: 'You do not have to carry painful nights by yourself. Click subscribe to listen to me again tomorrow.',
  },
  {
    id: 'sh-hb-15',
    spokenLine: 'If my voice made you feel less alone for even one minute, press subscribe so you can listen to me again whenever you need.',
    title: 'FEEL LESS ALONE',
    sub: 'PRESS SUBSCRIBE ANYTIME',
    engagementPrompt: 'If my voice made you feel less alone even for a minute, press subscribe so you can listen again whenever you need.',
    pinnedComment: 'If these words made you feel less alone for even a minute, press subscribe and leave a quiet note below if you like.',
  },
  {
    id: 'sh-hb-16',
    spokenLine: 'Stay part of this quiet circle. Tap the subscribe button if you want to hear my voice comforting you again every single night.',
    title: 'STAY IN THIS CIRCLE',
    sub: 'TAP SUBSCRIBE · DAILY COMFORT',
    engagementPrompt: 'Tap subscribe if you want to hear my voice comforting you again every single night.',
    pinnedComment: 'Always grateful to sit beside you. Tap subscribe if you want my voice waiting here tomorrow night too.',
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'If you want to listen to me again after another long day, tap the subscribe button so calm is always waiting for you.',
    title: 'CALM AFTER LONG DAYS',
    sub: 'TAP SUBSCRIBE · LISTEN AGAIN',
    engagementPrompt: 'If you want to listen to me again after another long day, tap subscribe so calm is always waiting.',
    pinnedComment: 'Did this slow your breathing down? Tap subscribe if you want to listen to me again tomorrow.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'If this peaceful pause helped your mind rest and you want more from me tomorrow, click subscribe before you scroll on.',
    title: 'REST YOUR MIND DAILY',
    sub: 'CLICK SUBSCRIBE FOR CALM',
    engagementPrompt: 'If this helped your mind rest and you want more tomorrow, click subscribe to keep this space close.',
    pinnedComment: 'Click subscribe if you would love to come back and breathe here with me again tomorrow.',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Whenever stress builds up and you want to hear my voice again, press subscribe so you can always find your way back here.',
    title: 'FIND YOUR WAY BACK',
    sub: 'PRESS SUBSCRIBE · STAY CALM',
    engagementPrompt: 'Whenever stress builds up and you want to hear my voice again, press subscribe so this space is easy to find.',
    pinnedComment: 'Press subscribe so you can always find your way back whenever daily noise feels too loud.',
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'If soft rain and my voice helped you exhale tonight, tap subscribe so we can breathe together again tomorrow evening.',
    title: 'BREATHE AGAIN TOMORROW',
    sub: 'TAP SUBSCRIBE · RAIN & CALM',
    engagementPrompt: 'If soft rain and my voice helped you exhale, tap subscribe so we can breathe together again tomorrow.',
    pinnedComment: 'Soft rain or warm piano, which calmed you most? Tap subscribe if you want to listen again tomorrow.',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'If you want a calm minute with me whenever life feels rushed, click the subscribe button and keep me nearby.',
    title: 'KEEP CALM NEARBY',
    sub: 'CLICK SUBSCRIBE · DAILY PAUSE',
    engagementPrompt: 'If you want a calm minute with me whenever life feels rushed, click subscribe and keep us nearby.',
    pinnedComment: 'Click subscribe so a quiet minute is always waiting whenever life speeds up.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'Before you put your phone down, tap subscribe if you want to listen to me again while you wind down tomorrow night.',
    title: 'WIND DOWN WITH ME',
    sub: 'TAP SUBSCRIBE · QUIET NIGHTS',
    engagementPrompt: 'Tap subscribe if you want to listen to me again while winding down tomorrow night.',
    pinnedComment: 'What time is it where you are resting tonight? Tap subscribe to listen again tomorrow evening.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Whenever you need to slow your thoughts and hear a gentle voice again, press subscribe so I am waiting right here for you.',
    title: 'WAITING RIGHT HERE',
    sub: 'PRESS SUBSCRIBE · REST EASY',
    engagementPrompt: 'Whenever you need a gentle voice again, press subscribe so I am always waiting right here.',
    pinnedComment: 'Sleep softly tonight, and press subscribe if you want a calm voice waiting tomorrow.',
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'If you love quiet nature breaks and want to spend another peaceful moment with me, tap subscribe to stay connected.',
    title: 'PEACEFUL MOMENTS DAILY',
    sub: 'TAP SUBSCRIBE · STAY CLOSE',
    engagementPrompt: 'Tap subscribe to stay connected if you want another peaceful break with us tomorrow.',
    pinnedComment: 'Always glad you paused here. Tap subscribe to spend another calm moment with us soon.',
  },
  {
    id: 'sh-cm-09',
    spokenLine: 'If you want to listen to me again whenever your head feels full, click subscribe and come sit in this quiet corner anytime.',
    title: 'YOUR QUIET CORNER',
    sub: 'CLICK SUBSCRIBE · EXHALE',
    engagementPrompt: 'Click subscribe if you want to listen to me again whenever your head feels full or tired.',
    pinnedComment: 'Share this with someone stressed this week, and tap subscribe if you want to hear me again soon.',
  },
  {
    id: 'sh-cm-10',
    spokenLine: 'If you want longer rain and piano nights with my voice guiding you to sleep, tap subscribe so you never miss our next evening mix.',
    title: 'EVENING SLEEP MIXES',
    sub: 'TAP SUBSCRIBE · FULL HOURS',
    engagementPrompt: 'Tap subscribe so you never miss our full 1-hour evening rain and piano sleep mixes.',
    pinnedComment: 'Want full 1-hour sleep mixes with a gentle spoken opening? Tap subscribe to stay close.',
  },
];

const LONG_OUTRO_HOOKS = [
  {
    id: 'lg-01',
    title: 'WANT TO LISTEN AGAIN TOMORROW?',
    sub: 'TAP SUBSCRIBE SO I AM RIGHT HERE WITH YOU EVERY NIGHT',
    engagementPrompt: 'If my voice and this rain mix helped you rest and you want to listen again tomorrow, tap subscribe so I stay right beside you.',
    pinnedComment: 'If you want to listen to me again on sleepless nights, tap subscribe and share where you are resting from tonight.',
  },
  {
    id: 'lg-02',
    title: 'NEVER LOSE THIS QUIET SPACE',
    sub: 'PRESS SUBSCRIBE · SOFT RAIN & WARM PIANO NIGHTLY',
    engagementPrompt: 'Whenever heavy thoughts return and you want to hear us again, press subscribe so this calm corner is always easy to find.',
    pinnedComment: 'Press subscribe so you can always come back whenever nights feel loud or lonely.',
  },
  {
    id: 'lg-03',
    title: 'KEEP ME BESIDE YOU AT BEDTIME',
    sub: 'TAP SUBSCRIBE FOR CALM EVENINGS & HEALING WORDS',
    engagementPrompt: 'Tap subscribe if you want gentle rain, warm piano, and caring words waiting for you tomorrow night too.',
    pinnedComment: 'Does soft rain or warm solo piano calm your chest fastest? Tap subscribe to listen again tomorrow.',
  },
  {
    id: 'lg-04',
    title: 'YOU DESERVE CALM, SAFE REST',
    sub: 'CLICK SUBSCRIBE TO LISTEN TO ME AGAIN SOON',
    engagementPrompt: 'You carried so much today. Click subscribe if you want to listen again anytime you need a soft place to exhale.',
    pinnedComment: 'Glad you rested here with us tonight. Click subscribe if you want warm company tomorrow evening.',
  },
  {
    id: 'lg-05',
    title: 'HERE FOR 2 AM SLEEPLESS HOURS',
    sub: 'TAP SUBSCRIBE · SAVE FOR HEAVY NIGHTS',
    engagementPrompt: 'Keep this tucked into your liked videos for sleepless nights, and tap subscribe so calm audio is always one tap away.',
    pinnedComment: 'Whenever sleep feels far away at 2 AM, tap subscribe so this quiet room is already waiting for you.',
  },
  {
    id: 'lg-06',
    title: 'BREATHE IN PEACE, REST DEEPLY',
    sub: 'SUBSCRIBE FOR 1-HOUR & 2-HOUR NIGHT MIXES',
    engagementPrompt: 'Tap subscribe if you would love more 1-hour and 2-hour dark-screen sleep mixes to carry you gently until morning.',
    pinnedComment: 'Would a 2-hour dark-screen version help you stay asleep overnight? Tap subscribe and tell us below.',
  },
  {
    id: 'lg-07',
    title: 'BE GENTLE WITH YOUR HEART',
    sub: 'CLICK SUBSCRIBE · HEAL ONE EVENING AT A TIME',
    engagementPrompt: 'Give yourself patience tonight, and click subscribe if you want to listen to us again as you grow calmer each evening.',
    pinnedComment: 'Be kind to yourself as you drift off tonight, and tap subscribe to keep healing with us.',
  },
  {
    id: 'lg-08',
    title: 'ALWAYS A CALM FRIEND NEARBY',
    sub: 'TAP SUBSCRIBE FOR DAILY HEALING & SLEEP',
    engagementPrompt: 'Tap subscribe whenever you want both quiet evening sleep mixes and caring spoken reassurance beside you.',
    pinnedComment: 'Do you listen mostly at bedtime or during stressful afternoons? Tap subscribe to stay close.',
  },
  {
    id: 'lg-09',
    title: 'SLEEP DEEPER WITH US TONIGHT',
    sub: 'PRESS SUBSCRIBE · TOMORROW EVENING RAIN & PIANO',
    engagementPrompt: 'Hope this gently guided you away from heavy thoughts into safe rest. Press subscribe to hear us again tomorrow night.',
    pinnedComment: 'Hope you drift off calmly tonight. Press subscribe anytime your heart wants soft company.',
  },
  {
    id: 'lg-10',
    title: 'TELL US WHAT YOUR HEART NEEDS',
    sub: 'TAP SUBSCRIBE & REQUEST YOUR NEXT CALM SESSION',
    engagementPrompt: 'Tap subscribe and tell us which scene or healing topic your heart needs next so we can make it for you.',
    pinnedComment: 'Which calming sound or healing topic would comfort you most this week? Tap subscribe and tell us gently.',
  },
  {
    id: 'lg-11',
    title: 'SHARE PEACE WITH SOMEONE TIRED',
    sub: 'CLICK SUBSCRIBE · QUIET HEART HEALING',
    engagementPrompt: 'Send this calm session quietly to a friend carrying silent stress, and click subscribe if you want to listen again tomorrow.',
    pinnedComment: 'Always grateful to share peaceful evenings with you. Click subscribe so tomorrow night finds you softly.',
  },
  {
    id: 'lg-12',
    title: 'THANK YOU FOR RESTING WITH US',
    sub: 'TAP SUBSCRIBE FOR TOMORROW NIGHT COMFORT',
    engagementPrompt: 'Thank you for letting us keep you company tonight. Tap subscribe if you want to listen to me again tomorrow.',
    pinnedComment: 'Thank you for trusting us with your quiet hour tonight. Tap subscribe to listen again tomorrow evening.',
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
        recentFbShort: Array.isArray(raw.recentFbShort) ? raw.recentFbShort : [],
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
    recentFbShort: [],
    recentLong: [],
  };
}

function adaptTextForFacebook(str) {
  return String(str || '')
    .replace(/\bclick the subscribe button\b/gi, 'tap the follow button')
    .replace(/\bpress the subscribe button\b/gi, 'tap the follow button')
    .replace(/\btap the subscribe button\b/gi, 'tap the follow button')
    .replace(/\bhit the subscribe button\b/gi, 'tap the follow button')
    .replace(/\bclick subscribe\b/gi, 'tap follow')
    .replace(/\bpress subscribe\b/gi, 'tap follow')
    .replace(/\btap subscribe\b/gi, 'tap follow')
    .replace(/\bSUBSCRIBE\b/g, 'FOLLOW')
    .replace(/\bsubscribe\b/g, 'follow')
    .replace(/\bSubscribe\b/g, 'Follow');
}

async function writeUsedHooksState(dataRoot, state) {
  const filePath = path.join(dataRoot, USED_HOOKS_REL);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
}

/**
 * Selects a non-repeating Subscribe (YouTube) or Follow (Facebook) ending hook matched to format & mood.
 */
export async function pickUniqueEndingHook({
  rootDir = process.cwd(),
  format = 'short',
  scriptStyle = 'meditation',
  audioMood = 'rain-piano',
  platform = 'youtube',
} = {}) {
  const isFacebook = String(platform || 'youtube').toLowerCase() === 'facebook';
  const dataRoot = getDataRoot(rootDir);
  const state = await readUsedHooksState(dataRoot);

  let pool = LONG_OUTRO_HOOKS;
  let stateKey = 'recentLong';
  if (format === 'short' || isFacebook) {
    if (scriptStyle === 'heartbreak-support' || audioMood === 'heartbreak-comfort') {
      pool = SHORT_HEARTBREAK_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortHeartbreak';
    } else {
      pool = SHORT_CALM_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortCalm';
    }
  }

  let recentIds = Array.isArray(state[stateKey]) ? state[stateKey] : [];
  let available = pool.filter((h) => !recentIds.includes(h.id));
  if (!available.length) {
    const lastId = recentIds[0] || null;
    recentIds = lastId ? [lastId] : [];
    available = pool.filter((h) => h.id !== lastId);
    if (!available.length) available = pool;
  }

  const chosen = available[Math.floor(Math.random() * available.length)] || pool[0];
  state[stateKey] = [chosen.id, ...recentIds.filter((id) => id !== chosen.id)].slice(0, pool.length);
  state.updatedAt = new Date().toISOString();
  await writeUsedHooksState(dataRoot, state).catch(() => {});

  const maybeAdapt = (val) => sanitizeText(isFacebook ? adaptTextForFacebook(val) : val || '');
  const result = {
    id: chosen.id,
    platform: isFacebook ? 'facebook' : 'youtube',
    spokenLine: maybeAdapt(chosen.spokenLine || ''),
    title: maybeAdapt(chosen.title || ''),
    sub: maybeAdapt(chosen.sub || ''),
    engagementPrompt: maybeAdapt(chosen.engagementPrompt || ''),
    pinnedComment: maybeAdapt(chosen.pinnedComment || ''),
  };

  if (result.spokenLine) assertCleanCopy('endingHook.spokenLine', result.spokenLine);
  assertCleanCopy('endingHook.title', result.title);
  assertCleanCopy('endingHook.sub', result.sub);
  assertCleanCopy('endingHook.engagementPrompt', result.engagementPrompt);
  assertCleanCopy('endingHook.pinnedComment', result.pinnedComment);

  return result;
}
