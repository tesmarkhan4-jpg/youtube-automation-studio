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

const SHORT_STORY_HOOKS = [
  {
    id: 'sh-st-01',
    spokenLine: 'If this quiet story felt like your own life and you want to hear Episode NEXT right beside me, tap subscribe so you never miss it.',
    title: 'HEAR EPISODE NEXT',
    sub: 'TAP SUBSCRIBE · STORY SERIES',
    engagementPrompt: 'If this story felt close to your heart and you want to hear Episode NEXT, tap subscribe so it finds you gently.',
    pinnedComment: 'Which part of her story reminded you of yourself? Tap subscribe so you are here for Episode NEXT.',
  },
  {
    id: 'sh-st-02',
    spokenLine: 'If you loved sitting inside this gentle chapter and want the next story episode waiting for you, click subscribe before you close your eyes.',
    title: 'WAIT FOR THE NEXT CHAPTER',
    sub: 'CLICK SUBSCRIBE · QUIET STORIES',
    engagementPrompt: 'Click subscribe if you want the next calming story episode waiting for you on your quiet evenings.',
    pinnedComment: 'Would you love more relaxing story episodes like this one? Tap subscribe so you do not miss Episode NEXT.',
  },
  {
    id: 'sh-st-03',
    spokenLine: 'Whenever you want to escape the noise for a minute and hear our next woman story episode, press subscribe and stay close with me.',
    title: 'NEXT STORY WAITS FOR YOU',
    sub: 'PRESS SUBSCRIBE · STAY CLOSE',
    engagementPrompt: 'Press subscribe to stay close for our next relaxing woman story episode.',
    pinnedComment: 'Every story is made for women carrying quiet days. Press subscribe to hear Episode NEXT with me.',
  },
  {
    id: 'sh-st-04',
    spokenLine: 'If her quiet strength spoke softly to yours tonight, tap the subscribe button so I can share Episode NEXT with you soon.',
    title: 'QUIET STRENGTH SERIES',
    sub: 'TAP SUBSCRIBE FOR EPISODE NEXT',
    engagementPrompt: 'If her quiet strength spoke to you, tap subscribe so I can share Episode NEXT with you soon.',
    pinnedComment: 'Always glad to share these chapters with you. Tap subscribe if you want Episode NEXT waiting for you.',
  },
  {
    id: 'sh-st-05',
    spokenLine: 'If you enjoy calm bedtime stories made for every woman heart, click subscribe so tomorrow night brings you the next chapter.',
    title: 'BEDTIME STORY CHAPTERS',
    sub: 'CLICK SUBSCRIBE · NEW EPISODES',
    engagementPrompt: 'Click subscribe if you love calm bedtime stories made for every woman and girl.',
    pinnedComment: 'Where are you listening from tonight? Click subscribe so tomorrow night brings Episode NEXT.',
  },
  {
    id: 'sh-st-06',
    spokenLine: 'Do not lose your place in this series. Tap subscribe if you want to listen to Episode NEXT with me in peace.',
    title: 'KEEP YOUR PLACE HERE',
    sub: 'TAP SUBSCRIBE · EPISODE NEXT',
    engagementPrompt: 'Tap subscribe so you never lose your place in this calm story series.',
    pinnedComment: 'Save this chapter in your mind tonight, and tap subscribe so Episode NEXT is easy to find.',
  },
  {
    id: 'sh-st-07',
    spokenLine: 'If you want a soft voice telling gentle stories that remind you to choose yourself, press subscribe so we continue in Episode NEXT.',
    title: 'CHOOSE YOURSELF SERIES',
    sub: 'PRESS SUBSCRIBE · CONTINUE WITH ME',
    engagementPrompt: 'Press subscribe to continue choosing yourself gently in Episode NEXT.',
    pinnedComment: 'Hope this chapter reminded you how worthy you are of peace. Tap subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-08',
    spokenLine: 'If listening to this story slowed your evening down even slightly, click subscribe so you never miss our next relaxing episode.',
    title: 'SLOW DOWN WITH OUR STORIES',
    sub: 'CLICK SUBSCRIBE · QUIET EVENING',
    engagementPrompt: 'Click subscribe if you want our next relaxing story episode waiting when your day slows down.',
    pinnedComment: 'Drop a quiet heart if you needed this chapter today, and subscribe so Episode NEXT finds you.',
  },
  {
    id: 'sh-st-09',
    spokenLine: 'Our next chapter is already being prepared just for you. Tap subscribe if you want me reading Episode NEXT softly to you.',
    title: 'NEXT CHAPTER COMING SOON',
    sub: 'TAP SUBSCRIBE · STAY WITH ME',
    engagementPrompt: 'Tap subscribe if you want me reading Episode NEXT softly when it arrives.',
    pinnedComment: 'Cannot wait to read Episode NEXT with you. Tap subscribe so we stay connected.',
  },
  {
    id: 'sh-st-10',
    spokenLine: 'If stories like this make you feel seen and calm again, press subscribe so you always have a new chapter waiting right here.',
    title: 'FEEL SEEN IN EVERY STORY',
    sub: 'PRESS SUBSCRIBE · DAILY CALM',
    engagementPrompt: 'Press subscribe so you always have a gentle new story waiting right here.',
    pinnedComment: 'You deserve gentle stories that meet you where you are. Press subscribe for Episode NEXT.',
  },
];

