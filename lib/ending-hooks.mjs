import fs from 'node:fs/promises';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';

const USED_HOOKS_REL = 'assets/used-hooks.json';

const SHORT_HEARTBREAK_HOOKS = [
  {
    id: 'sh-hb-01',
    spokenLine: 'Stay close and subscribe for tomorrow night.',
    title: 'HEAL RIGHT BESIDE ME',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if this softened your night, comment a heart below, share it with one friend who hurts, and subscribe to stay close.',
    pinnedComment: 'Drop a heart if you needed this tonight. Like to save, share it with a woman who needs warmth, and subscribe so tomorrow finds you gently.',
  },
  {
    id: 'sh-hb-02',
    spokenLine: 'Tap subscribe so I am here tomorrow.',
    title: 'KEEP THIS COMFORT CLOSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this to keep it saved, comment one word for how your heart feels, share with a friend, and subscribe for daily healing.',
    pinnedComment: 'Write one word below for how your heart feels right now. Like, share this with someone who needs it, and subscribe to hear me again.',
  },
  {
    id: 'sh-hb-03',
    spokenLine: 'Subscribe to hear my voice tomorrow night.',
    title: 'NEVER CARRY PAIN ALONE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if this eased your chest, comment here below, share with a sister carrying heavy pain, and subscribe for nightly comfort.',
    pinnedComment: 'Type "here" or a moon below so you feel less alone tonight. Like, share with a sister, and subscribe for our next calm talk.',
  },
  {
    id: 'sh-hb-04',
    spokenLine: 'Walk gently with me and subscribe for tomorrow.',
    title: 'YOU ARE STILL WORTHY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Save this with a like, comment "I am worthy" below, share it with a woman rebuilding life, and subscribe so we walk forward together.',
    pinnedComment: 'Claim this softly by commenting "I am worthy." Like to save for hard days, share with a friend, and subscribe to stay beside me.',
  },
  {
    id: 'sh-hb-05',
    spokenLine: 'Subscribe softly for tomorrow evening comfort.',
    title: 'FEEL UNDERSTOOD AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Press like if you felt understood, leave a flower in the comments, share with someone lonely, and subscribe for tomorrow evening.',
    pinnedComment: 'Leave a gentle flower below if my voice spoke to your heart. Like, share with someone lonely tonight, and subscribe to listen again.',
  },
  {
    id: 'sh-hb-06',
    spokenLine: 'Tap subscribe so calm stays close at night.',
    title: 'HERE AT 2 AM FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this to save for 2 AM nights, comment your city below, share with someone awake, and subscribe so calm stays close.',
    pinnedComment: 'Where are you listening from tonight? Comment your city, tap like, share with a friend awake late, and subscribe for nightly comfort.',
  },
  {
    id: 'sh-hb-07',
    spokenLine: 'Choose peace tonight and subscribe for tomorrow.',
    title: 'READY FOR REAL PEACE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if you are choosing peace, comment "healing" below, share with another strong woman, and subscribe to hear me again.',
    pinnedComment: 'Comment "healing" below if you are ready for calmer mornings. Like, share this with a woman who needs strength, and subscribe.',
  },
  {
    id: 'sh-hb-08',
    spokenLine: 'Come right back tomorrow and tap subscribe.',
    title: 'COME STRAIGHT BACK',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like softly, leave a kind note or heart below, share with someone rebuilding trust, and subscribe for calm tomorrow.',
    pinnedComment: 'Drop a heart or short prayer in the comments tonight. Like to keep close, share hope with a friend, and subscribe to stay connected.',
  },
  {
    id: 'sh-hb-09',
    spokenLine: 'Let it go and subscribe for tomorrow night.',
    title: 'LET HEAVY WEIGHT GO',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this reminder, comment one worry you are letting go of tonight, share with a tired friend, and subscribe for our next talk.',
    pinnedComment: 'What is one heavy feeling you want to leave behind tonight? Comment below, like, share with a friend, and subscribe to heal with me.',
  },
  {
    id: 'sh-hb-10',
    spokenLine: 'You deserve better love. Subscribe for tomorrow.',
    title: 'DESERVE HONEST LOVE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Give a quiet like, comment "yes" if you know you deserve honest love, share with a sister, and subscribe for tomorrow.',
    pinnedComment: 'Comment "yes" if you are learning to love yourself more deeply. Like, share with a sister, and subscribe to hear me tomorrow.',
  },
  {
    id: 'sh-hb-11',
    spokenLine: 'Save your peace and subscribe for daily comfort.',
    title: 'SILENT COMFORT DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like to save these words, drop a calm emoji below, share with someone hurting silently, and subscribe for daily comfort.',
    pinnedComment: 'Leave one calm emoji if your shoulders dropped even slightly. Like to save, share with a friend, and subscribe for daily warmth.',
  },
  {
    id: 'sh-hb-12',
    spokenLine: 'You are enough. Subscribe to stay close.',
    title: 'STAYING LOYAL MATTERS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this if you stayed loyal, comment "I am enough", share with a woman doubting herself, and subscribe to keep healing here.',
    pinnedComment: 'Type "I am enough" below so you see it in writing. Like to save, share with someone who doubts herself, and subscribe.',
  },
];

