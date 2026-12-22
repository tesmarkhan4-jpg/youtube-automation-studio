import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'Tap like if this comforted you, leave a heart in the comments, share it with a hurting friend, and subscribe so I am here tomorrow night.',
    title: 'HEAL RIGHT BESIDE ME',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment a heart · Share with a friend · Subscribe for comfort',
    engagementPrompt: 'Tap like if this softened your night, comment a heart below, share it with one friend who hurts, and subscribe to stay close.',
    pinnedComment: 'Drop a heart if you needed this tonight. Like to save, share it with a woman who needs warmth, and subscribe so tomorrow finds you gently.',
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'Give this a like to keep it close, comment one word for how you feel, share it with someone who cries quietly, and subscribe for tomorrow.',
    title: 'KEEP THIS COMFORT CLOSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to keep · Comment one word · Share quietly · Subscribe for tomorrow',
    engagementPrompt: 'Like this to keep it saved, comment one word for how your heart feels, share with a friend, and subscribe for daily healing.',
    pinnedComment: 'Write one word below for how your heart feels right now. Like, share this with someone who needs it, and subscribe to hear me again.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'If my voice eased your chest, tap like, say amen or here in the comments, share this with a sister in pain, and subscribe for more.',
    title: 'NEVER CARRY PAIN ALONE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if calmed · Comment here · Share with a sister · Subscribe for daily peace',
    engagementPrompt: 'Tap like if this eased your chest, comment here below, share with a sister carrying heavy pain, and subscribe for nightly comfort.',
    pinnedComment: 'Type "here" or a moon below so you feel less alone tonight. Like, share with a sister, and subscribe for our next calm talk.',
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'Save this with a like, tell me you are worthy in the comments, share it with a woman starting over, and subscribe to walk with me.',
    title: 'YOU ARE STILL WORTHY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment worthy · Share with a friend · Subscribe to walk with me',
    engagementPrompt: 'Save this with a like, comment "I am worthy" below, share it with a woman rebuilding life, and subscribe so we walk forward together.',
    pinnedComment: 'Claim this softly by commenting "I am worthy." Like to save for hard days, share with a friend, and subscribe to stay beside me.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'Press like if you felt understood, drop a flower in the comments, send this to someone lonely tonight, and subscribe for tomorrow evening.',
    title: 'FEEL UNDERSTOOD AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if seen · Comment a flower · Share tonight · Subscribe for tomorrow',
    engagementPrompt: 'Press like if you felt understood, leave a flower in the comments, share with someone lonely, and subscribe for tomorrow evening.',
    pinnedComment: 'Leave a gentle flower below if my voice spoke to your heart. Like, share with someone lonely tonight, and subscribe to listen again.',
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'Like this for two in the morning nights, comment where you are listening from, share it with a friend, and subscribe so I stay nearby.',
    title: 'HERE AT 2 AM FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like for 2 AM · Comment your city · Share with a friend · Subscribe anytime',
    engagementPrompt: 'Like this to save for 2 AM nights, comment your city below, share with someone awake, and subscribe so calm stays close.',
    pinnedComment: 'Where are you listening from tonight? Comment your city, tap like, share with a friend awake late, and subscribe for nightly comfort.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'Tap like if you are ready for peace, comment healing below, share this with another strong woman, and subscribe to listen again soon.',
    title: 'READY FOR REAL PEACE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like for peace · Comment healing · Share strength · Subscribe to listen again',
    engagementPrompt: 'Tap like if you are choosing peace, comment "healing" below, share with another strong woman, and subscribe to hear me again.',
    pinnedComment: 'Comment "healing" below if you are ready for calmer mornings. Like, share this with a woman who needs strength, and subscribe.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Hit like softly, leave me a prayer or heart below, share this with someone rebuilding trust, and subscribe so tomorrow brings you calm.',
    title: 'COME STRAIGHT BACK',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment a heart · Share hope · Subscribe for calm tomorrow',
    engagementPrompt: 'Tap like softly, leave a kind note or heart below, share with someone rebuilding trust, and subscribe for calm tomorrow.',
    pinnedComment: 'Drop a heart or short prayer in the comments tonight. Like to keep close, share hope with a friend, and subscribe to stay connected.',
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'Like this reminder, write one thing you are letting go of below, share it with a tired friend, and subscribe for our next night talk.',
    title: 'LET HEAVY WEIGHT GO',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like reminder · Comment what goes · Share with a friend · Subscribe for more',
    engagementPrompt: 'Like this reminder, comment one worry you are letting go of tonight, share with a tired friend, and subscribe for our next talk.',
    pinnedComment: 'What is one heavy feeling you want to leave behind tonight? Comment below, like, share with a friend, and subscribe to heal with me.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'Give a quiet like, comment yes if you deserve better love, share this with a sister, and subscribe so I sit with you again tomorrow.',
    title: 'DESERVE HONEST LOVE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment yes · Share with a sister · Subscribe for tomorrow',
    engagementPrompt: 'Give a quiet like, comment "yes" if you know you deserve honest love, share with a sister, and subscribe for tomorrow.',
    pinnedComment: 'Comment "yes" if you are learning to love yourself more deeply. Like, share with a sister, and subscribe to hear me tomorrow.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'Tap like to save these words, drop a calm emoji below, share it with someone hurting silently, and subscribe for gentle daily comfort.',
    title: 'SILENT COMFORT DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment emoji · Share silently · Subscribe for daily comfort',
    engagementPrompt: 'Tap like to save these words, drop a calm emoji below, share with someone hurting silently, and subscribe for daily comfort.',
    pinnedComment: 'Leave one calm emoji if your shoulders dropped even slightly. Like to save, share with a friend, and subscribe for daily warmth.',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'Like this if you stayed loyal, comment I am enough below, share it with a woman who doubts herself, and subscribe to keep healing here.',
    title: 'STAYING LOYAL MATTERS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if loyal · Comment enough · Share support · Subscribe to keep healing',
    engagementPrompt: 'Like this if you stayed loyal, comment "I am enough", share with a woman doubting herself, and subscribe to keep healing here.',
    pinnedComment: 'Type "I am enough" below so you see it in writing. Like to save, share with someone who doubts herself, and subscribe.',
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'Tap like if you breathed easier, drop a cloud or heart below, share this calm minute with a friend, and subscribe for tomorrow.',
    title: 'BREATHE EASIER DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if calmed · Comment emoji · Share calm · Subscribe for tomorrow',
    engagementPrompt: 'Tap like if you breathed easier, comment a heart below, share this calm pause with a friend, and subscribe for tomorrow.',
    pinnedComment: 'Did your breath slow down even a little? Comment a heart, like to save, share with a busy friend, and subscribe for daily calm.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'Save this pause with a like, comment calm if it helped, share it with someone stressed today, and subscribe to listen again tomorrow.',
    title: 'SAVE THIS QUIET PAUSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment calm · Share with a friend · Subscribe to return',
    engagementPrompt: 'Save this pause with a like, comment "calm" below, share with someone stressed today, and subscribe to listen again tomorrow.',
    pinnedComment: 'Type "calm" if you needed this break today. Like to keep close, share with a stressed friend, and subscribe for tomorrow.',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Give this a like, tell me what sound relaxes you most below, share this with a friend, and subscribe so peace is one tap away.',
    title: 'PEACE IS ONE TAP AWAY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment your sound · Share peace · Subscribe for daily rest',
    engagementPrompt: 'Like this video, comment which sound relaxes you most, share with a friend, and subscribe so peace stays one tap away.',
    pinnedComment: 'Rain, ocean waves, or soft piano: which calms you fastest? Comment below, like, share, and subscribe for daily quiet mixes.',
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'Press like before you sleep, comment your time right now, share this gentle break with someone tired, and subscribe for nightly calm.',
    title: 'REST EASY TONIGHT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to rest · Comment your time · Share tonight · Subscribe for nightly calm',
    engagementPrompt: 'Press like before sleep, comment what time it is for you, share with someone tired, and subscribe for nightly calm.',
    pinnedComment: 'What time is it where you are resting right now? Comment below, like, share with a friend, and subscribe for our next night mix.',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'Tap like if your mind slowed down, drop a star in the comments, send this to a friend who overthinks, and subscribe for daily peace.',
    title: 'SLOW YOUR MIND DOWN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if slowed · Comment a star · Share calm · Subscribe for daily peace',
    engagementPrompt: 'Tap like if your mind slowed down, leave a star below, share with a friend who overthinks, and subscribe for daily peace.',
    pinnedComment: 'Leave a quiet star if your thoughts feel lighter. Like to save, share with an overthinker, and subscribe for tomorrow.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'Like this gently, comment one good thing from today, share this quiet view with a loved one, and subscribe so I am here tomorrow.',
    title: 'FIND ONE SOFT MOMENT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like gently · Comment gratitude · Share view · Subscribe for tomorrow',
    engagementPrompt: 'Like gently, comment one small good thing from today, share with a loved one, and subscribe for tomorrow.',
    pinnedComment: 'Share one small good moment from today in the comments. Like, share this view with someone you love, and subscribe.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Hit like to keep this close, drop a leaf or moon below, share it with someone working hard today, and subscribe to rest with us.',
    title: 'REST WITH US DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to keep · Comment emoji · Share with a worker · Subscribe to rest',
    engagementPrompt: 'Like to keep close, drop a moon below, share with someone working hard, and subscribe to rest with us daily.',
    pinnedComment: 'Drop a moon if you listen at night or a leaf if daytime helps most. Like, share, and subscribe to stay close.',
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'Tap like softly, comment where you are watching from, share this breath with your best friend, and subscribe for our next calm video.',
    title: 'SHARE A CALM BREATH',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment your place · Share with bestie · Subscribe for more',
    engagementPrompt: 'Tap like softly, comment where you are watching from, share with your best friend, and subscribe for our next calm video.',
    pinnedComment: 'Where in the world are you taking this breath from? Comment below, like, share with your best friend, and subscribe.',
  },
];

