import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = 'UCPSD9bwe8V55OrLxt4K2LRw';
const EXISTING_NATURE_PLAYLIST_ID = 'PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l';
const MAKE_MONEY_PLAYLIST_ID = 'PLwJkzv3xQZ4220OCq6iA6KH7mrQsMTDJ0';
const REPORT_PATH = path.join(import.meta.dirname, 'seo-update-report.json');

const DELETE_VIDEO_IDS = [
  { id: 'EsVwokaU5hs', reason: 'Off-niche Card Rummy video with gambling referral link policy risk' },
  { id: 'eQSDIBdHzFY', reason: 'Empty 0:00 public live stream stub with 0 views' },
  { id: 'kofRPrXkvHs', reason: 'Off-niche 0:32 2021 status promo video' },
];

const PRIVATE_VIDEO = {
  id: 'UcHTJZo5-m0',
  reason: 'Off-niche madeForKids animal names quiz clashing with 25-34 adult relaxation audience',
};

const PLAYLIST_DEFS = {
  nature: {
    id: EXISTING_NATURE_PLAYLIST_ID,
    title: '4K Nature, Birds & Scenic Relaxation',
    description:
      'Relax with 4K scenic landscapes, colorful birds, wildlife, and calming nature music from Random stars. Ideal for unwinding, background TV ambience, and mindful breaks.',
  },
  sleep: {
    title: 'Deep Sleep & Rain Sounds (Calming Night Music)',
    description:
      'Drift into deeper rest with gentle piano, ocean waves, rain sounds, and calming sleep music designed to quiet racing thoughts and relieve stress.',
  },
  study: {
    title: 'Study Focus & Deep Work Ambient Music',
    description:
      'Boost concentration during studying, reading, and deep work with soft ambient piano, acoustic instrumentals, and peaceful nature backdrops.',
  },
  meditation: {
    title: 'Mindfulness Meditation & Yoga Music',
    description:
      'Slow down, breathe deeply, and restore inner balance with peaceful meditation, mindfulness, and yoga soundscapes.',
  },
};

function buildDescription({ lead, chapters, engagementPrompt, playlists, hashtags }) {
  const chapterLines = chapters.map(([ts, label]) => `${ts} ${label}`).join('\n');
  return [
    lead,
    '',
    'Chapters:',
    chapterLines,
    '',
    'Explore More Playlists on Random stars:',
    `• Deep Sleep & Rain Sounds: https://www.youtube.com/playlist?list=${playlists.sleep}`,
    `• Study Focus & Deep Work: https://www.youtube.com/playlist?list=${playlists.study}`,
    `• 4K Nature & Scenic Relaxation: https://www.youtube.com/playlist?list=${playlists.nature}`,
    `• Mindfulness Meditation & Yoga: https://www.youtube.com/playlist?list=${playlists.meditation}`,
    '',
    engagementPrompt,
    '',
    hashtags.join(' '),
  ].join('\n');
}