const SHORT_CALM_HOOKS = [
  {
    id: 'sh-cm-01',
    spokenLine: 'Breathe easier and subscribe for tomorrow.',
    title: 'BREATHE EASIER DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if you breathed easier, comment a heart below, share this calm pause with a friend, and subscribe for tomorrow.',
    pinnedComment: 'Did your breath slow down even a little? Comment a heart, like to save, share with a busy friend, and subscribe for daily calm.',
  },
  {
    id: 'sh-cm-02',
    spokenLine: 'Save this pause and subscribe for tomorrow.',
    title: 'SAVE THIS QUIET PAUSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Save this pause with a like, comment "calm" below, share with someone stressed today, and subscribe to listen again tomorrow.',
    pinnedComment: 'Type "calm" if you needed this break today. Like to keep close, share with a stressed friend, and subscribe for tomorrow.',
  },
  {
    id: 'sh-cm-03',
    spokenLine: 'Tap subscribe so peace stays one click away.',
    title: 'PEACE IS ONE TAP AWAY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this video, comment which sound relaxes you most, share with a friend, and subscribe so peace stays one tap away.',
    pinnedComment: 'Rain, ocean waves, or soft piano: which calms you fastest? Comment below, like, share, and subscribe for daily quiet mixes.',
  },
  {
    id: 'sh-cm-04',
    spokenLine: 'Rest easy tonight and subscribe for tomorrow.',
    title: 'REST EASY TONIGHT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Press like before sleep, comment what time it is for you, share with someone tired, and subscribe for nightly calm.',
    pinnedComment: 'What time is it where you are resting right now? Comment below, like, share with a friend, and subscribe for our next night mix.',
  },
  {
    id: 'sh-cm-05',
    spokenLine: 'Slow your mind and subscribe for daily calm.',
    title: 'SLOW YOUR MIND DOWN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if your mind slowed down, leave a star below, share with a friend who overthinks, and subscribe for daily peace.',
    pinnedComment: 'Leave a quiet star if your thoughts feel lighter. Like to save, share with an overthinker, and subscribe for tomorrow.',
  },
  {
    id: 'sh-cm-06',
    spokenLine: 'Stay soft and subscribe for tomorrow.',
    title: 'FIND ONE SOFT MOMENT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like gently, comment one small good thing from today, share with a loved one, and subscribe for tomorrow.',
    pinnedComment: 'Share one small good moment from today in the comments. Like, share this view with someone you love, and subscribe.',
  },
  {
    id: 'sh-cm-07',
    spokenLine: 'Rest with us again and tap subscribe.',
    title: 'REST WITH US DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like to keep close, drop a moon below, share with someone working hard, and subscribe to rest with us daily.',
    pinnedComment: 'Drop a moon if you listen at night or a leaf if daytime helps most. Like, share, and subscribe to stay close.',
  },
  {
    id: 'sh-cm-08',
    spokenLine: 'Subscribe for another quiet breath tomorrow.',
    title: 'SHARE A CALM BREATH',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like softly, comment where you are watching from, share with your best friend, and subscribe for our next calm video.',
    pinnedComment: 'Where in the world are you taking this breath from? Comment below, like, share with your best friend, and subscribe.',
  },
];