const SHORT_STORY_HOOKS = [
  {
    id: 'sh-st-01',
    spokenLine: 'Tap like if you saw yourself in her story, comment Episode NEXT below, share this with a sister, and subscribe so you never miss it.',
    title: 'HEAR EPISODE NEXT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if relatable · Comment Ep NEXT · Share story · Subscribe for Ep NEXT',
    engagementPrompt: 'Tap like if you saw yourself in her, comment "Episode NEXT", share with a sister, and subscribe so you never miss the next chapter.',
    pinnedComment: 'Want Episode NEXT waiting tomorrow? Comment "Episode NEXT", tap like, share this chapter with a friend, and subscribe.',
  },
  {
    id: 'sh-st-02',
    spokenLine: 'Give this chapter a like, tell me which line hit your heart below, share it with a close friend, and subscribe for Episode NEXT.',
    title: 'WAIT FOR THE NEXT CHAPTER',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like chapter · Comment your line · Share with friend · Subscribe for Ep NEXT',
    engagementPrompt: 'Like this chapter, comment which line stayed with you, share with a close friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Which moment in her story felt closest to yours? Comment below, like, share with a friend, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-03',
    spokenLine: 'Save this story with a like, comment yes for more episodes, share it with a woman who needs peace, and subscribe for Episode NEXT.',
    title: 'NEXT STORY WAITS FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment yes · Share peace · Subscribe for Ep NEXT',
    engagementPrompt: 'Save this story with a like, comment "yes" for more episodes, share with a woman needing peace, and subscribe for Episode NEXT.',
    pinnedComment: 'Comment "yes" if you want more relaxing women story episodes like this. Like, share, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-04',
    spokenLine: 'Like this softly, drop a heart if you chose yourself too, share this with your best friend, and subscribe to hear Episode NEXT.',
    title: 'CHOOSE YOURSELF SERIES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment a heart · Share with bestie · Subscribe for Ep NEXT',
    engagementPrompt: 'Like softly, leave a heart if you are choosing yourself too, share with your best friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Drop a heart if you are learning to protect your peace. Like, share with your best friend, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-05',
    spokenLine: 'Press like for quiet bedtime stories, comment one word for this chapter, share it tonight, and subscribe so Episode NEXT finds you.',
    title: 'BEDTIME STORY CHAPTERS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like story · Comment one word · Share tonight · Subscribe for Ep NEXT',
    engagementPrompt: 'Press like for bedtime stories, comment one word for this chapter, share tonight, and subscribe for Episode NEXT.',
    pinnedComment: 'Describe this chapter in one word below. Like to save, share with a woman who loves calm stories, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-06',
    spokenLine: 'Tap like if this slowed your evening, tell me where you are listening from, share with a friend, and subscribe for Episode NEXT.',
    title: 'KEEP YOUR PLACE HERE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like evening · Comment city · Share chapter · Subscribe for Ep NEXT',
    engagementPrompt: 'Tap like if this slowed your evening, comment your city, share with a friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Where are you listening from tonight? Comment below, like, share this story, and subscribe so you catch Episode NEXT.',
  },
  {
    id: 'sh-st-07',
    spokenLine: 'Hit like to support gentle stories, comment me too if this felt real, share it with someone tired, and subscribe for Episode NEXT.',
    title: 'QUIET STRENGTH SERIES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like stories · Comment me too · Share calm · Subscribe for Ep NEXT',
    engagementPrompt: 'Like to support gentle stories, comment "me too" if this felt real, share with someone tired, and subscribe for Episode NEXT.',
    pinnedComment: 'Comment "me too" if her quiet strength reminded you of your own. Like, share, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-08',
    spokenLine: 'Leave a gentle like, comment your favorite line below, send this story to a sister who needs it, and subscribe for Episode NEXT.',
    title: 'NEXT CHAPTER COMING SOON',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment line · Share with sister · Subscribe for Ep NEXT',
    engagementPrompt: 'Leave a like, comment your favorite line, share with a sister who needs calm, and subscribe for Episode NEXT.',
    pinnedComment: 'Cannot wait to read Episode NEXT with you. Comment your favorite line, like, share with a sister, and subscribe.',
  },
];

