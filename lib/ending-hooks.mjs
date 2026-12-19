import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'If you are carrying something heavy in silence tonight, leave even one quiet word below so you do not hold it alone, and stay close for tomorrow.',
    title: 'I AM RIGHT HERE WITH YOU',
    sub: 'QUIET HEART HEALING',
    engagementPrompt: 'If these words eased your heart even slightly, leave one word below so you do not hold tonight alone, and stay close whenever you need calm.',
    pinnedComment: 'You do not have to carry tonight in silence. Share one quiet word for how your heart feels, I am reading and replying gently.',
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'Keep this tucked in your liked videos for the late nights when old pain visits again, and I will stay right here with you.',
    title: 'KEEP THIS FOR HEAVY NIGHTS',
    sub: 'I WILL BE HERE WITH YOU',
    engagementPrompt: 'Keep this tucked in your liked videos for late nights when old pain visits, and stay nearby for gentle daily comfort.',
    pinnedComment: 'Tuck this somewhere easy to find for heavy nights. I am glad you paused here to breathe tonight.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'Stay close with me so whenever the silence gets too loud tomorrow night, my voice is already waiting right here for you.',
    title: 'ALWAYS WAITING FOR YOU',
    sub: 'CALMER DAYS ARE COMING',
    engagementPrompt: 'Stay close with us so whenever nights turn quiet and heavy, gentle comfort is already waiting right here.',
    pinnedComment: 'Whenever the room feels too loud or too quiet tomorrow, come sit beside me here again. Wishing you gentle sleep.',
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'Nobody has to be strong every single hour. Let me know how your heart is really doing tonight, I read every note softly.',
    title: 'REST WITHOUT GUILT',
    sub: 'SAFE PLACE TO BREATHE',
    engagementPrompt: 'You never have to pretend to be okay here. Tell us gently how your heart is really doing tonight.',
    pinnedComment: 'How is your heart really holding up tonight? Even a single honest word helps lighten what you carry.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'Your faithful heart deserved honesty and safety. Keep this calm corner nearby so we can heal one quiet evening at a time.',
    title: 'YOU DESERVED HONESTY',
    sub: 'ONE EVENING AT A TIME',
    engagementPrompt: 'Keep this calm corner nearby as you heal one quiet evening at a time. You are always welcome back.',
    pinnedComment: 'Your loyalty was never a flaw. Stay close with us whenever you need a soft reminder of your worth.',
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'Hold onto this quiet moment in your favorites whenever you need to hear it twice, and tell me where you are resting tonight.',
    title: 'SOFT NIGHT COMPANY',
    sub: 'YOU ARE SAFE TO REST',
    engagementPrompt: 'Hold onto this quiet reminder whenever you need to hear it twice, and let us know where you are resting tonight.',
    pinnedComment: 'Where in the world are you listening from tonight? Keep this close for the hours when sleep feels slow.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'You made it through another hard day, and I am proud of you. Leave a quiet heart below if you needed a friend beside you.',
    title: 'PROUD OF YOU TONIGHT',
    sub: 'DROP YOUR SHOULDERS',
    engagementPrompt: 'Be gentle with yourself after everything you carried today. Leave a quiet note anytime you want warm company.',
    pinnedComment: 'Just making it through today took real strength. I am quietly cheering for your peace every single night.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Stop blaming yourself for someone else failing you. Keep our gentle voice close so you never walk through tomorrow evening alone.',
    title: 'NOT YOUR FAULT',
    sub: 'PEACE IS RETURNING',
    engagementPrompt: 'Let go of blame that was never yours, and keep this gentle space close so tomorrow feels a little lighter.',
    pinnedComment: 'Let tonight be the night you stop blaming yourself. Tell us one small thing that helps you breathe easier.',
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'Whether it was betrayal, divorce, or silent stress wearing you down, share what helped you breathe today so another woman feels less alone.',
    title: 'YOUR STORY CONTINUES',
    sub: 'HEAL AT YOUR OWN PACE',
    engagementPrompt: 'Share one gentle thing that helped you breathe today, another woman reading the comments may really need to see it.',
    pinnedComment: 'One honest line from you can remind another hurting woman she is not walking through this alone.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'Keep this saved in your liked videos for two in the morning when thoughts will not stop racing. You are safe here.',
    title: 'SAVE FOR 2 AM NIGHTS',
    sub: 'SLOW DOWN & BREATHE',
    engagementPrompt: 'Keep this saved in your liked videos for 2 AM overthinking so soft reassurance is always one tap away.',
    pinnedComment: 'Tuck this into your liked videos so when thoughts start racing at 2 AM, you do not have to search for calm.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'You do not have to solve your entire life tonight. Tell me if your chest feels even slightly softer now, then rest easy.',
    title: 'LET TOMORROW WAIT',
    sub: 'REST YOUR TIRED MIND',
    engagementPrompt: 'Tomorrow can wait until morning. Tell us if your breathing felt even a little softer while listening.',
    pinnedComment: 'Put every worry down until morning. Did your shoulders drop even slightly while these words played?',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'Even when you feel tired from life and unseen by everyone around you, I see you. Stay nearby so we can breathe together again.',
    title: 'I SEE YOUR STRENGTH',
    sub: 'SOFT DAILY COMFORT',
    engagementPrompt: 'You are never invisible here. Stay nearby for daily warmth whenever life feels heavy to carry alone.',
    pinnedComment: 'Carrying pain quietly takes so much energy. Keep this quiet place close whenever you want to feel seen.',
  },
  {
    id: 'sh-hb-13',
    spokenLine: 'Let every tear wash away what you hid all day. Send this quietly to a friend carrying silent hurt, and rest gently tonight.',
    title: 'SHARE A SOFT BREATH',
    sub: 'SOFTEN & HEAL GENTLY',
    engagementPrompt: 'Pass this quiet moment to a woman who has been carrying silent hurt lately, and take good care of your own heart tonight.',
    pinnedComment: 'Sometimes one quiet video sent to a friend means more than a long message. Wishing you both calm sleep.',
  },
  {
    id: 'sh-hb-14',
    spokenLine: 'Speak gently to yourself the way you speak to someone you love. Keep this close so better days always have a calm voice beside them.',
    title: 'BE GENTLE WITH YOURSELF',
    sub: 'YOU DESERVE PEACE',
    engagementPrompt: 'Keep this reminder close whenever self-doubt visits late at night, you deserve steady kindness too.',
    pinnedComment: 'You give so much patience to everyone else. What kind word does your own heart need to hear right now?',
  },
  {
    id: 'sh-hb-15',
    spokenLine: 'Your heart still holds warm light beneath the hurt. Tell me if you want me to speak on what you are facing next.',
    title: 'LIGHT STILL LIVES IN YOU',
    sub: 'WARM NIGHTLY HEALING',
    engagementPrompt: 'Nothing that hurt you could erase your warmth. Tell us what topic your heart needs us to talk through next.',
    pinnedComment: 'If there is a quiet pain you want my next video to talk directly to, share it gently below.',
  },
  {
    id: 'sh-hb-16',
    spokenLine: 'Whenever your chest feels tight and nobody understands, keep my voice close here tomorrow night too. You are not walking alone.',
    title: 'NOT WALKING ALONE',
    sub: 'ALWAYS HERE WITH YOU',
    engagementPrompt: 'Keep this channel close whenever you need a warm voice and quiet rain beside you through heavy chapters.',
    pinnedComment: 'You never have to walk through hard evenings alone. I am glad you found your way here tonight.',
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'Keep this gentle pause tucked in your liked videos for loud days, and stay close whenever you need quiet company.',
    title: 'DAILY CALM RESET',
    sub: 'QUIET HEART HEALING',
    engagementPrompt: 'Keep this quiet pause tucked away for stressful days whenever your breathing needs to slow down.',
    pinnedComment: 'Did your breathing feel a little softer? Keep this close for busy afternoons.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'Let me know if soft rain or warm piano steadies your mind fastest, and stay nearby for calm evenings.',
    title: 'SAVE FOR STRESSFUL DAYS',
    sub: 'PEACE IS WAITING',
    engagementPrompt: 'Tell us whether steady rain or gentle piano helps your mind rest fastest after a long day.',
    pinnedComment: 'Soft rain on glass or gentle warm piano, which comforts your mind most at night?',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Hold onto this calm feeling as you head into rest. My voice and soft rain will be waiting here tomorrow night too.',
    title: 'LET TENSION LEAVE',
    sub: 'BREATHE & UNWIND',
    engagementPrompt: 'Hold onto this softness as you rest tonight, calm evenings are always waiting right here.',
    pinnedComment: 'One last slow exhale before putting your phone down tonight. Wishing you easy sleep.',
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'Whenever your head feels full from thinking too much, leave a quiet word below and let the rain carry it away.',
    title: 'QUIET YOUR MIND',
    sub: 'RAIN & SOFT CALM',
    engagementPrompt: 'If today felt mentally heavy, set one quiet word down below and let yourself breathe easier.',
    pinnedComment: 'Leave one word for how your mind feels after this minute of calm.',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'Keep this quiet corner nearby so whenever life speeds up, you always have a gentle place to exhale.',
    title: 'CARRY PEACE WITH YOU',
    sub: 'QUIET DAILY COMFORT',
    engagementPrompt: 'May the rest of your evening feel noticeably calmer and lighter.',
    pinnedComment: 'Always glad you took a quiet minute here for yourself today.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'Tell me what time it is where you are resting tonight, and stay close for gentle sleep sounds.',
    title: 'UNWIND TONIGHT',
    sub: 'LET TOMORROW WAIT',
    engagementPrompt: 'Wishing soft, unbroken rest to everyone winding down late tonight.',
    pinnedComment: 'What time is it where you are breathing easy right now? Rest softly tonight.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Tuck this quiet moment in your favorites for restless nights, and wake up gentler tomorrow.',
    title: 'REST EASY TONIGHT',
    sub: 'SOFT EVENING CALM',
    engagementPrompt: 'Sleep softly knowing you did more than enough for today.',
    pinnedComment: 'You carried enough today. Keep this nearby whenever nights turn restless.',
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'Stay close to calm nature and warm voices whenever daily stress asks too much of you.',
    title: 'PEACEFUL NATURE PAUSES',
    sub: 'SLOW DOWN & BREATHE',
    engagementPrompt: 'Take a peaceful pause whenever life feels rushed, we share fresh calm scenes here every day.',
    pinnedComment: 'Nature always reminds us there is no rush. Hope this gave your eyes and mind a gentle rest.',
  },
  {
    id: 'sh-cm-09',
    spokenLine: 'Send this quiet breath to someone who has been stressed all week so they can exhale for a minute too.',
    title: 'SHARE A CALM MOMENT',
    sub: 'QUIET SUPPORT DAILY',
    engagementPrompt: 'Share this calm minute quietly with someone carrying too much this week.',
    pinnedComment: 'Sharing a soft pause often helps someone more than we realize.',
  },
  {
    id: 'sh-cm-10',
    spokenLine: 'Whenever you want longer rain and piano to keep you asleep all night, our full hour mixes are waiting right here.',
    title: 'FULL SLEEP MIXES',
    sub: 'RESTFUL NIGHT AUDIO',
    engagementPrompt: 'Keep our 1-hour evening rain and piano mixes close whenever you want deeper overnight rest.',
    pinnedComment: 'Our full 1-hour rain and piano mixes are waiting right here on the channel whenever sleep feels distant.',
  },
];