const VIDEO_SEO_SPECS = [
  {
    id: 'cfhMLDOs1uE',
    title: 'Peaceful Piano & Scenic Autumn Nature — Relaxing Music for Calm & Focus',
    lead: 'Unwind with soft piano music paired with scenic autumn landscapes for calm focus, stress relief, and peaceful evening rest.\nPut on headphones or play softly in the background while reading, studying, or resting.',
    chapters: [
      ['0:00', 'Soft Piano & Autumn Glow'],
      ['1:50', 'Golden Forest Serenity'],
      ['3:45', 'Peaceful Scenic Finale'],
    ],
    engagementPrompt:
      'Where are you listening from today, and are you studying, working, or relaxing? Let us know in the comments and tap Like if this brought you calm.',
    hashtags: ['#RelaxingMusic', '#PianoMusic', '#AutumnNature', '#StudyMusic'],
    tags: [
      'relaxing piano music',
      'scenic autumn nature',
      'peaceful piano music',
      'calming study music',
      'autumn relaxation video',
      'stress relief piano',
      'background music for reading',
      'nature relaxation film',
      'soothing instrumental music',
      'random stars',
    ],
  },
  {
    id: 'Y2JsmJBje-M',
    title: '8 Minutes of Healing Music & 4K Scenic Nature — Peaceful Stress Relief Mix',
    lead: 'Take 8 calm minutes to reset your mind with soothing healing music and 4K scenic nature views.\nDesigned to ease daily stress, quiet overthinking, and bring gentle mindfulness into your break.',
    chapters: [
      ['0:00', '4K Nature & Healing Intro'],
      ['2:45', 'Deep Stress Relief Flow'],
      ['5:30', 'Quiet Mindfulness Closing'],
    ],
    engagementPrompt:
      'Rate how relaxed you feel from 1 to 10 in the comments below, and subscribe for weekly 4K nature and ambient music mixes.',
    hashtags: ['#HealingMusic', '#4KNature', '#StressRelief', '#MeditationMusic'],
    tags: [
      'healing music 4k nature',
      '8 minutes relaxing music',
      '4k scenic relaxation',
      'stress relief music',
      'peaceful nature mix',
      'calming meditation music',
      'soothing background music',
      'mindfulness break music',
      'relaxing nature sounds',
      'random stars',
    ],
  },
  {
    id: 'PVKWwF-c-kc',
    title: '16-Minute Deep Sleep & Stress Relief Music — Peaceful Instrumental Ambience',
    lead: 'Release tension after a long day with 16 minutes of peaceful instrumental music crafted for deep sleep, calm reading, and evening stress relief.\nSave this track to your bedtime playlist for effortless nighttime wind-down.',
    chapters: [
      ['0:00', 'Evening Wind-Down Ambience'],
      ['5:30', 'Deep Restful Soundscape'],
      ['11:15', 'Gentle Sleep Fade'],
    ],
    engagementPrompt:
      'Which soundscape helps you sleep best — rain, ocean waves, forest ambience, or soft piano? Share your favorite in the comments.',
    hashtags: ['#DeepSleepMusic', '#StressRelief', '#SleepingMusic', '#CalmAmbience'],
    tags: [
      'deep sleep music',
      '16 minute sleep music',
      'stress relief instrumental',
      'peaceful sleeping music',
      'calm evening ambience',
      'bedtime relaxation music',
      'soothing sleep soundtrack',
      'meditation sleep music',
      'calm reading music',
      'random stars',
    ],
  },
  {
    id: 'YBKDxS8e0iA',
    title: 'Morning Walk Music — Calm & Uplifting Instrumental Relaxation',
    lead: 'Start your morning gently with calm, uplifting instrumental music and peaceful outdoor scenery.\nIdeal for morning walks, coffee time, journaling, or setting a positive tone for your day.',
    chapters: [
      ['0:00', 'Fresh Morning Atmosphere'],
      ['1:45', 'Peaceful Walk Rhythm'],
      ['3:40', 'Bright Calm Finale'],
    ],
    engagementPrompt:
      'What is your favorite part of a quiet morning routine? Comment below and tap Like to brighten someone else’s feed.',
    hashtags: ['#MorningMusic', '#CalmMusic', '#RelaxingInstrumental', '#PeacefulMorning'],
    tags: [
      'morning walk music',
      'calm morning music',
      'peaceful relaxation music',
      'uplifting instrumental',
      'morning coffee music',
      'positive relaxing music',
      'gentle background music',
      'morning meditation music',
      'calm outdoor ambience',
      'random stars',
    ],
  },
  {
    id: 'W_sQDa4P3nQ',
    title: 'Calm Piano Music & Winter Snow Views — Peaceful Study & Sleep Ambience',
    lead: 'Settle into quiet winter snow views accompanied by soft piano music for studying, reading, or drifting off to sleep.\nLet the gentle winter atmosphere slow down your thoughts and create a cozy focus space.',
    chapters: [
      ['0:00', 'Quiet Winter Snowfall'],
      ['2:20', 'Soft Piano Focus Flow'],
      ['4:40', 'Cozy Winter Sleep Fade'],
    ],
    engagementPrompt:
      'Do winter snow scenes make you feel sleepy or focused? Tell us in the comments and leave a Like if you enjoyed this view.',
    hashtags: ['#CalmPiano', '#WinterAmbience', '#StudyMusic', '#SleepMusic'],
    tags: [
      'calm piano music',
      'winter snow ambience',
      'piano music for studying',
      'snowfall relaxing video',
      'winter sleep music',
      'cozy background music',
      'quiet piano reading music',
      'peaceful winter scenery',
      'soft piano relaxation',
      'random stars',
    ],
  },
  {
    id: 'zlZ3bbX_kP0',
    title: 'Gentle Piano & Rain Sounds for Deep Sleep — Calm Night Ambience',
    lead: 'Fall asleep faster with soft piano melodies blended with gentle rain sounds to quiet your mind and ease anxiety.\nPlay beside your bed or while studying on rainy days for calm, steady focus.',
    chapters: [
      ['0:00', 'Soft Piano & Light Rain'],
      ['2:45', 'Deep Calm Rain Soundscape'],
      ['5:35', 'Peaceful Sleep Fade'],
    ],
    engagementPrompt:
      'Are you listening for sleep, study, or anxiety relief right now? Drop a comment below and subscribe for longer rain mixes.',
    hashtags: ['#RainSounds', '#PianoAndRain', '#SleepMusic', '#CalmNight'],
    tags: [
      'piano and rain sounds',
      'rain sounds for sleeping',
      'gentle piano sleep music',
      'calming night ambience',
      'stress relief rain music',
      'soft piano background music',
      'sleep music rain piano',
      'relaxing rain study music',
      'peaceful night sounds',
      'random stars',
    ],
  },
  {
    id: 'DiFatc4QRXs',
    title: 'Ultra 4K Nature Relaxation — Soothing Music with Natural Ambience',
    lead: 'Experience crisp Ultra 4K nature scenery paired with soothing ambient music to help you unwind, breathe, and recharge.\nGreat as a calming TV background or a quiet screen break between work sessions.',
    chapters: [
      ['0:00', 'Ultra 4K Scenic Opening'],
      ['1:45', 'Natural Soundscape & Calm'],
      ['3:35', 'Peaceful Horizon Closing'],
    ],
    engagementPrompt:
      'Which 4K nature view was your favorite in this video? Leave a comment and tap Like for more Ultra 4K relaxation films.',
    hashtags: ['#4KNature', '#RelaxingVideo', '#NatureSounds', '#AmbientMusic'],
    tags: [
      'ultra 4k nature relaxation',
      '4k relaxing video',
      'beautiful nature sounds',
      'soothing ambient music',
      '4k tv background nature',
      'calming scenic video',
      'relaxing nature film',
      'peaceful landscape 4k',
      'stress relief nature',
      'random stars',
    ],
  },
  {
    id: 'fTS7_A8zsF4',
    title: 'Exotic Birds in 4K Ultra HD — Calming Nature & Relaxing Music',
    lead: 'Watch vibrant birds in 4K Ultra HD set to gentle, calming background music for pure visual relaxation and stress relief.\nIdeal for nature lovers, mindful screen breaks, and peaceful living-room ambience.',
    chapters: [
      ['0:00', 'Colorful Birds in 4K'],
      ['1:30', 'Peaceful Perch & Flight'],
      ['3:05', 'Calm Nature Outro'],
    ],
    engagementPrompt:
      'Which bird stood out to you most? Share your favorite moment in the comments and like the video to support the channel.',
    hashtags: ['#4KBirds', '#NatureRelaxation', '#CalmingMusic', '#Wildlife4K'],
    tags: [
      'birds in 4k ultra hd',
      '4k bird video relaxing music',
      'beautiful birds 4k',
      'calming wildlife video',
      'relaxing bird scenery',
      'nature relaxation 4k',
      'peaceful bird watching',
      'soothing background video',
      'exotic birds ultra hd',
      'random stars',
    ],
  },
  {
    id: 'HhYh3aOJQ9E',
    title: 'Deep Sleep Meditation Music — Calming Soundscape for Peaceful Rest',
    lead: 'Prepare your mind and body for deeper rest with a slow, calming meditation soundscape designed to melt away stress.\nBreathe slowly as the ambient tones guide you toward quiet stillness.',
    chapters: [
      ['0:00', 'Settling Into Stillness'],
      ['2:30', 'Deep Sleep Resonance'],
      ['5:00', 'Quiet Restful Fade'],
    ],
    engagementPrompt:
      'What helps you fall asleep fastest after a busy day? Comment below and tap Like if this brought you peace tonight.',
    hashtags: ['#SleepMeditation', '#DeepSleep', '#MeditationMusic', '#CalmMind'],
    tags: [
      'deep sleep meditation music',
      'meditation for sleep',
      'calming sleep soundscape',
      'peaceful rest music',
      'nighttime meditation',
      'relaxing sleep ambient',
      'stress relief meditation',
      'quiet mind sleep music',
      'soothing night music',
      'random stars',
    ],
  },
  {
    id: '4YbYWNQFCgo',
    title: '10-Minute Mindfulness Meditation Music — Calm Your Mind & Be Present',
    lead: 'Take 10 intentional minutes to pause, breathe, and reconnect with the present moment using gentle mindfulness meditation music.\nGreat for morning centering, breathwork, or a calm midday reset.',
    chapters: [
      ['0:00', 'Arrival & Deep Breath'],
      ['3:30', 'Present-Moment Focus'],
      ['7:00', 'Gentle Grounding Return'],
    ],
    engagementPrompt:
      'Did you use this 10-minute session for morning mindfulness, breathwork, or an afternoon reset? Share in the comments.',
    hashtags: ['#Mindfulness', '#10MinuteMeditation', '#CalmMind', '#MeditationMusic'],
    tags: [
      '10 minute mindfulness meditation',
      'mindfulness meditation music',
      'be present meditation',
      '10 min calm music',
      'breathwork background music',
      'guided stillness ambience',
      'stress relief 10 minutes',
      'daily meditation soundtrack',
      'peaceful focus music',
      'random stars',
    ],
  },
  {
    id: '7m1o-_DmWQE',
    title: 'Peaceful Yoga & Meditation Music — Calming Stress Relief Soundtrack',
    lead: 'Flow through gentle stretching, yoga, or breathwork with nearly 9 minutes of peaceful, stress-relieving instrumental music.\nSmooth pacing keeps your breathing steady and your mind relaxed from start to finish.',
    chapters: [
      ['0:00', 'Warm-Up & Slow Breathing'],
      ['3:00', 'Steady Yoga Flow'],
      ['6:00', 'Savasana & Deep Calm'],
    ],
    engagementPrompt:
      'Do you prefer slow ambient music or nature sounds during your yoga practice? Tell us below and leave a Like.',
    hashtags: ['#YogaMusic', '#MeditationMusic', '#StressRelief', '#PeacefulMusic'],
    tags: [
      'yoga music relaxing',
      'peaceful yoga soundtrack',
      'meditation and yoga music',
      'calming stretching music',
      'stress relief yoga ambience',
      'savasana background music',
      'mindful movement music',
      'gentle wellness music',
      'soothing yoga flow',
      'random stars',
    ],
  },
  {
    id: 'kJOBWX4TPnw',
    title: '10-Minute Soothing Instrumental Music — Peaceful Relaxation & Calm',
    lead: 'Enjoy 10 minutes of gentle, soothing instrumental music created for quiet reading, calm reflection, and stress relief.\nLet the unhurried melody turn any room into a peaceful retreat.',
    chapters: [
      ['0:00', 'Gentle Instrumental Opening'],
      ['3:30', 'Warm Peaceful Melody'],
      ['7:05', 'Soft Reflective Ending'],
    ],
    engagementPrompt:
      'Save this to your study or evening playlist, and let us know in the comments what mood of music you want next.',
    hashtags: ['#InstrumentalMusic', '#SoothingMusic', '#RelaxingMusic', '#PeacefulCalm'],
    tags: [
      'soothing instrumental music',
      '10 minute relaxing music',
      'peaceful instrumental',
      'calm reading background',
      'gentle stress relief music',
      'soft acoustic ambience',
      'quiet evening music',
      'relaxing focus soundtrack',
      'peaceful melody',
      'random stars',
    ],
  },
  {
    id: 'Ra6A_qf0GWY',
    title: '4K Birds & Wildlife Relaxation — 5 Minutes of Stunning Nature & Calm Music',
    lead: 'Escape into 5 minutes of vivid 4K birds and wildlife footage paired with gentle, calming background music.\nA quick visual reset whenever you need a peaceful pause from work or screens.',
    chapters: [
      ['0:00', '4K Wildlife Opening'],
      ['1:55', 'Birds & Natural Harmony'],
      ['3:50', 'Calm Scenic Closing'],
    ],
    engagementPrompt:
      'Which wildlife clip caught your attention first? Drop a comment below and subscribe for more 4K nature mixes.',
    hashtags: ['#4KWildlife', '#Birds4K', '#NatureRelaxation', '#CalmingMusic'],
    tags: [
      '4k birds and animals',
      'wildlife relaxation video',
      '5 minutes 4k nature',
      'stunning nature calm music',
      'peaceful wildlife footage',
      '4k nature break',
      'relaxing animal scenery',
      'calming background video',
      'nature therapy 4k',
      'random stars',
    ],
  },
  {
    id: 'GhdRoDS-i1Q',
    title: '4K Wildlife & Scenic Nature — Calm Instrumental Background Music',
    lead: 'Explore stunning wildlife and scenic landscapes set to calm instrumental background music for effortless relaxation.\nIdeal for study breaks, living-room displays, or unwinding at the end of the day.',
    chapters: [
      ['0:00', 'Wild Nature & Horizon'],
      ['1:55', 'Animals in Calm Motion'],
      ['3:55', 'Peaceful Scenic Outro'],
    ],
    engagementPrompt:
      'Where are you watching from today? Drop your country in the comments and tap Like if you enjoy 4K wildlife films.',
    hashtags: ['#WildlifeHD', '#ScenicNature', '#CalmMusic', '#RelaxingVideo'],
    tags: [
      'wildlife hd relaxing video',
      'scenic nature calm music',
      'instrumental wildlife video',
      'peaceful animal scenes',
      'nature background video',
      'calming wildlife film',
      'relaxing nature scenery',
      'ambient animal video',
      'stress relief nature',
      'random stars',
    ],
  },
  {
    id: 'DgHyeVfdcuA',
    title: '5-Minute Deep Meditation Music — Relax Mind, Body & Inner Peace',
    lead: 'Reset your nervous system in just 5 minutes with deep meditation music and peaceful nature imagery for inner calm.\nClose your eyes, lengthen your exhale, and let go of tension.',
    chapters: [
      ['0:00', 'Grounding Breath Intro'],
      ['1:50', 'Deep Inner Peace'],
      ['3:50', 'Calm Awakening'],
    ],
    engagementPrompt:
      'How do you feel after 5 minutes of quiet breathing? Share a word in the comments and like this session to save it.',
    hashtags: ['#5MinuteMeditation', '#InnerPeace', '#DeepMeditation', '#Relaxation'],
    tags: [
      '5 minute meditation music',
      'super deep meditation',
      'relax mind body inner peace',
      'quick stress relief music',
      '5 min calm breathing',
      'peaceful nature meditation',
      'mindfulness 5 minutes',
      'anxiety relief meditation',
      'calming ambient music',
      'random stars',
    ],
  },
  {
    id: 'r8ttewRx4Rc',
    title: 'Satisfying Scenic Nature & Calming Music — Instant Stress Relief',
    lead: 'Slow down with satisfying scenic nature visuals and calming music designed for instant stress relief and quiet comfort.\nPerfect for taking a mindful pause whenever your day feels overwhelming.',
    chapters: [
      ['0:00', 'Calming Visual Opening'],
      ['1:45', 'Soothing Scenic Flow'],
      ['3:40', 'Peaceful Final Moments'],
    ],
    engagementPrompt:
      'If this video helped you feel calmer even for a minute, tap Like and tell us what you’re doing while listening.',
    hashtags: ['#SatisfyingNature', '#CalmingMusic', '#StressRelief', '#RelaxingVideo'],
    tags: [
      'satisfying relaxing video',
      'calming scenic nature',
      'instant stress relief music',
      'peaceful nature visuals',
      'soothing relaxing music',
      'calm mind video',
      'aesthetic nature relax',
      'ambient break video',
      'mindful relaxation',
      'random stars',
    ],
  },
  {
    id: 'VwDKCHABP4s',
    title: 'Deep Focus & Study Music — 5 Minutes of Ambient Concentration Music',
    lead: 'Sharpen your focus with 5 minutes of clean ambient study music and wildlife scenery built for deep concentration.\nNo lyrics and no distractions — ideal for short Pomodoro sprints or reading warm-ups.',
    chapters: [
      ['0:00', 'Focus Entry Tone'],
      ['1:55', 'Deep Concentration Flow'],
      ['3:50', 'Calm Sprint Finish'],
    ],
    engagementPrompt:
      'What subject or project are you working on right now? Comment below so we can cheer on your focus session.',
    hashtags: ['#DeepFocus', '#StudyMusic', '#ConcentrationMusic', '#AmbientMusic'],
    tags: [
      'deep focus music',
      'study concentration music',
      '5 minute study music',
      'ambient focus soundtrack',
      'no lyrics study music',
      'work focus background music',
      'calm concentration music',
      'reading ambient music',
      'pomodoro study music',
      'random stars',
    ],
  },
  {
    id: 'Wawkdxm6cwY',
    title: 'Autumn Calm: 13-Minute Soothing Instrumental Music for Meditation & Focus',
    lead: 'Step into a peaceful autumn atmosphere with 13 minutes of soothing instrumental music for meditation, studying, or deep relaxation.\nLet the warm tones ease mental fatigue and restore steady calm.',
    chapters: [
      ['0:00', 'Golden Autumn Atmosphere'],
      ['4:30', 'Deep Mindfulness Flow'],
      ['9:00', 'Gentle Grounding Finale'],
    ],
    engagementPrompt:
      'Which season brings you the deepest peace — Autumn, Winter, Spring, or Summer? Tell us in the comments below.',
    hashtags: ['#AutumnCalm', '#MeditationMusic', '#InstrumentalMusic', '#FocusMusic'],
    tags: [
      'autumn meditation music',
      '13 minute relaxing music',
      'soothing instrumental music',
      'autumn calm ambience',
      'peaceful focus soundtrack',
      'fall relaxation music',
      'stress relief instrumental',
      'meditation instrumental',
      'calm study ambience',
      'random stars',
    ],
  },
  {
    id: '66IcEmHl0ak',
    title: 'Ocean Waves & Soft Piano — Relaxing Sleep & Stress Relief Music',
    lead: 'Let rhythmic ocean waves and gentle piano melodies wash away stress and prepare your mind for restful sleep.\nIdeal for bedtime relaxation, reading, or calming anxiety after a long day.',
    chapters: [
      ['0:00', 'Ocean Shore & Soft Piano'],
      ['1:45', 'Rhythmic Wave Calm'],
      ['3:35', 'Peaceful Night Tide'],
    ],
    engagementPrompt:
      'Do ocean waves or rain sounds relax you more? Vote in the comments and tap Like if you love piano + ocean mixes.',
    hashtags: ['#OceanWaves', '#PianoMusic', '#SleepMusic', '#StressRelief'],
    tags: [
      'ocean waves piano music',
      'sleep music ocean waves',
      'stress relief wave sounds',
      'calming sea ambience',
      'piano and ocean sounds',
      'peaceful beach sleep music',
      'relaxing water sounds',
      'nighttime sleep piano',
      'soothing ocean music',
      'random stars',
    ],
  },
  {
    id: 'ee3bJI8jdp8',
    title: 'Deep Sleep & Stress Relief Music — Calm Night Meditation Soundtrack',
    lead: 'Unwind tonight with calming sleep and meditation music crafted to quiet racing thoughts and support deeper, more peaceful rest.\nPlay softly at bedtime or whenever you need gentle stillness.',
    chapters: [
      ['0:00', 'Quiet Evening Settling'],
      ['1:35', 'Deep Calm Soundscape'],
      ['3:15', 'Restful Sleep Outro'],
    ],
    engagementPrompt:
      'If this track helped you relax tonight, tap Like and comment what length (1 hour, 3 hours, or 8 hours) you want next.',
    hashtags: ['#DeepSleepMusic', '#StressRelief', '#MeditationMusic', '#SleepingMusic'],
    tags: [
      'deep sleep music',
      'calm night meditation',
      'stress relief sleeping music',
      'peaceful bedtime soundtrack',
      'soothing sleep ambience',
      'insomnia relief music',
      'quiet sleep relaxation',
      'gentle meditation sleep',
      'restful night music',
      'random stars',
    ],
  },
  {
    id: 'PKJOCemW96M',
    title: 'Peaceful Wildlife & Nature — 7 Minutes of Calming Meditation Music',
    lead: 'Immerse yourself in 7 minutes of peaceful wildlife scenes and calming meditation music to refresh your focus and lift your mood.\nA serene escape for breaks, mindfulness, or quiet evening listening.',
    chapters: [
      ['0:00', 'Serene Wildlife Opening'],
      ['2:30', 'Nature & Meditation Harmony'],
      ['5:05', 'Peaceful Closing'],
    ],
    engagementPrompt:
      'What animal or landscape helps you feel most connected to nature? Share in the comments and leave a Like.',
    hashtags: ['#MeditationMusic', '#NatureRelaxation', '#WildlifeCalm', '#PeacefulMusic'],
    tags: [
      'peaceful wildlife meditation',
      '7 minute meditation music',
      'calming animal nature video',
      'nature meditation ambience',
      'soothing wildlife background',
      'relaxing nature therapy',
      'mindful wildlife film',
      'calm music animals',
      'stress relief nature',
      'random stars',
    ],
  },
  {
    id: 'EQvWIy_S6ZQ',
    title: '4K Scenic Nature Relaxation Film — 12 Minutes of Peaceful Landscapes & Music',
    lead: 'Experience 12 minutes of breathtaking 4K scenic landscapes paired with calming ambient music — ideal for home TV displays, study breaks, or evening relaxation.',
    chapters: [
      ['0:00', '4K Landscape Panorama'],
      ['4:00', 'Scenic Calm Journey'],
      ['8:15', 'Tranquil Horizon Finale'],
    ],
    engagementPrompt:
      'Where in the world are you watching this 4K film from? Drop your city or country in the comments below.',
    hashtags: ['#4KNature', '#ScenicRelaxation', '#4KFilm', '#CalmingMusic'],
    tags: [
      '4k scenic relaxation film',
      '12 minute 4k nature',
      'peaceful landscapes 4k',
      'ultra hd nature relaxation',
      'ambient tv background 4k',
      'calming scenic video',
      '4k nature calming music',
      'scenic relaxation music',
      'visual meditation 4k',
      'random stars',
    ],
  },
  {
    id: '2ckZT-uQKr4',
    title: '4K Ultra HD Birds & Wildlife Collection — Calm Music for Focus & Relaxation',
    lead: 'Enjoy a curated 4K Ultra HD collection of birds and wildlife paired with calm ambient music for deep focus, reading, or quiet relaxation.',
    chapters: [
      ['0:00', '4K Birds Collection'],
      ['2:25', 'Wildlife & Calm Ambience'],
      ['4:50', 'Peaceful Nature Outro'],
    ],
    engagementPrompt:
      'Are you watching on Phone, Desktop, or TV today? Let us know in the comments and tap Like for more 4K collections.',
    hashtags: ['#4KBirds', '#4KWildlife', '#DeepFocus', '#RelaxingMusic'],
    tags: [
      '4k ultra hd birds collection',
      'wildlife 4k relaxation',
      'calm music deep focus',
      '4k animal relaxation',
      'birds and nature 4k',
      'peaceful study visuals',
      'ambient tv wildlife',
      'soothing nature collection',
      'ultra hd nature music',
      'random stars',
    ],
  },
  {
    id: 'XmHyjEVBLDk',
    title: 'Calm Nature & Sleep Music — 5 Minutes of Peaceful Natural Ambience',
    lead: 'Take 5 quiet minutes with calm nature visuals and gentle sleep music to lower stress, steady your breath, and ease into rest.',
    chapters: [
      ['0:00', 'Gentle Nature Ambience'],
      ['1:45', 'Deep Calm & Rest'],
      ['3:35', 'Soft Sleep Fade'],
    ],
    engagementPrompt:
      'Comment what time it is where you’re listening, and subscribe if you enjoy calm, distraction-free sleep and nature videos.',
    hashtags: ['#SleepMusic', '#CalmNature', '#RelaxingMusic', '#NaturalAmbience'],
    tags: [
      'calm nature sleep music',
      '5 minute sleep music',
      'peaceful natural ambience',
      'relaxing nature sounds',
      'gentle bedtime music',
      'stress relief nature music',
      'quiet sleep video',
      'calm natural music',
      'soothing evening ambience',
      'random stars',
    ],
  },
];