const SHORT_MEDITATION_HOOKS = [
  {
    id: 'sh-md-01',
    spokenLine: 'If your shoulders feel even a little lighter right now and you want to breathe with me in Meditation Episode NEXT, tap subscribe.',
    title: 'BREATHE IN EPISODE NEXT',
    sub: 'TAP SUBSCRIBE · GUIDED CALM',
    engagementPrompt: 'If your shoulders feel lighter right now, tap subscribe to breathe with me in Meditation Episode NEXT.',
    pinnedComment: 'Did your breathing slow down with me? Tap subscribe so Meditation Episode NEXT is waiting for you.',
  },
  {
    id: 'sh-md-02',
    spokenLine: 'Whenever your mind feels crowded and you want another guided pause with me, click subscribe so our next meditation finds you easily.',
    title: 'NEXT GUIDED PAUSE',
    sub: 'CLICK SUBSCRIBE · CALM BREATH',
    engagementPrompt: 'Click subscribe so our next guided meditation episode finds you whenever life feels crowded.',
    pinnedComment: 'Keep this calm breath handy for busy days. Click subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-03',
    spokenLine: 'If this peaceful breathing helped you slow down tonight, press subscribe so we can rest together in Meditation Episode NEXT.',
    title: 'REST TOGETHER AGAIN',
    sub: 'PRESS SUBSCRIBE · MEDITATION',
    engagementPrompt: 'Press subscribe if you want to rest together again in Meditation Episode NEXT.',
    pinnedComment: 'Hope your jaw and shoulders feel softer now. Press subscribe to join Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-04',
    spokenLine: 'If you want gentle guided meditations waiting beside you every week, tap subscribe and keep breathing with me one episode at a time.',
    title: 'ONE CALM EPISODE AT A TIME',
    sub: 'TAP SUBSCRIBE · PEACEFUL MIND',
    engagementPrompt: 'Tap subscribe for gentle guided meditation episodes waiting beside you every week.',
    pinnedComment: 'Which part helped you relax most, the breath or the music? Tap subscribe for our next episode.',
  },
  {
    id: 'sh-md-05',
    spokenLine: 'Before you return to your busy day, click subscribe if you want to hear my calm voice guiding you again in our next meditation.',
    title: 'CALM VOICE GUIDING YOU',
    sub: 'CLICK SUBSCRIBE · DAILY RESET',
    engagementPrompt: 'Click subscribe if you want my calm voice guiding your next quiet reset.',
    pinnedComment: 'Whenever you need five quiet breaths, click subscribe so Meditation Episode NEXT is one tap away.',
  },
  {
    id: 'sh-md-06',
    spokenLine: 'If soft music and slow guidance gave your tired mind a real break, press subscribe so you never miss Meditation Episode NEXT.',
    title: 'A BREAK FOR YOUR MIND',
    sub: 'PRESS SUBSCRIBE · STAY PEACEFUL',
    engagementPrompt: 'Press subscribe so you never miss Meditation Episode NEXT when your mind needs a quiet break.',
    pinnedComment: 'Sending you calm energy for the rest of your day. Press subscribe to breathe with me again.',
  },
  {
    id: 'sh-md-07',
    spokenLine: 'Stay gentle with yourself today. Tap subscribe if you want another soothing meditation episode waiting for your next quiet moment.',
    title: 'FOR YOUR QUIET MOMENTS',
    sub: 'TAP SUBSCRIBE · GENTLE BREATH',
    engagementPrompt: 'Tap subscribe so another soothing meditation episode waits for your next quiet moment.',
    pinnedComment: 'Tap subscribe if you want gentle guided relaxation ready whenever stress builds up.',
  },
  {
    id: 'sh-md-08',
    spokenLine: 'If this reset felt good for your whole body, click subscribe so we can slow down together again in Meditation Episode NEXT.',
    title: 'SLOW DOWN WITH ME AGAIN',
    sub: 'CLICK SUBSCRIBE · BODY & MIND',
    engagementPrompt: 'Click subscribe so we can slow down together again in Meditation Episode NEXT.',
    pinnedComment: 'Notice how calm feels right now. Click subscribe to come back for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-09',
    spokenLine: 'Whenever anxiety or stress gets noisy, press subscribe so our guided meditation episodes are always right here to steady your breath.',
    title: 'STEADY YOUR BREATH HERE',
    sub: 'PRESS SUBSCRIBE · SAFE CALM',
    engagementPrompt: 'Press subscribe so our guided meditation episodes stay right here whenever stress gets noisy.',
    pinnedComment: 'I am glad you paused to breathe today. Press subscribe so you never lose these guided pauses.',
  },
  {
    id: 'sh-md-10',
    spokenLine: 'If you loved this calm episode and want more gentle breathing sessions from me, tap subscribe so tomorrow brings you fresh peace.',
    title: 'FRESH PEACE TOMORROW',
    sub: 'TAP SUBSCRIBE · MEDITATION SERIES',
    engagementPrompt: 'Tap subscribe for more gentle breathing sessions and fresh calm tomorrow.',
    pinnedComment: 'Thank you for breathing with me. Tap subscribe to join Meditation Episode NEXT.',
  },
];