const SHORT_MEDITATION_HOOKS = [
  {
    id: 'sh-md-01',
    spokenLine: 'Tap like if your shoulders dropped, comment lighter below, share this breath with a stressed friend, and subscribe for Meditation Episode NEXT.',
    title: 'BREATHE IN EPISODE NEXT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if relaxed · Comment lighter · Share breath · Subscribe for Ep NEXT',
    engagementPrompt: 'Tap like if your shoulders dropped, comment "lighter", share with a stressed friend, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Did your jaw and shoulders loosen? Comment "lighter", like to save, share with a friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-02',
    spokenLine: 'Save this reset with a like, comment calm if you breathed along, share it with someone anxious, and subscribe for Meditation Episode NEXT.',
    title: 'NEXT GUIDED PAUSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment calm · Share reset · Subscribe for Ep NEXT',
    engagementPrompt: 'Save this reset with a like, comment "calm" if you breathed along, share with someone anxious, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Type "calm" after your exhale. Like to keep close, share with someone stressed today, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-03',
    spokenLine: 'Give this a like, leave a lotus or heart below, share this pause with a busy friend, and subscribe for Meditation Episode NEXT.',
    title: 'REST TOGETHER AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like pause · Comment emoji · Share calm · Subscribe for Ep NEXT',
    engagementPrompt: 'Give this a like, leave a heart below, share with a busy friend, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Drop a heart if your mind feels even slightly quieter. Like, share with a busy friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-04',
    spokenLine: 'Press like to bookmark this breath, comment what stress you released, share it with someone tired, and subscribe for Meditation Episode NEXT.',
    title: 'ONE CALM EPISODE AT A TIME',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like bookmark · Comment stress · Share rest · Subscribe for Ep NEXT',
    engagementPrompt: 'Like to bookmark this breath, comment what you released, share with someone tired, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'What worry did you let go of in that breath? Comment below, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-05',
    spokenLine: 'Tap like softly, tell me if you listen morning or night below, share this with a loved one, and subscribe for Meditation Episode NEXT.',
    title: 'CALM VOICE GUIDING YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment AM or PM · Share calm · Subscribe for Ep NEXT',
    engagementPrompt: 'Tap like softly, comment morning or night, share with a loved one, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Do you love guided calm in the morning or at bedtime? Comment below, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-06',
    spokenLine: 'Like this guided break, drop a peace emoji below, share it with a coworker or sister, and subscribe for Meditation Episode NEXT.',
    title: 'A BREAK FOR YOUR MIND',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like break · Comment emoji · Share with sister · Subscribe for Ep NEXT',
    engagementPrompt: 'Like this break, drop a peace emoji below, share with a sister, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Sending you steady breath for the rest of today. Comment a peace emoji, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-07',
    spokenLine: 'Hit like if this softened your chest, comment ready for peace, share with someone overwhelmed, and subscribe for Meditation Episode NEXT.',
    title: 'FOR YOUR QUIET MOMENTS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if soft · Comment ready · Share pause · Subscribe for Ep NEXT',
    engagementPrompt: 'Like if this softened your chest, comment "ready", share with someone overwhelmed, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Comment "ready" if you want more calm breathwork. Like to save, share with a friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-08',
    spokenLine: 'Give a quiet like, tell me what sound you want next below, share this calm episode, and subscribe for Meditation Episode NEXT.',
    title: 'FRESH PEACE TOMORROW',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like quiet · Comment sound · Share episode · Subscribe for Ep NEXT',
    engagementPrompt: 'Give a quiet like, comment what sound helps you most, share this episode, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Which sound should we use next: ocean waves, singing bowls, or forest rain? Comment, like, share, and subscribe for Episode NEXT.',
  },
];