const PLAYLIST_ASSIGNMENTS = {
  nature: [
    'cfhMLDOs1uE',
    'Y2JsmJBje-M',
    'DiFatc4QRXs',
    'fTS7_A8zsF4',
    'Ra6A_qf0GWY',
    'GhdRoDS-i1Q',
    'r8ttewRx4Rc',
    'EQvWIy_S6ZQ',
    '2ckZT-uQKr4',
    'PKJOCemW96M',
    'YBKDxS8e0iA',
    'XmHyjEVBLDk',
  ],
  sleep: [
    'PVKWwF-c-kc',
    'zlZ3bbX_kP0',
    '66IcEmHl0ak',
    'HhYh3aOJQ9E',
    'ee3bJI8jdp8',
    'W_sQDa4P3nQ',
    'kJOBWX4TPnw',
    'XmHyjEVBLDk',
  ],
  study: [
    'W_sQDa4P3nQ',
    'VwDKCHABP4s',
    'cfhMLDOs1uE',
    'YBKDxS8e0iA',
    'kJOBWX4TPnw',
    'Wawkdxm6cwY',
    '2ckZT-uQKr4',
  ],
  meditation: [
    '4YbYWNQFCgo',
    '7m1o-_DmWQE',
    'DgHyeVfdcuA',
    'HhYh3aOJQ9E',
    'Y2JsmJBje-M',
    'Wawkdxm6cwY',
    'PKJOCemW96M',
  ],
};