const SHORT_STORY_HOOKS = [
  {
    id: 'sh-st-01',
    spokenLine: 'Subscribe to catch Episode NEXT tomorrow.',
    title: 'HEAR EPISODE NEXT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if you saw yourself in her, comment "Episode NEXT", share with a sister, and subscribe so you never miss the next chapter.',
    pinnedComment: 'Want Episode NEXT waiting tomorrow? Comment "Episode NEXT", tap like, share this chapter with a friend, and subscribe.',
  },
  {
    id: 'sh-st-02',
    spokenLine: 'Tap subscribe for Episode NEXT.',
    title: 'WAIT FOR THE NEXT CHAPTER',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this chapter, comment which line stayed with you, share with a close friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Which moment in her story felt closest to yours? Comment below, like, share with a friend, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-03',
    spokenLine: 'Save your spot and subscribe for Episode NEXT.',
    title: 'NEXT STORY WAITS FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Save this story with a like, comment "yes" for more episodes, share with a woman needing peace, and subscribe for Episode NEXT.',
    pinnedComment: 'Comment "yes" if you want more relaxing women story episodes like this. Like, share, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-04',
    spokenLine: 'Choose yourself and subscribe for Episode NEXT.',
    title: 'CHOOSE YOURSELF SERIES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like softly, leave a heart if you are choosing yourself too, share with your best friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Drop a heart if you are learning to protect your peace. Like, share with your best friend, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-05',
    spokenLine: 'Subscribe so Episode NEXT finds you.',
    title: 'BEDTIME STORY CHAPTERS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Press like for bedtime stories, comment one word for this chapter, share tonight, and subscribe for Episode NEXT.',
    pinnedComment: 'Describe this chapter in one word below. Like to save, share with a woman who loves calm stories, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-06',
    spokenLine: 'Keep your place and subscribe for Episode NEXT.',
    title: 'KEEP YOUR PLACE HERE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if this slowed your evening, comment your city, share with a friend, and subscribe for Episode NEXT.',
    pinnedComment: 'Where are you listening from tonight? Comment below, like, share this story, and subscribe so you catch Episode NEXT.',
  },
  {
    id: 'sh-st-07',
    spokenLine: 'Stay close and subscribe for Episode NEXT.',
    title: 'QUIET STRENGTH SERIES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like to support gentle stories, comment "me too" if this felt real, share with someone tired, and subscribe for Episode NEXT.',
    pinnedComment: 'Comment "me too" if her quiet strength reminded you of your own. Like, share, and subscribe for Episode NEXT.',
  },
  {
    id: 'sh-st-08',
    spokenLine: 'Subscribe gently for Episode NEXT.',
    title: 'NEXT CHAPTER COMING SOON',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Leave a like, comment your favorite line, share with a sister who needs calm, and subscribe for Episode NEXT.',
    pinnedComment: 'Cannot wait to read Episode NEXT with you. Comment your favorite line, like, share with a sister, and subscribe.',
  },
];

const SHORT_MEDITATION_HOOKS = [
  {
    id: 'sh-md-01',
    spokenLine: 'Subscribe for Meditation Episode NEXT.',
    title: 'BREATHE IN EPISODE NEXT',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if your shoulders dropped, comment "lighter", share with a stressed friend, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Did your jaw and shoulders loosen? Comment "lighter", like to save, share with a friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-02',
    spokenLine: 'Save this breath and subscribe for Episode NEXT.',
    title: 'NEXT GUIDED PAUSE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Save this reset with a like, comment "calm" if you breathed along, share with someone anxious, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Type "calm" after your exhale. Like to keep close, share with someone stressed today, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-03',
    spokenLine: 'Breathe again tomorrow and subscribe for Episode NEXT.',
    title: 'REST TOGETHER AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Give this a like, leave a heart below, share with a busy friend, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Drop a heart if your mind feels even slightly quieter. Like, share with a busy friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-04',
    spokenLine: 'Tap subscribe for Meditation Episode NEXT.',
    title: 'ONE CALM EPISODE AT A TIME',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like to bookmark this breath, comment what you released, share with someone tired, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'What worry did you let go of in that breath? Comment below, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-05',
    spokenLine: 'Stay calm and subscribe for Episode NEXT.',
    title: 'CALM VOICE GUIDING YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like softly, comment morning or night, share with a loved one, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Do you love guided calm in the morning or at bedtime? Comment below, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-06',
    spokenLine: 'Subscribe to rest with Episode NEXT.',
    title: 'A BREAK FOR YOUR MIND',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like this break, drop a peace emoji below, share with a sister, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Sending you steady breath for the rest of today. Comment a peace emoji, like, share, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-07',
    spokenLine: 'Choose calm and subscribe for Episode NEXT.',
    title: 'FOR YOUR QUIET MOMENTS',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like if this softened your chest, comment "ready", share with someone overwhelmed, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Comment "ready" if you want more calm breathwork. Like to save, share with a friend, and subscribe for Meditation Episode NEXT.',
  },
  {
    id: 'sh-md-08',
    spokenLine: 'Fresh peace waits in Episode NEXT. Subscribe.',
    title: 'FRESH PEACE TOMORROW',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Give a quiet like, comment what sound helps you most, share this episode, and subscribe for Meditation Episode NEXT.',
    pinnedComment: 'Which sound should we use next: ocean waves, singing bowls, or forest rain? Comment, like, share, and subscribe for Episode NEXT.',
  },
];