const SHORT_UNIVERSAL_WOMEN_HOOKS = [
  {
    id: 'sh-uw-01',
    spokenLine: 'Tap like if you needed to hear this, comment I am enough below, share with a woman you care for, and subscribe for tomorrow.',
    title: 'FOR EVERY WOMAN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if needed · Comment enough · Share love · Subscribe for tomorrow',
    engagementPrompt: 'Tap like if you needed this, comment "I am enough", share with a woman you care for, and subscribe for tomorrow.',
    pinnedComment: 'Say it softly by commenting "I am enough." Like to save, share with a friend, and subscribe for daily encouragement.',
  },
  {
    id: 'sh-uw-02',
    spokenLine: 'Give this a like, tell me what season you are in below, share it with a hardworking friend, and subscribe to stay beside me.',
    title: 'ALWAYS HERE FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like reminder · Comment season · Share friend · Subscribe anytime',
    engagementPrompt: 'Give a like, comment what season you are carrying right now, share with a friend, and subscribe to stay beside me.',
    pinnedComment: 'Student, working, mother, single, or starting fresh: what season are you in? Comment, like, share, and subscribe.',
  },
  {
    id: 'sh-uw-03',
    spokenLine: 'Save this reminder with a like, drop a heart below, send it to your best friend today, and subscribe for gentle daily words.',
    title: 'BE KINDER TO YOURSELF',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment a heart · Share to bestie · Subscribe daily',
    engagementPrompt: 'Save this with a like, leave a heart below, share with your best friend today, and subscribe for gentle daily words.',
    pinnedComment: 'Drop a heart if you are learning to be softer with yourself. Like, share with your best friend, and subscribe.',
  },
  {
    id: 'sh-uw-04',
    spokenLine: 'Press like softly, comment one word for your day, share this with someone who feels behind, and subscribe so we walk together.',
    title: 'NOT BEHIND, NOT ALONE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment one word · Share hope · Subscribe together',
    engagementPrompt: 'Press like softly, comment one word for your day, share with someone feeling behind, and subscribe so we walk together.',
    pinnedComment: 'Describe your day in one honest word below. Like, share with a friend who feels behind, and subscribe to listen again.',
  },
  {
    id: 'sh-uw-05',
    spokenLine: 'Tap like if you smiled softly, comment yes to peace below, share with another woman carrying stress, and subscribe for tomorrow.',
    title: 'SOFT STRENGTH & PEACE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment yes · Share peace · Subscribe for tomorrow',
    engagementPrompt: 'Tap like if this felt warm, comment "yes" to peace, share with a woman carrying stress, and subscribe for tomorrow.',
    pinnedComment: 'Comment "yes" if you are choosing calm over pressure today. Like, share with a friend, and subscribe for daily support.',
  },
  {
    id: 'sh-uw-06',
    spokenLine: 'Like this for heavy days, comment where you are listening from, share it with a sister, and subscribe for our next story or meditation.',
    title: 'STORIES & CALM DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like for later · Comment city · Share sister · Subscribe for episodes',
    engagementPrompt: 'Like for heavy days, comment where you listen from, share with a sister, and subscribe for our next story or meditation.',
    pinnedComment: 'Where in the world are you listening from today? Comment below, like, share with a sister, and subscribe for daily episodes.',
  },
  {
    id: 'sh-uw-07',
    spokenLine: 'Hit like gently, tell me what topic your heart needs next, share this with a loved one, and subscribe so calm is always waiting.',
    title: 'NOTHING DEMANDED HERE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like gently · Comment topic · Share love · Subscribe anytime',
    engagementPrompt: 'Hit like gently, comment what topic helps you most, share with a loved one, and subscribe so calm stays close.',
    pinnedComment: 'What topic should I speak on next for you? Comment below, like, share with someone you love, and subscribe.',
  },
  {
    id: 'sh-uw-08',
    spokenLine: 'Tap like to keep this close, drop a butterfly or heart below, share this with someone tired, and subscribe to hear me again tomorrow.',
    title: 'LISTEN TO ME AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to keep · Comment emoji · Share warmth · Subscribe for tomorrow',
    engagementPrompt: 'Tap like to keep close, drop a heart below, share with someone tired, and subscribe to hear me again tomorrow.',
    pinnedComment: 'Leave a heart if this gave you a gentle breath today. Like, share with someone tired, and subscribe to hear me tomorrow.',
  },
];