const CHANNEL_DESCRIPTION = [
  'Welcome to Random stars — your calm sanctuary for 4K nature relaxation films, deep sleep music, study focus soundscapes, and mindfulness meditation.',
  '',
  'Whether you need peaceful piano and rain sounds for deep sleep, ambient nature visuals for studying and deep work, or calming instrumental music for yoga and stress relief, every mix is crafted to help you slow down, breathe, and reset.',
  '',
  "What You'll Find Here:",
  '• Deep Sleep & Rain Ambience (Calming night soundscapes)',
  '• Study, Work & Deep Focus (Ambient instrumental & nature backdrops)',
  '• 4K Scenic Nature & Birds (Relaxing wildlife visuals with soothing audio)',
  '• Yoga & Mindfulness Meditation (Stress-relief & healing soundtracks)',
  '',
  'New Shorts and full-length relaxation sessions uploaded weekly. Subscribe and turn on notifications so your next moment of calm is always ready.',
].join('\n');

const CHANNEL_KEYWORDS =
  '"relaxing music" "sleep music" "4k nature relaxation" "meditation music" "study focus music" "ambient music for studying" "deep sleep music" "piano rain sounds" "stress relief music" "yoga music" "calming nature sounds" "peaceful instrumental music" "mindfulness meditation" "ambient sleep sounds" "random stars"';

