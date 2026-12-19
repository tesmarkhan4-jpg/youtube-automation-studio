import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'You do not have to carry tonight alone. Come back here anytime your heart feels heavy, and I will sit right here with you.',
    title: 'I AM RIGHT HERE WITH YOU',
    sub: 'QUIET HEART HEALING',
    engagementPrompt: 'If these words brought even a small breath of calm, stay close with us whenever nights feel heavy.',
    pinnedComment: 'You do not have to carry tonight alone. If you want to share how your heart is doing, I am reading and replying gently below.',
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'Rest easy tonight, girl. Whenever old pain visits your mind again, I will be right here keeping you company.',
    title: 'YOU ARE NEVER ALONE',
    sub: 'HEAL STEP BY STEP',
    engagementPrompt: 'Save this gentle reminder for heavy nights, and know you are always welcome back here.',
    pinnedComment: 'Rest easy tonight. Whenever your mind feels tired or heavy, come back and breathe here with me.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'Take one last soft breath with me. You are stronger than this painful night, and calmer days are slowly coming.',
    title: 'CALMER DAYS ARE COMING',
    sub: 'BREATHE & REST TONIGHT',
    engagementPrompt: 'Take one slow breath before closing your eyes tonight. Stay close if soft comfort helps you rest.',
    pinnedComment: 'Breathe slowly tonight. What is one small piece of peace you are hoping for this week?',
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'Nobody has to be strong every single hour. Come sit beside me here whenever you just need to exhale and rest.',
    title: 'REST WITHOUT GUILT',
    sub: 'SAFE PLACE TO BREATHE',
    engagementPrompt: 'You never have to pretend to be okay here. Save this video for the nights when silence feels loud.',
    pinnedComment: 'You do not have to hold everything together all by yourself. Come rest here whenever you need calm.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'Your kind, faithful heart deserved honesty and safety. Stay close as we walk through healing one quiet evening at a time.',
    title: 'YOU DESERVED HONESTY',
    sub: 'ONE EVENING AT A TIME',
    engagementPrompt: 'Healing takes gentle time. Stay connected here if a soft nightly voice helps ease the ache.',
    pinnedComment: 'Your loyalty was never a weakness. Share a word or heart below only if it helps lighten your chest tonight.',
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'If tonight feels unbearably quiet, leave this playing while you breathe slowly. I am right here with you.',
    title: 'SOFT NIGHT COMPANY',
    sub: 'YOU ARE SAFE TO REST',
    engagementPrompt: 'Whenever nights feel lonely, keep this soft space close so you always have a calm voice beside you.',
    pinnedComment: 'If the room feels too quiet tonight, stay a minute longer and just breathe with the rain.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'You made it through another hard day, and I am genuinely proud of you. Let your shoulders drop and rest now.',
    title: 'PROUD OF YOU TONIGHT',
    sub: 'DROP YOUR SHOULDERS',
    engagementPrompt: 'Be gentle with yourself after everything you carried today. Come back anytime you need quiet reassurance.',
    pinnedComment: 'Just making it through today took real strength. I am glad you paused here to catch your breath.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Please stop blaming yourself for someone else failing you. Keep breathing gently, better peace is returning to your life.',
    title: 'NOT YOUR FAULT',
    sub: 'PEACE IS RETURNING',
    engagementPrompt: 'Let go of blame that was never yours to carry. You are always welcome back whenever heaviness returns.',
    pinnedComment: 'Let tonight be the night you stop blaming yourself. Wishing you deep, soft sleep ahead.',
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'Whether it was betrayal, divorce, or silent stress wearing you down, your story is not over yet. Stay close and heal softly.',
    title: 'YOUR STORY CONTINUES',
    sub: 'HEAL AT YOUR OWN PACE',
    engagementPrompt: 'Share this softly with another woman carrying quiet pain tonight, or keep it saved for your own rest.',
    pinnedComment: 'Even after hard endings, calm new chapters grow slowly. We are right here with you every evening.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'Save this quiet moment for the nights your mind will not stop racing. You are safe to slow down right here.',
    title: 'SAVE FOR HEAVY NIGHTS',
    sub: 'SLOW DOWN & BREATHE',
    engagementPrompt: 'Save this short for 2 AM overthinking so gentle reassurance is always one tap away.',
    pinnedComment: 'Keep this tucked away for late nights when thoughts will not quiet down. Rest softly tonight.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'You do not have to solve your entire life tonight. Just close your eyes, listen to the rain, and let tomorrow wait.',
    title: 'LET TOMORROW WAIT',
    sub: 'REST YOUR TIRED MIND',
    engagementPrompt: 'Tomorrow can wait until morning. Take a quiet breath and stay connected for nightly calm.',
    pinnedComment: 'Put down every worry until morning. Where in the world are you resting from tonight?',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'Even when you feel tired from life and unseen by everyone around you, I see you. Breathe gently and stay with me.',
    title: 'I SEE YOUR STRENGTH',
    sub: 'SOFT DAILY COMFORT',
    engagementPrompt: 'You never have to be invisible here. Leave a gentle note anytime you want someone to listen.',
    pinnedComment: 'Carrying pain quietly takes so much energy. You are seen, valued, and always welcome right here.',
  },
  {
    id: 'sh-hb-13',
    spokenLine: 'Let every tear wash away the weight you hid all day. Tomorrow brings one fresh small step, and I will be here with you.',
    title: 'ONE SMALL STEP',
    sub: 'SOFTEN & HEAL GENTLY',
    engagementPrompt: 'One small calm step is more than enough. Return anytime you need warm evening reassurance.',
    pinnedComment: 'Tears are simply your heart releasing what it carried too long. Wishing you gentle peace tonight.',
  },
  {
    id: 'sh-hb-14',
    spokenLine: 'Speak to yourself the way you speak to someone you love tonight. You deserve patience, kindness, and steady peace.',
    title: 'BE GENTLE WITH YOURSELF',
    sub: 'YOU DESERVE PEACE',
    engagementPrompt: 'Keep this gentle reminder near whenever self-doubt creeps back in late at night.',
    pinnedComment: 'You give so much patience to everyone else. Tonight, save a little of that kindness for your own heart.',
  },
  {
    id: 'sh-hb-15',
    spokenLine: 'Your heart still holds so much warmth and light beneath the hurt. Take a calm breath and stay close to gentle spaces.',
    title: 'LIGHT STILL LIVES IN YOU',
    sub: 'WARM NIGHTLY HEALING',
    engagementPrompt: 'Protect your peace and stay near soft voices that help your mind feel safe and settled.',
    pinnedComment: 'Nothing that hurt you could erase the warmth inside you. Sleep softly tonight.',
  },
  {
    id: 'sh-hb-16',
    spokenLine: 'Whenever your chest feels tight and nobody understands, come back here and breathe with me. You are not walking alone.',
    title: 'NOT WALKING ALONE',
    sub: 'ALWAYS HERE WITH YOU',
    engagementPrompt: 'Keep this channel close whenever you need a warm voice and quiet rain beside you.',
    pinnedComment: 'You do not have to walk through hard chapters in silence. I am always glad to share calm nights with you.',
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'Let your shoulders stay soft right now, and come back here anytime your mind needs quiet company.',
    title: 'DAILY CALM RESET',
    sub: 'QUIET HEART HEALING',
    engagementPrompt: 'Save this gentle pause for busy or stressful moments whenever you need to breathe easier.',
    pinnedComment: 'Did your breathing slow down even slightly? Wishing you calm hours ahead.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'Save this quiet pause for stressful days, and know calm is always waiting for you right here.',
    title: 'SAVE FOR STRESSFUL DAYS',
    sub: 'PEACE IS WAITING',
    engagementPrompt: 'Keep this short saved on Quiet Heart Healing whenever daily noise feels overwhelming.',
    pinnedComment: 'Bookmark this calm moment for whenever your mind feels loud during the day.',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Breathe out slowly and let tension leave your chest. Rest easy tonight, I am right here.',
    title: 'LET TENSION LEAVE',
    sub: 'BREATHE & UNWIND',
    engagementPrompt: 'Let your jaw relax and shoulders drop tonight. Stay close for gentle evening sleep sounds.',
    pinnedComment: 'Take one more slow exhale before putting your phone down tonight.',
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'Whenever you feel tired from thinking too much, let soft rain and calm voices keep you company here.',
    title: 'QUIET YOUR MIND',
    sub: 'RAIN & SOFT CALM',
    engagementPrompt: 'Soft rain or gentle piano, which comforts your mind most after a long day?',
    pinnedComment: 'Which helps you unwind fastest at night, steady rain on the window or warm soft piano?',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'Take this quiet feeling with you into the rest of your day. You deserve unhurried peace.',
    title: 'CARRY PEACE WITH YOU',
    sub: 'QUIET DAILY COMFORT',
    engagementPrompt: 'May the rest of your evening feel noticeably lighter and calmer.',
    pinnedComment: 'Always glad you paused to breathe with us for a minute today.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'No matter where you are resting tonight, breathe gently and let tomorrow wait until morning.',
    title: 'UNWIND TONIGHT',
    sub: 'LET TOMORROW WAIT',
    engagementPrompt: 'Wishing deep, safe sleep to everyone resting late tonight.',
    pinnedComment: 'What time is it where you are unwinding right now? Rest gently tonight.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Put down every heavy expectation for just a moment. Rest easy tonight and wake up softer tomorrow.',
    title: 'REST EASY TONIGHT',
    sub: 'SOFT EVENING CALM',
    engagementPrompt: 'Sleep softly knowing you did enough for today.',
    pinnedComment: 'You carried enough today. Rest easy and let tonight be gentle.',
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'Keep coming back to quiet nature and warm voices whenever life moves too fast around you.',
    title: 'PEACEFUL NATURE PAUSES',
    sub: 'SLOW DOWN & BREATHE',
    engagementPrompt: 'Take a peaceful break whenever life feels rushed, we are always sharing calm scenes here.',
    pinnedComment: 'Nature always reminds us to slow down. Hope this brought a quiet smile.',
  },
  {
    id: 'sh-cm-09',
    spokenLine: 'If someone you love is feeling stressed today, share this quiet minute with them so they can exhale too.',
    title: 'SHARE A CALM MOMENT',
    sub: 'QUIET SUPPORT DAILY',
    engagementPrompt: 'Pass this gentle break along to a friend who deserves a peaceful minute today.',
    pinnedComment: 'Sometimes sharing one quiet moment helps someone more than we realize.',
  },
  {
    id: 'sh-cm-10',
    spokenLine: 'Whenever you need longer rain and warm piano to fall asleep peacefully, our full evening mixes are waiting here.',
    title: 'FULL SLEEP MIXES',
    sub: 'RESTFUL NIGHT AUDIO',
    engagementPrompt: 'Listen to our 1-hour evening rain and piano mixes whenever you want deeper unbroken rest.',
    pinnedComment: 'Our full evening rain and piano videos are right here on the channel whenever you want deeper sleep.',
  },
];