const LONG_OUTRO_HOOKS = [
  {
    id: 'lg-01',
    spokenLine: 'If this brought you calm, tap like, share where you are listening from in the comments, send this to a tired friend, and subscribe for tomorrow.',
    title: 'KEEP THIS CALM CLOSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment city · Share with a friend · Subscribe for tomorrow',
    engagementPrompt: 'Tap like to save this session, comment where you are listening from, share with a tired friend, and subscribe for tomorrow evening.',
    pinnedComment: 'Where in the world are you resting tonight? Comment below, like to save for sleepless hours, share with a friend, and subscribe.',
  },
  {
    id: 'lg-02',
    spokenLine: 'Press like to save this for heavy nights, comment one word for how you feel, share it with someone stressed, and subscribe to stay close.',
    title: 'NEVER LOSE THIS SPACE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment one word · Share calm · Subscribe anytime',
    engagementPrompt: 'Like to save this for heavy nights, comment one word for how you feel, share with someone stressed, and subscribe to stay close.',
    pinnedComment: 'Write one word for how you want to feel tonight. Like, share with a friend who needs rest, and subscribe for daily episodes.',
  },
  {
    id: 'lg-03',
    spokenLine: 'Tap like if you love gentle audio, tell me which sound calms you fastest below, share with a sister, and subscribe for our next session.',
    title: 'CALM EVENINGS & STORIES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like audio · Comment sound · Share sister · Subscribe for next',
    engagementPrompt: 'Tap like if this helped, comment which sound calms you fastest, share with a sister, and subscribe for our next session.',
    pinnedComment: 'Ocean waves, forest birds, singing bowls, or rain piano: which helps you rest fastest? Comment, like, share, and subscribe.',
  },
  {
    id: 'lg-04',
    spokenLine: 'Give this a quiet like, drop a heart in the comments, send this video to someone you care for, and subscribe for daily peace.',
    title: 'SHARE PEACE WITH SOMEONE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like softly · Comment a heart · Share love · Subscribe daily',
    engagementPrompt: 'Give a quiet like, drop a heart below, share this with someone you care for, and subscribe for daily peace.',
    pinnedComment: 'Thank you for spending your calm time with us. Comment a heart, like, share with someone you love, and subscribe.',
  },
  {
    id: 'lg-05',
    spokenLine: 'Tap like to keep this in your favorites, comment what topic you need next, share with a friend, and subscribe so you never miss us.',
    title: 'REQUEST OUR NEXT EPISODE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like favorite · Comment topic · Share friend · Subscribe for more',
    engagementPrompt: 'Like to keep in your favorites, comment what topic you need next, share with a friend, and subscribe to stay close.',
    pinnedComment: 'Which relaxing story or sleep theme should we create next? Comment your wish, like, share with a friend, and subscribe.',
  },
  {
    id: 'lg-06',
    spokenLine: 'Like gently if your shoulders dropped, leave a moon or flower below, share this calm hour with someone lonely, and subscribe for tomorrow.',
    title: 'SLEEP & REST DEEPLY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if calmed · Comment emoji · Share calm · Subscribe nightly',
    engagementPrompt: 'Like gently if your shoulders dropped, drop a moon below, share with someone lonely, and subscribe for tomorrow night.',
    pinnedComment: 'Wishing you gentle, uninterrupted rest tonight. Drop a moon below, like, share with someone lonely, and subscribe.',
  },
];