async function ytRequest(token, method, apiPath, bodyObj = null) {
  const url = `${API_BASE}/${apiPath.replace(/^\/+/, '')}`;
  const options = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(bodyObj ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(bodyObj ? { body: JSON.stringify(bodyObj) } : {}),
  };

  const res = await fetch(url, options);
  if (res.status === 204) {
    return null;
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    err.details = data?.error;
    throw err;
  }
  return data;
}

async function getPlaylistItems(token, playlistId) {
  const items = [];
  let pageToken = '';
  do {
    const qs = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '50',
    });
    if (pageToken) qs.set('pageToken', pageToken);
    const resp = await ytRequest(token, 'GET', `playlistItems?${qs.toString()}`);
    if (resp?.items?.length) items.push(...resp.items);
    pageToken = resp?.nextPageToken || '';
  } while (pageToken);
  return items;
}

async function main() {
  const token = await getAuthorizedAccessToken();
  const report = {
    executedAtUtc: new Date().toISOString(),
    deletedVideos: [],
    deletedPlaylists: [],
    privatizedVideos: [],
    playlists: {},
    playlistMembershipUpdates: [],
    updatedVideos: [],
    channelUpdate: null,
    errors: [],
  };

  // Phase A: Delete damaging items & hide off-niche kids video
  console.log('=== Phase A: Cleanup & Deletions ===');
  for (const target of DELETE_VIDEO_IDS) {
    try {
      await ytRequest(token, 'DELETE', `videos?id=${encodeURIComponent(target.id)}`);
      console.log(`DELETED video ${target.id} (${target.reason})`);
      report.deletedVideos.push({ ...target, status: 'deleted' });
    } catch (err) {
      if (err.status === 404) {
        console.log(`Video ${target.id} already deleted (404).`);
        report.deletedVideos.push({ ...target, status: 'already_absent' });
      } else {
        console.error(`Failed deleting video ${target.id}: ${err.message}`);
        report.errors.push({ phase: 'A_delete_video', id: target.id, error: err.message });
      }
    }
  }

  try {
    await ytRequest(token, 'DELETE', `playlists?id=${encodeURIComponent(MAKE_MONEY_PLAYLIST_ID)}`);
    console.log(`DELETED playlist ${MAKE_MONEY_PLAYLIST_ID} (Make Money Online)`);
    report.deletedPlaylists.push({ id: MAKE_MONEY_PLAYLIST_ID, title: 'Make Money Online', status: 'deleted' });
  } catch (err) {
    if (err.status === 404) {
      console.log(`Playlist ${MAKE_MONEY_PLAYLIST_ID} already deleted (404).`);
      report.deletedPlaylists.push({ id: MAKE_MONEY_PLAYLIST_ID, title: 'Make Money Online', status: 'already_absent' });
    } else {
      console.error(`Failed deleting playlist ${MAKE_MONEY_PLAYLIST_ID}: ${err.message}`);
      report.errors.push({ phase: 'A_delete_playlist', id: MAKE_MONEY_PLAYLIST_ID, error: err.message });
    }
  }

  try {
    await ytRequest(token, 'PUT', 'videos?part=status', {
      id: PRIVATE_VIDEO.id,
      status: {
        privacyStatus: 'private',
        selfDeclaredMadeForKids: true,
      },
    });
    console.log(`PRIVATIZED video ${PRIVATE_VIDEO.id} (${PRIVATE_VIDEO.reason})`);
    report.privatizedVideos.push({ ...PRIVATE_VIDEO, status: 'private' });
  } catch (err) {
    console.error(`Failed setting ${PRIVATE_VIDEO.id} to private: ${err.message}`);
    report.errors.push({ phase: 'A_privatize_video', id: PRIVATE_VIDEO.id, error: err.message });
  }

  // Phase B: Playlist Restructure (Idempotent)
  console.log('\n=== Phase B: Playlist Restructure ===');
  const existingPlaylistsResp = await ytRequest(token, 'GET', 'playlists?part=snippet,status&mine=true&maxResults=50');
  const existingPlaylists = existingPlaylistsResp?.items || [];

  try {
    await ytRequest(token, 'PUT', 'playlists?part=snippet,status', {
      id: PLAYLIST_DEFS.nature.id,
      snippet: {
        title: PLAYLIST_DEFS.nature.title,
        description: PLAYLIST_DEFS.nature.description,
        defaultLanguage: 'en',
      },
      status: { privacyStatus: 'public' },
    });
    console.log(`UPDATED playlist ${PLAYLIST_DEFS.nature.id} -> ${PLAYLIST_DEFS.nature.title}`);
  } catch (err) {
    console.error(`Failed updating playlist ${PLAYLIST_DEFS.nature.id}: ${err.message}`);
    report.errors.push({ phase: 'B_update_playlist', id: PLAYLIST_DEFS.nature.id, error: err.message });
  }

  const playlistIds = {
    nature: PLAYLIST_DEFS.nature.id,
  };

  for (const key of ['sleep', 'study', 'meditation']) {
    const def = PLAYLIST_DEFS[key];
    const match = existingPlaylists.find((p) => p.snippet?.title === def.title);
    if (match) {
      playlistIds[key] = match.id;
      console.log(`FOUND existing playlist "${def.title}" (${match.id})`);
    } else {
      try {
        const created = await ytRequest(token, 'POST', 'playlists?part=snippet,status', {
          snippet: {
            title: def.title,
            description: def.description,
            defaultLanguage: 'en',
          },
          status: { privacyStatus: 'public' },
        });
        playlistIds[key] = created.id;
        console.log(`CREATED playlist "${def.title}" (${created.id})`);
      } catch (err) {
        console.error(`Failed creating playlist "${def.title}": ${err.message}`);
        report.errors.push({ phase: 'B_create_playlist', key, error: err.message });
      }
    }
  }

  for (const [k, pid] of Object.entries(playlistIds)) {
    report.playlists[k] = {
      id: pid,
      title: PLAYLIST_DEFS[k].title,
      url: `https://www.youtube.com/playlist?list=${pid}`,
    };
  }

  // Phase C: Update SEO for all 24 kept videos
  console.log('\n=== Phase C: Full SEO Update (24 Videos) ===');
  for (const spec of VIDEO_SEO_SPECS) {
    const tagsCharCount = spec.tags.join(',').length;
    if (tagsCharCount > 450) {
      throw new Error(`Tags too long (${tagsCharCount} chars) for ${spec.id}`);
    }
    const description = buildDescription({
      lead: spec.lead,
      chapters: spec.chapters,
      engagementPrompt: spec.engagementPrompt,
      playlists: playlistIds,
      hashtags: spec.hashtags,
    });

    try {
      await ytRequest(token, 'PUT', 'videos?part=snippet', {
        id: spec.id,
        snippet: {
          title: spec.title,
          description,
          tags: spec.tags,
          categoryId: '10',
          defaultLanguage: 'en',
        },
      });
      console.log(`UPDATED SEO ${spec.id}: ${spec.title}`);
      report.updatedVideos.push({
        id: spec.id,
        title: spec.title,
        tagCount: spec.tags.length,
        descriptionLength: description.length,
        hashtagCount: spec.hashtags.length,
        categoryId: '10',
        status: 'updated',
      });
    } catch (err) {
      console.error(`FAILED SEO ${spec.id}: ${err.message}`);
      report.errors.push({ phase: 'C_update_video', id: spec.id, error: err.message });
    }
  }

  // Phase D: Clean and Populate Playlists
  console.log('\n=== Phase D: Populate Playlists ===');
  const removeFromNature = new Set([...DELETE_VIDEO_IDS.map((x) => x.id), PRIVATE_VIDEO.id]);
  for (const [key, desiredVideoIds] of Object.entries(PLAYLIST_ASSIGNMENTS)) {
    const pid = playlistIds[key];
    if (!pid) continue;

    let currentItems = [];
    try {
      currentItems = await getPlaylistItems(token, pid);
    } catch (err) {
      console.error(`Failed reading items of playlist ${pid}: ${err.message}`);
      report.errors.push({ phase: 'D_list_playlist_items', playlistId: pid, error: err.message });
      continue;
    }

    const existingVideoSet = new Set();
    for (const item of currentItems) {
      const vid = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      if (key === 'nature' && removeFromNature.has(vid)) {
        try {
          await ytRequest(token, 'DELETE', `playlistItems?id=${encodeURIComponent(item.id)}`);
          console.log(`REMOVED off-niche item ${vid} from nature playlist`);
          report.playlistMembershipUpdates.push({ playlist: key, action: 'removed', videoId: vid });
        } catch (err) {
          console.error(`Failed removing ${vid} from nature playlist: ${err.message}`);
          report.errors.push({ phase: 'D_remove_playlist_item', playlistId: pid, videoId: vid, error: err.message });
        }
      } else if (vid) {
        existingVideoSet.add(vid);
      }
    }

    for (const vid of desiredVideoIds) {
      if (existingVideoSet.has(vid)) continue;
      try {
        await ytRequest(token, 'POST', 'playlistItems?part=snippet', {
          snippet: {
            playlistId: pid,
            resourceId: {
              kind: 'youtube#video',
              videoId: vid,
            },
          },
        });
        console.log(`ADDED ${vid} -> playlist ${key} (${pid})`);
        report.playlistMembershipUpdates.push({ playlist: key, action: 'added', videoId: vid });
      } catch (err) {
        console.error(`Failed adding ${vid} to ${key}: ${err.message}`);
        report.errors.push({ phase: 'D_add_playlist_item', playlistId: pid, videoId: vid, error: err.message });
      }
    }
  }

  // Phase E: Channel-Level SEO Update
  console.log('\n=== Phase E: Channel-Level SEO Update ===');
  try {
    const channelRes = await ytRequest(token, 'PUT', 'channels?part=brandingSettings', {
      id: CHANNEL_ID,
      brandingSettings: {
        channel: {
          description: CHANNEL_DESCRIPTION,
          keywords: CHANNEL_KEYWORDS,
          unsubscribedTrailer: 'cfhMLDOs1uE',
          country: 'PK',
        },
      },
    });
    console.log('Channel brandingSettings update call succeeded.');
    report.channelUpdate = {
      status: 'updated',
      returnedDescriptionLength: channelRes?.brandingSettings?.channel?.description?.length ?? null,
      returnedKeywords: channelRes?.brandingSettings?.channel?.keywords ?? null,
      returnedTrailer: channelRes?.brandingSettings?.channel?.unsubscribedTrailer ?? null,
    };
  } catch (err) {
    console.error(`Channel brandingSettings update failed: ${err.message}`);
    report.channelUpdate = { status: 'failed', error: err.message };
    report.errors.push({ phase: 'E_channel_update', error: err.message });
  }

  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\nReport saved to ${REPORT_PATH}`);
  console.log(
    `Summary: deletedVideos=${report.deletedVideos.length}, privatized=${report.privatizedVideos.length}, updatedVideos=${report.updatedVideos.length}, errors=${report.errors.length}`
  );
}

main().catch((err) => {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
});