const SHORT_UNIVERSAL_WOMEN_HOOKS = [
  {
    id: 'sh-uw-01',
    spokenLine: 'You are enough. Subscribe for tomorrow.',
    title: 'FOR EVERY WOMAN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if you needed this, comment "I am enough", share with a woman you care for, and subscribe for tomorrow.',
    pinnedComment: 'Say it softly by commenting "I am enough." Like to save, share with a friend, and subscribe for daily encouragement.',
  },
  {
    id: 'sh-uw-02',
    spokenLine: 'Stay beside me and subscribe for tomorrow.',
    title: 'ALWAYS HERE FOR YOU',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Give a like, comment what season you are carrying right now, share with a friend, and subscribe to stay beside me.',
    pinnedComment: 'Student, working, mother, single, or starting fresh: what season are you in? Comment, like, share, and subscribe.',
  },
  {
    id: 'sh-uw-03',
    spokenLine: 'Be kind to yourself and subscribe.',
    title: 'BE KINDER TO YOURSELF',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Save this with a like, leave a heart below, share with your best friend today, and subscribe for gentle daily words.',
    pinnedComment: 'Drop a heart if you are learning to be softer with yourself. Like, share with your best friend, and subscribe.',
  },
  {
    id: 'sh-uw-04',
    spokenLine: 'Walk gently with me and subscribe.',
    title: 'NOT BEHIND, NOT ALONE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Press like softly, comment one word for your day, share with someone feeling behind, and subscribe so we walk together.',
    pinnedComment: 'Describe your day in one honest word below. Like, share with a friend who feels behind, and subscribe to listen again.',
  },
  {
    id: 'sh-uw-05',
    spokenLine: 'Choose peace today and subscribe for tomorrow.',
    title: 'SOFT STRENGTH & PEACE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Tap like if this felt warm, comment "yes" to peace, share with a woman carrying stress, and subscribe for tomorrow.',
    pinnedComment: 'Comment "yes" if you are choosing calm over pressure today. Like, share with a friend, and subscribe for daily support.',
  },
  {
    id: 'sh-uw-06',
    spokenLine: 'Tap subscribe for gentle daily comfort.',
    title: 'STORIES & CALM DAILY',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Like for heavy days, comment where you listen from, share with a sister, and subscribe for our next story or meditation.',
    pinnedComment: 'Where in the world are you listening from today? Comment below, like, share with a sister, and subscribe for daily episodes.',
  },
  {
    id: 'sh-uw-07',
    spokenLine: 'Calm waits right here. Subscribe softly.',
    title: 'NOTHING DEMANDED HERE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
    engagementPrompt: 'Hit like gently, comment what topic helps you most, share with a loved one, and subscribe so calm stays close.',
    pinnedComment: 'What topic should I speak on next for you? Comment below, like, share with someone you love, and subscribe.',
  },
  {
    id: 'sh-uw-08',
    spokenLine: 'Tap subscribe to hear me again tomorrow.',
    title: 'LISTEN TO ME AGAIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe for daily peace',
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
    spokenLine: 'Subscribe to Quiet Signal for tomorrow.',
    title: 'SPOT THE QUIET SIGNAL',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
    engagementPrompt: 'Like if you have noticed this in real life, drop your thoughts in the comments, share with a sharp friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Have you noticed how quiet people catch everything first? Drop your take below, like, share with a friend, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-02',
    spokenLine: 'Hit subscribe if you caught that too.',
    title: 'READ BETWEEN THE LINES',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
    engagementPrompt: 'Save this with a like, comment one subtle sign you always notice, share with someone observant, and subscribe to Quiet Signal.',
    pinnedComment: 'What is the #1 subtle behavior that tells you everything about someone? Comment below, like, share, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-03',
    spokenLine: 'Stay two steps ahead. Subscribe to Quiet Signal.',
    title: 'STAY TWO STEPS AHEAD',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
    engagementPrompt: 'Like if this resonated, comment which point surprised you most, share with a friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Which part stood out most to you? Comment below, tap like, share with someone who appreciates sharp psychology, and subscribe.',
  },
  {
    id: 'sh-ps-04',
    spokenLine: 'Subscribe for quiet confidence breakdowns daily.',
    title: 'MASTER QUIET CONFIDENCE',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
    engagementPrompt: 'Like to keep this sharp reminder, comment "true" if you agree, share with a friend, and subscribe for more from Quiet Signal.',
    pinnedComment: 'Do you agree that silence is often louder than arguing? Comment your view, like, share with a friend, and subscribe to Quiet Signal.',
  },
  {
    id: 'sh-ps-05',
    spokenLine: 'Subscribe to Quiet Signal for sharper insight.',
    title: 'HUMAN BEHAVIOR DECODED',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
    engagementPrompt: 'Like this video, comment where you are watching from, share with a close friend, and subscribe to Quiet Signal.',
    pinnedComment: 'Where in the world are you watching Quiet Signal from? Comment below, like, share this insight, and subscribe.',
  },
  {
    id: 'sh-ps-06',
    spokenLine: 'Keep observing and subscribe to Quiet Signal.',
    title: 'QUIET OBSERVERS WIN',
    sub: 'LIKE · COMMENT · SHARE · SUBSCRIBE',
    actionBarText: 'Subscribe to Quiet Signal',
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