const SHORT_PSYCHOLOGY_HOOKS = [
  {
    id: 'sh-ps-01',
    spokenLine: 'Like this if you have noticed it too, drop your take below, share with a sharp friend, and subscribe for more Quiet Signal.',
    title: 'SPOT THE QUIET SIGNAL',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if true · Comment your take · Share insight · Subscribe for more',
    engagementPrompt: 'Like if you have noticed this in real life, drop your thoughts in the comments, share with a sharp friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Have you noticed how quiet people catch everything first? Drop your take below, like, share with a friend, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-02',
    spokenLine: 'Save this with a like, comment one sign you always catch, share it with someone smart, and subscribe for daily breakdowns.',
    title: 'READ BETWEEN THE LINES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment a sign · Share smart · Subscribe daily',
    engagementPrompt: 'Save this with a like, comment one subtle sign you always notice, share with someone observant, and subscribe to Quiet Signal.',
    pinnedComment: 'What is the #1 subtle behavior that tells you everything about someone? Comment below, like, share, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-03',
    spokenLine: 'Hit like if this hit close, tell me which habit surprised you below, share with a friend, and subscribe to stay sharp.',
    title: 'STAY TWO STEPS AHEAD',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like insight · Comment below · Share with friend · Subscribe to stay sharp',
    engagementPrompt: 'Like if this resonated, comment which point surprised you most, share with a friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Which part stood out most to you? Comment below, tap like, share with someone who appreciates sharp psychology, and subscribe.',
  },
  {
    id: 'sh-ps-04',
    spokenLine: 'Tap like to keep this in mind, comment true if you agree, share with someone learning boundaries, and subscribe for more.',
    title: 'MASTER QUIET CONFIDENCE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like reminder · Comment true · Share boundaries · Subscribe for more',
    engagementPrompt: 'Like to keep this sharp reminder, comment "true" if you agree, share with a friend, and subscribe for more from Quiet Signal.',
    pinnedComment: 'Do you agree that silence is often louder than arguing? Comment your view, like, share with a friend, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-05',
    spokenLine: 'Give this a like, comment where you are watching from, send it to your closest friend, and subscribe for weekly deep dives.',
    title: 'HUMAN BEHAVIOR DECODED',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like insight · Comment city · Share close friend · Subscribe for more',
    engagementPrompt: 'Like this video, comment where you are watching from, share with a close friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Where in the world are you watching Quiet Signal from? Comment below, like, share this insight, and subscribe.',
  },
  {
    id: 'sh-ps-06',
    spokenLine: 'Like this psychology truth, leave your own rule in the comments, share with a thinker, and subscribe to Quiet Signal.',
    title: 'QUIET OBSERVERS WIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like truth · Comment your rule · Share thinker · Subscribe Quiet Signal',
    engagementPrompt: 'Like this breakdown, share your own rule for reading people in the comments, send to a thinker, and subscribe to Quiet Signal.',
    pinnedComment: 'What is one unwritten rule of human behavior you learned the hard way? Comment below, like, share, and subscribe.',
  },
];