const LONG_OUTRO_HOOKS = [
  {
    id: 'lg-01',
    title: 'REST EASY, I AM HERE WITH YOU',
    sub: 'STAY CLOSE ON QUIET HEART HEALING FOR CALM NIGHTS',
    engagementPrompt: 'We hope this session brought real warmth and rest tonight. Stay close anytime you need calm company.',
    pinnedComment: 'Whenever nights feel lonely or loud, this quiet room is always open for you. Sleep peacefully.',
  },
  {
    id: 'lg-02',
    title: 'YOU DO NOT CARRY TONIGHT ALONE',
    sub: 'QUIET HEART HEALING · SOFT RAIN & WARM PIANO',
    engagementPrompt: 'Wishing you gentle sleep and lighter thoughts. Come back whenever your heart needs quiet comfort.',
    pinnedComment: 'If these gentle sounds eased your mind tonight, feel free to share one word for how you feel now.',
  },
  {
    id: 'lg-03',
    title: 'KEEP THIS MIX FOR HEAVY NIGHTS',
    sub: 'RAIN, PIANO & WARM REASSURANCE WHENEVER YOU NEED IT',
    engagementPrompt: 'Save this mix for late nights when overthinking or sadness visits. Peaceful rest belongs to you.',
    pinnedComment: 'Does soft rain or warm solo piano calm your chest fastest? Let us know whenever you wake.',
  },
  {
    id: 'lg-04',
    title: 'YOU DESERVE CALM, SAFE REST',
    sub: 'QUIET HEART HEALING · DAILY COMFORT & SLEEP',
    engagementPrompt: 'You carried so much today. Rest easy and return anytime you need a soft place to breathe.',
    pinnedComment: 'Glad you spent part of your evening resting here with us. Wishing you calm mornings ahead.',
  },
  {
    id: 'lg-05',
    title: 'SAFE FOR SLEEPLESS HOURS',
    sub: 'SOFT RAIN & PIANO WAITING EVERY EVENING',
    engagementPrompt: 'Keep this tucked into your favorites for sleepless nights, and let tomorrow handle itself.',
    pinnedComment: 'Whenever sleep feels far away, press play and let your shoulders drop softly.',
  },
  {
    id: 'lg-06',
    title: 'BREATHE IN PEACE, RELEASE TODAY',
    sub: 'CALM NIGHTS ON QUIET HEART HEALING',
    engagementPrompt: 'Would a longer 2-hour dark-screen version of this help you sleep through the night? Tell us anytime.',
    pinnedComment: 'If you would love a 2-hour dark-screen version for full overnight sleep, let us know below.',
  },
  {
    id: 'lg-07',
    title: 'BE GENTLE WITH YOUR HEART',
    sub: 'HEALING TAKES ONE SOFT EVENING AT A TIME',
    engagementPrompt: 'Give yourself patience tonight. You are growing quieter strength every single day.',
    pinnedComment: 'Be kind to yourself as you drift off tonight. You have done more than enough today.',
  },
  {
    id: 'lg-08',
    title: 'ALWAYS A CALM FRIEND NEARBY',
    sub: 'DAILY HEALING WORDS & PEACEFUL SLEEP MUSIC',
    engagementPrompt: 'Stay connected whenever you want both quiet evening sleep mixes and warm spoken encouragement.',
    pinnedComment: 'Do you listen mostly at bedtime or during quiet stressful afternoons? Wishing you steady calm.',
  },
  {
    id: 'lg-09',
    title: 'SLEEP DEEPER TONIGHT',
    sub: 'SOFT PIANO & STEADY EVENING RAIN',
    engagementPrompt: 'Hope this gently guided you away from heavy thoughts into peaceful rest.',
    pinnedComment: 'Hope you drift off calmly tonight. Come back anytime your heart wants soft company.',
  },
  {
    id: 'lg-10',
    title: 'TELL US WHAT SOOTHES YOU MOST',
    sub: 'OCEAN, RAIN, FIREPLACE OR SOFT PIANO',
    engagementPrompt: 'Request the scene or comforting topic your heart needs next, and we will build it for you.',
    pinnedComment: 'Which calming sound or healing topic would help you most this week? Tell us gently below.',
  },
  {
    id: 'lg-11',
    title: 'SHARE PEACE WITH SOMEONE TIRED',
    sub: 'QUIET HEART HEALING · WARM DAILY COMFORT',
    engagementPrompt: 'Send this calm session to a friend carrying silent stress or heartbreak this week.',
    pinnedComment: 'Always grateful to share peaceful evenings with thoughtful listeners like you.',
  },
  {
    id: 'lg-12',
    title: 'THANK YOU FOR RESTING WITH US',
    sub: 'TOMORROW NIGHT RAIN & HEALING PIANO',
    engagementPrompt: 'Thank you for letting us keep you company tonight. Sleep softly and take care of your heart.',
    pinnedComment: 'Thank you for trusting us with your quiet hour tonight. Rest deeply and gently.',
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