const LONG_OUTRO_HOOKS = [
  {
    id: 'lg-01',
    title: 'REST EASY, I AM HERE WITH YOU',
    sub: 'KEEP THIS IN YOUR LIKED VIDEOS FOR SLEEPLESS NIGHTS',
    engagementPrompt: 'Keep this tucked in your liked videos for sleepless nights, and stay close anytime you need warm evening company.',
    pinnedComment: 'Whenever nights feel lonely or loud, this quiet room is always open for you. Tell us where you are resting from if you like.',
  },
  {
    id: 'lg-02',
    title: 'YOU DO NOT CARRY TONIGHT ALONE',
    sub: 'QUIET HEART HEALING · SOFT RAIN & WARM PIANO',
    engagementPrompt: 'If these gentle sounds eased your mind, leave a quiet word below so we know this kept you company tonight.',
    pinnedComment: 'If these sounds helped soften tonight, share one word for how your heart feels right now.',
  },
  {
    id: 'lg-03',
    title: 'KEEP THIS MIX FOR HEAVY NIGHTS',
    sub: 'RAIN, PIANO & WARM REASSURANCE WHENEVER YOU NEED IT',
    engagementPrompt: 'Keep this close for late nights when overthinking visits, and tell us whether rain or piano helps you rest fastest.',
    pinnedComment: 'Does soft rain or warm solo piano calm your chest fastest? Let us know whenever you wake.',
  },
  {
    id: 'lg-04',
    title: 'YOU DESERVE CALM, SAFE REST',
    sub: 'STAY CLOSE ON QUIET HEART HEALING FOR CALM NIGHTS',
    engagementPrompt: 'You carried so much today. Keep this calm space nearby whenever you need a soft place to exhale.',
    pinnedComment: 'Glad you spent part of your evening resting here with us. Wishing you calm mornings ahead.',
  },
  {
    id: 'lg-05',
    title: 'SAFE FOR SLEEPLESS HOURS',
    sub: 'TUCK THIS AWAY FOR 2 AM OVERTHINKING & REST',
    engagementPrompt: 'Keep this tucked into your liked videos for sleepless nights, and let tomorrow handle itself.',
    pinnedComment: 'Whenever sleep feels far away, press play here and let your shoulders drop softly.',
  },
  {
    id: 'lg-06',
    title: 'BREATHE IN PEACE, RELEASE TODAY',
    sub: 'CALM NIGHTS ON QUIET HEART HEALING',
    engagementPrompt: 'Let us know gently if a longer 2-hour dark-screen version would help you sleep all the way to morning.',
    pinnedComment: 'Would a 2-hour dark-screen version help you stay asleep overnight? Tell us anytime below.',
  },
  {
    id: 'lg-07',
    title: 'BE GENTLE WITH YOUR HEART',
    sub: 'HEALING TAKES ONE SOFT EVENING AT A TIME',
    engagementPrompt: 'Give yourself patience tonight, and stay close as you grow quieter strength every evening.',
    pinnedComment: 'Be kind to yourself as you drift off tonight. You have done more than enough today.',
  },
  {
    id: 'lg-08',
    title: 'ALWAYS A CALM FRIEND NEARBY',
    sub: 'DAILY HEALING WORDS & PEACEFUL SLEEP MUSIC',
    engagementPrompt: 'Stay connected whenever you want both quiet evening sleep mixes and warm spoken comfort beside you.',
    pinnedComment: 'Do you listen mostly at bedtime or during stressful afternoons? Always glad to share calm hours with you.',
  },
  {
    id: 'lg-09',
    title: 'SLEEP DEEPER TONIGHT',
    sub: 'SOFT PIANO & STEADY EVENING RAIN',
    engagementPrompt: 'Hope this gently guided you away from heavy thoughts into safe, peaceful rest.',
    pinnedComment: 'Hope you drift off calmly tonight. Come back anytime your heart wants soft company.',
  },
  {
    id: 'lg-10',
    title: 'TELL US WHAT SOOTHES YOU MOST',
    sub: 'OCEAN, RAIN, FIREPLACE OR SOFT PIANO',
    engagementPrompt: 'Tell us the scene or healing topic your heart needs most right now so we can make the next session for you.',
    pinnedComment: 'Which calming sound or healing topic would comfort you most this week? Tell us gently below.',
  },
  {
    id: 'lg-11',
    title: 'SHARE PEACE WITH SOMEONE TIRED',
    sub: 'QUIET HEART HEALING · WARM DAILY COMFORT',
    engagementPrompt: 'Send this calm session quietly to a friend carrying silent stress or heartbreak this week.',
    pinnedComment: 'Always grateful to share peaceful evenings with thoughtful listeners like you.',
  },
  {
    id: 'lg-12',
    title: 'THANK YOU FOR RESTING WITH US',
    sub: 'TOMORROW NIGHT RAIN & HEALING PIANO',
    engagementPrompt: 'Thank you for letting us keep you company tonight. Stay close and take tender care of your heart.',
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