const LONG_PSYCHOLOGY_HOOKS = [
  {
    id: 'lg-ps-01',
    spokenLine: 'If this breakdown clicked for you, hit like, comment which pattern stood out most, share it with someone sharp, and subscribe to Quiet Signal.',
    title: 'QUIET SIGNAL DEEP DIVES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like breakdown · Comment pattern · Share with friend · Subscribe Quiet Signal',
    engagementPrompt: 'Which behavioral pattern in this breakdown stood out most to you? Like, comment below, share with a thoughtful friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Have you seen this exact pattern happen in real life? Share your experience below, like, pass this video to a sharp friend, and subscribe.',
  },
  {
    id: 'lg-ps-02',
    spokenLine: 'Tap like to save this essay, tell me your own read on this habit below, share with a close friend, and subscribe for the next breakdown.',
    title: 'READ PEOPLE CLEARER',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment your read · Share insight · Subscribe for next essay',
    engagementPrompt: 'Tap like to save this breakdown, comment your own take below, share it with a friend, and subscribe for weekly human psychology essays.',
    pinnedComment: 'What is the biggest clue that someone is playing mind games vs being honest? Comment below, like, share, and subscribe to Quiet Signal.',
  },
  {
    id: 'lg-ps-03',
    spokenLine: 'Give this a like if you value calm clarity, leave a comment with the next topic you want decoded, share it, and subscribe to Quiet Signal.',
    title: 'NEXT SIGNAL DECODED',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like clarity · Comment next topic · Share with friend · Subscribe Quiet Signal',
    engagementPrompt: 'Which psychology topic should we break down next? Comment your request below, like, share this video, and subscribe to Quiet Signal.',
    pinnedComment: 'Drop one social habit or body language puzzle you want decoded next. Like, share this with a thinker, and subscribe to Quiet Signal.',
  },
  {
    id: 'lg-ps-04',
    spokenLine: 'Hit like to support real psychology talk, drop where you are watching from in the comments, share with someone smart, and subscribe.',
    title: 'STAY CALM STAY SHARP',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like video · Comment your city · Share smart · Subscribe to Quiet Signal',
    engagementPrompt: 'Where in the world are you watching Quiet Signal from today? Comment below, like, share this essay, and subscribe.',
    pinnedComment: 'Where are you tuning in from today? Comment your city, tap like, share this with a friend who likes psychology, and subscribe.',
  },
  {
    id: 'lg-ps-05',
    spokenLine: 'Save this video with a like, comment one rule you live by around people, send it to someone rebuilding confidence, and subscribe.',
    title: 'UNSPOKEN SOCIAL RULES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like to save · Comment your rule · Share strength · Subscribe Quiet Signal',
    engagementPrompt: 'What is one boundary rule that changed how people treat you? Comment below, like, share with a friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Share one boundary that immediately raised your peace of mind. Like, comment below, send to a friend, and subscribe to Quiet Signal.',
  },
  {
    id: 'lg-ps-06',
    spokenLine: 'If you made it to the end, tap like, comment observant below, share this deep dive with one friend, and subscribe so we meet again.',
    title: 'OBSERVE MORE SAY LESS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Like if watched · Comment observant · Share deep dive · Subscribe for more',
    engagementPrompt: 'Comment "observant" if you watched to the end. Like to save, share with one smart friend, and subscribe to Quiet Signal.',
    pinnedComment: 'If you watched all the way to the end, type "observant" below. Like, share with a friend, and subscribe for our next behavioral breakdown.',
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
        recentShortPsychology: Array.isArray(raw.recentShortPsychology) ? raw.recentShortPsychology : [],
        recentLongPsychology: Array.isArray(raw.recentLongPsychology) ? raw.recentLongPsychology : [],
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
    recentShortPsychology: [],
    recentLongPsychology: [],
    recentFbShort: [],
    recentLong: [],
  };
}