const SHORT_UNIVERSAL_WOMEN_HOOKS = [
  {
    id: 'sh-uw-01',
    spokenLine: 'If you want a warm, honest friend speaking straight to your heart again tomorrow, tap subscribe so my voice stays right beside you.',
    title: 'LISTEN TO ME AGAIN',
    sub: 'TAP SUBSCRIBE · FOR EVERY WOMAN',
    engagementPrompt: 'If you want a warm friend speaking softly to your heart again tomorrow, tap subscribe.',
    pinnedComment: 'No matter what season of life you are in, tap subscribe if you want to hear me again tomorrow.',
  },
  {
    id: 'sh-uw-02',
    spokenLine: 'Whether you are tired from work, study, motherhood, or quiet worries, click subscribe so you always have this peaceful corner waiting.',
    title: 'ALWAYS HERE FOR YOU',
    sub: 'CLICK SUBSCRIBE · QUIET SUPPORT',
    engagementPrompt: 'Click subscribe so this peaceful corner is always waiting after long, tiring days.',
    pinnedComment: 'Every woman deserves a gentle space to exhale. Click subscribe so you never lose this corner.',
  },
  {
    id: 'sh-uw-03',
    spokenLine: 'If my words reminded you to be kinder to yourself today, press subscribe so I can sit beside you again whenever you need calm.',
    title: 'BE KINDER TO YOURSELF',
    sub: 'PRESS SUBSCRIBE · DAILY SUPPORT',
    engagementPrompt: 'Press subscribe so I can sit beside you again whenever you need gentle encouragement.',
    pinnedComment: 'You are doing better than you think. Press subscribe if you want a soft reminder again soon.',
  },
  {
    id: 'sh-uw-04',
    spokenLine: 'If you love gentle reminders made for real women carrying quiet stress, tap subscribe so we can keep walking forward together.',
    title: 'WALK FORWARD TOGETHER',
    sub: 'TAP SUBSCRIBE · QUIET HEART',
    engagementPrompt: 'Tap subscribe if you want gentle daily reminders made for real women.',
    pinnedComment: 'Glad you stopped here today. Tap subscribe if you want more calm words waiting tomorrow.',
  },
  {
    id: 'sh-uw-05',
    spokenLine: 'Before you scroll on to the noise, click subscribe if you want to listen to me again on days you need soft strength and peace.',
    title: 'SOFT STRENGTH & PEACE',
    sub: 'CLICK SUBSCRIBE · STAY CLOSE',
    engagementPrompt: 'Click subscribe if you want to listen again whenever you need soft strength and peace.',
    pinnedComment: 'Click subscribe so calm encouragement is always one tap away when life feels loud.',
  },
  {
    id: 'sh-uw-06',
    spokenLine: 'If you felt calmer just sitting here for a minute, press subscribe so tomorrow brings you another gentle story or calm voice note.',
    title: 'ANOTHER GENTLE PAUSE',
    sub: 'PRESS SUBSCRIBE · STORIES & CALM',
    engagementPrompt: 'Press subscribe for another gentle story or calming voice note tomorrow.',
    pinnedComment: 'Drop one word for how your day feels right now, and press subscribe to hear me again.',
  },
  {
    id: 'sh-uw-07',
    spokenLine: 'You deserve quiet spaces where nothing is demanded from you. Tap subscribe if you want to come back and listen to me again.',
    title: 'NOTHING DEMANDED HERE',
    sub: 'TAP SUBSCRIBE · JUST REST',
    engagementPrompt: 'Tap subscribe to come back anytime you want a quiet space where nothing is demanded from you.',
    pinnedComment: 'Rest without guilt today, and tap subscribe if you would love to listen again tomorrow.',
  },
  {
    id: 'sh-uw-08',
    spokenLine: 'If this reminded you that you are not behind and not alone, click subscribe so my calm voice stays easy to find every week.',
    title: 'NOT BEHIND, NOT ALONE',
    sub: 'CLICK SUBSCRIBE · STAY CONNECTED',
    engagementPrompt: 'Click subscribe so my calm voice stays easy to find whenever doubt creeps in.',
    pinnedComment: 'Take life one soft step at a time. Click subscribe to listen to me again soon.',
  },
  {
    id: 'sh-uw-09',
    spokenLine: 'Whenever your day feels heavy and you want gentle company without judgment, press subscribe so I am waiting right here for you.',
    title: 'COMPANY WITHOUT JUDGMENT',
    sub: 'PRESS SUBSCRIBE · QUIET HEART',
    engagementPrompt: 'Press subscribe so gentle company without judgment is always waiting here for you.',
    pinnedComment: 'Sending warmth to whatever you are carrying today. Press subscribe to stay close.',
  },
  {
    id: 'sh-uw-10',
    spokenLine: 'Thank you for giving yourself this calm minute. Tap subscribe if you want to listen to our next story or meditation episode with me.',
    title: 'NEXT STORY & MEDITATION',
    sub: 'TAP SUBSCRIBE · QUIET HEART HEALING',
    engagementPrompt: 'Tap subscribe to listen to our next story or guided meditation episode.',
    pinnedComment: 'So glad you gave yourself this minute. Tap subscribe to join our next story or meditation.',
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
        recentShortStory: Array.isArray(raw.recentShortStory) ? raw.recentShortStory : [],
        recentShortMeditation: Array.isArray(raw.recentShortMeditation) ? raw.recentShortMeditation : [],
        recentShortUniversal: Array.isArray(raw.recentShortUniversal) ? raw.recentShortUniversal : [],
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
    recentShortStory: [],
    recentShortMeditation: [],
    recentShortUniversal: [],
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
 * Selects a non-repeating Subscribe (YouTube) or Follow (Facebook) ending hook matched to format, contentFormat & episode.
 */
export async function pickUniqueEndingHook({
  rootDir = process.cwd(),
  format = 'short',
  scriptStyle = 'meditation',
  audioMood = 'rain-piano',
  contentFormat = null,
  episodeNumber = null,
  nextTeaser = null,
  platform = 'youtube',
} = {}) {
  const isFacebook = String(platform || 'youtube').toLowerCase() === 'facebook';
  const dataRoot = getDataRoot(rootDir);
  const state = await readUsedHooksState(dataRoot);
  const effFormat = contentFormat || scriptStyle;

  let pool = LONG_OUTRO_HOOKS;
  let stateKey = 'recentLong';
  if (format === 'short' || isFacebook) {
    if (effFormat === 'story-episode') {
      pool = SHORT_STORY_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortStory';
    } else if (effFormat === 'meditation-episode') {
      pool = SHORT_MEDITATION_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortMeditation';
    } else if (effFormat === 'universal-women') {
      pool = SHORT_UNIVERSAL_WOMEN_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortUniversal';
    } else if (effFormat === 'heartbreak-support' || effFormat === 'heartbreak-healing' || audioMood === 'heartbreak-comfort') {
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

  const nextEpLabel = Number.isFinite(Number(episodeNumber)) && Number(episodeNumber) > 0
    ? String(Number(episodeNumber) + 1)
    : 'next';
  const injectEpisode = (val) => {
    let s = String(val || '');
    if (nextEpLabel === 'next') {
      s = s
        .replace(/\bMeditation Episode NEXT\b/g, 'our next meditation episode')
        .replace(/\bEPISODE NEXT\b/g, 'THE NEXT EPISODE')
        .replace(/\bEpisode NEXT\b/g, 'the next episode')
        .replace(/\bNEXT\b/g, 'NEXT');
    } else {
      s = s.replace(/\bNEXT\b/g, nextEpLabel);
    }
    return s;
  };

  const maybeAdapt = (val) => sanitizeText(isFacebook ? adaptTextForFacebook(injectEpisode(val)) : injectEpisode(val));
  let spokenLine = maybeAdapt(chosen.spokenLine || '');
  let title = maybeAdapt(chosen.title || '');
  let sub = maybeAdapt(chosen.sub || '');
  let engagementPrompt = maybeAdapt(chosen.engagementPrompt || '');
  let pinnedComment = maybeAdapt(chosen.pinnedComment || '');

  if (format === 'long' && (effFormat === 'story-episode' || effFormat === 'meditation-episode')) {
    const epKind = effFormat === 'story-episode' ? 'Episode' : 'Meditation Episode';
    const nextNum = Number.isFinite(Number(episodeNumber)) && Number(episodeNumber) > 0 ? Number(episodeNumber) + 1 : null;
    title = maybeAdapt(nextNum ? `WAIT FOR ${epKind.toUpperCase()} ${nextNum}` : `LISTEN TO OUR NEXT ${epKind.toUpperCase()}`);
    sub = maybeAdapt(nextTeaser ? `${nextTeaser.slice(0, 68)}` : `TAP SUBSCRIBE SO YOU NEVER MISS ${epKind.toUpperCase()} ${nextNum || 'NEXT'}`);
    spokenLine = maybeAdapt(
      nextNum
        ? `If you want to listen to me again in ${epKind} ${nextNum}, tap subscribe so I am right here waiting for you.`
        : `If you want to listen to our next calming ${epKind.toLowerCase()}, tap subscribe so you never miss it.`
    );
    engagementPrompt = maybeAdapt(
      nextTeaser
        ? `${nextTeaser} Tap subscribe if you want to hear the next episode right beside me.`
        : engagementPrompt
    );
    pinnedComment = maybeAdapt(
      nextNum
        ? `Thank you for spending this calm moment with me. Tap subscribe so you are right here for ${epKind} ${nextNum}.`
        : pinnedComment
    );
  }

  const result = {
    id: chosen.id,
    platform: isFacebook ? 'facebook' : 'youtube',
    spokenLine,
    title,
    sub,
    engagementPrompt,
    pinnedComment,
  };

  if (result.spokenLine) assertCleanCopy('endingHook.spokenLine', result.spokenLine);
  assertCleanCopy('endingHook.title', result.title);
  assertCleanCopy('endingHook.sub', result.sub);
  assertCleanCopy('endingHook.engagementPrompt', result.engagementPrompt);
  assertCleanCopy('endingHook.pinnedComment', result.pinnedComment);

  return result;
}