function adaptTextForFacebook(str) {
  return String(str || '')
    .replace(/\bclick the subscribe button\b/gi, 'tap the follow button')
    .replace(/\bpress the subscribe button\b/gi, 'tap the follow button')
    .replace(/\btap the subscribe button\b/gi, 'tap the follow button')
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
 * Selects a non-repeating 4-action (Like + Comment + Share + Subscribe) ending hook matched to format & episode.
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
    if (effFormat === 'psychology') {
      pool = SHORT_PSYCHOLOGY_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortPsychology';
    } else if (effFormat === 'story-episode') {
      pool = SHORT_STORY_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortStory';
    } else if (effFormat === 'meditation-episode') {
      pool = SHORT_MEDITATION_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortMeditation';
    } else if (effFormat === 'universal-women' || effFormat === 'to-the-woman') {
      pool = SHORT_UNIVERSAL_WOMEN_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortUniversal';
    } else if (effFormat === 'heartbreak-support' || effFormat === 'heartbreak-healing' || audioMood === 'heartbreak-comfort') {
      pool = SHORT_HEARTBREAK_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortHeartbreak';
    } else {
      pool = SHORT_CALM_HOOKS;
      stateKey = isFacebook ? 'recentFbShort' : 'recentShortCalm';
    }
  } else if (effFormat === 'psychology') {
    pool = LONG_PSYCHOLOGY_HOOKS;
    stateKey = 'recentLongPsychology';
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
        .replace(/\bEp NEXT\b/g, 'next ep');
    } else {
      s = s.replace(/\bNEXT\b/g, nextEpLabel);
    }
    return s;
  };

  const maybeAdapt = (val) => sanitizeText(isFacebook ? adaptTextForFacebook(injectEpisode(val)) : injectEpisode(val));
  let spokenLine = maybeAdapt(chosen.spokenLine || '');
  let title = maybeAdapt(chosen.title || '');
  let sub = maybeAdapt(chosen.sub || 'LIKE · COMMENT · SHARE · SUBSCRIBE');
  let actionBarText = maybeAdapt(chosen.actionBarText || 'Like · Comment · Share · Subscribe');
  let engagementPrompt = maybeAdapt(chosen.engagementPrompt || '');
  let pinnedComment = maybeAdapt(chosen.pinnedComment || '');

  if (format === 'long' && (effFormat === 'story-episode' || effFormat === 'meditation-episode')) {
    const epKind = effFormat === 'story-episode' ? 'Episode' : 'Meditation Episode';
    const nextNum = Number.isFinite(Number(episodeNumber)) && Number(episodeNumber) > 0 ? Number(episodeNumber) + 1 : null;
    title = maybeAdapt(nextNum ? `WAIT FOR ${epKind.toUpperCase()} ${nextNum}` : `LISTEN TO OUR NEXT ${epKind.toUpperCase()}`);
    sub = maybeAdapt('LIKE · COMMENT · SHARE · SUBSCRIBE');
    actionBarText = maybeAdapt(
      nextNum
        ? `Like to save · Comment Ep ${nextNum} · Share with a friend · Subscribe for Ep ${nextNum}`
        : 'Like to save · Comment below · Share with a friend · Subscribe for next'
    );
    spokenLine = maybeAdapt(
      nextNum
        ? `Tap like if this brought you peace, leave a comment below, share it with a friend who needs calm, and subscribe so you catch ${epKind} ${nextNum}.`
        : `Tap like if this brought you peace, comment below, share it with a friend, and subscribe for our next ${epKind.toLowerCase()}.`
    );
    engagementPrompt = maybeAdapt(
      `${nextTeaser ? nextTeaser + ' ' : ''}Like to save this, comment below, share with a friend, and subscribe so you never miss the next episode.`
    );
    pinnedComment = maybeAdapt(
      nextNum
        ? `Thank you for spending this calm moment with me. Like, comment "ready", share with a friend, and subscribe for ${epKind} ${nextNum}.`
        : `Thank you for listening calmly with me. Like, comment a heart below, share with a friend, and subscribe for the next episode.`
    );
  }

  const result = {
    id: chosen.id,
    platform: isFacebook ? 'facebook' : 'youtube',
    spokenLine,
    title,
    sub,
    actionBarText,
    engagementPrompt,
    pinnedComment,
  };

  if (result.spokenLine) assertCleanCopy('endingHook.spokenLine', result.spokenLine);
  assertCleanCopy('endingHook.title', result.title);
  assertCleanCopy('endingHook.sub', result.sub);
  assertCleanCopy('endingHook.actionBarText', result.actionBarText);
  assertCleanCopy('endingHook.engagementPrompt', result.engagementPrompt);
  assertCleanCopy('endingHook.pinnedComment', result.pinnedComment);

  return result;
}

export const ALL_HOOK_POOLS = {
  SHORT_HEARTBREAK_HOOKS,
  SHORT_CALM_HOOKS,
  SHORT_STORY_HOOKS,
  SHORT_MEDITATION_HOOKS,
  SHORT_UNIVERSAL_WOMEN_HOOKS,
  SHORT_PSYCHOLOGY_HOOKS,
  LONG_PSYCHOLOGY_HOOKS,
  LONG_OUTRO_HOOKS,
};
