import fs from 'node:fs/promises';
import path from 'node:path';
import { getAuthorizedAccessToken } from './youtube-client.mjs';

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID = 'UCPSD9bwe8V55OrLxt4K2LRw';
const REPORT_PATH = path.join(import.meta.dirname, 'humanize-seo-report.json');

const FORBIDDEN_PATTERNS = [
  { name: 'em-dash', re: /\u2014/ },
  { name: 'en-dash', re: /\u2013/ },
  { name: 'unicode-bullet', re: /\u2022/ },
  { name: 'smart-quote', re: /[\u2018\u2019\u201C\u201D]/ },
  {
    name: 'ai-cliche',
    re: /\b(sanctuary|crafted to|designed to|nervous system|racing thoughts|soundscape|soundscapes|immerse yourself|serene escape|unhurried|effortless|melt away|breathtaking|tranquil)\b/i,
  },
];

const PLAYLIST_SPECS = [
  {
    id: 'PLD4GIv7I4PNU',
    title: 'Deep Sleep & Rain Sounds (Calming Night Music)',
    description:
      'Fall asleep peacefully with soft piano, ocean waves, rain sounds, and calm night music from Random stars. Play at low volume beside your bed for better rest.',
  },
  {
    id: 'PLScsMzbrNNWE',
    title: 'Study Focus & Deep Work Ambient Music',
    description:
      'Stay focused while studying, reading, or working with gentle piano, soft instrumentals, and calm nature videos without distracting lyrics.',
  },
  {
    id: 'PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l',
    title: '4K Nature, Birds & Scenic Relaxation',
    description:
      'Enjoy 4K nature scenery, colorful birds, wildlife clips, and relaxing background music from Random stars. Great for quiet breaks or playing on your TV.',
  },
  {
    id: 'PLU3hui9DJaL4',
    title: 'Mindfulness Meditation & Yoga Music',
    description:
      'Take a quiet break to stretch, breathe deeply, or meditate with peaceful instrumental music and soothing nature scenes.',
  },
];

const CHANNEL_DESCRIPTION = [
  'Welcome to Random stars! Thank you for supporting our channel.',
  '',
  'Here you will find relaxing music, 4K nature videos, sleep music, study focus music, and calm meditation tracks to help you rest, focus, and feel better after a busy day.',
  '',
  'Playlists on this channel:',
  '- Deep Sleep & Rain Sounds (Calming night music)',
  '- Study Focus & Deep Work Ambient Music (No lyrics)',
  '- 4K Nature, Birds & Scenic Relaxation (Wildlife & landscapes)',
  '- Mindfulness Meditation & Yoga Music (Peaceful daily breaks)',
  '',
  'New videos and Shorts are uploaded every week. Subscribe, leave a comment with what music you want next, and stay safe and happy.',
].join('\n');

function buildDescription({ lead, chapters, engagementPrompt, hashtags }) {
  const chapterLines = chapters.map(([ts, label]) => `${ts} ${label}`).join('\n');
  return [
    lead,
    '',
    'Chapters:',
    chapterLines,
    '',
    'More Playlists on Random stars:',
    '- Deep Sleep & Rain Sounds: https://www.youtube.com/playlist?list=PLD4GIv7I4PNU',
    '- Study Focus & Deep Work: https://www.youtube.com/playlist?list=PLScsMzbrNNWE',
    '- 4K Nature & Scenic Relaxation: https://www.youtube.com/playlist?list=PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l',
    '- Mindfulness Meditation & Yoga: https://www.youtube.com/playlist?list=PLU3hui9DJaL4',
    '',
    engagementPrompt,
    '',
    hashtags.join(' '),
  ].join('\n');
}

const VIDEO_SPECS = [
  {
    id: 'cfhMLDOs1uE',
    title: 'Peaceful Piano Music and Scenic Autumn Nature for Relaxation & Focus',
    lead: 'Relax with soft piano music and autumn nature scenery for calm studying, reading, or resting after work.\nPut on headphones or play it softly in the background whenever you want some quiet time.',
    chapters: [
      ['0:00', 'Soft Piano and Autumn Trees'],
      ['1:50', 'Calm Forest Stream'],
      ['3:45', 'Peaceful Scenic Ending'],
    ],
    engagementPrompt:
      'Where are you watching from today? Leave a comment below and hit Like if this helped you relax.',
    hashtags: ['#RelaxingMusic', '#PianoMusic', '#AutumnNature', '#StudyMusic'],
  },
  {
    id: 'Y2JsmJBje-M',
    title: '8 Minutes of Healing Music & 4K Scenic Nature | Stress Relief Mix',
    lead: 'Take 8 quiet minutes to rest your mind with gentle healing music and 4K nature views.\nGreat for a quick midday break, slow breathing, or winding down in the evening.',
    chapters: [
      ['0:00', '4K Nature Opening'],
      ['2:45', 'Calm Healing Music'],
      ['5:30', 'Peaceful Closing'],
    ],
    engagementPrompt:
      'How relaxed do you feel from 1 to 10 right now? Tell me in the comments and subscribe for new mixes every week.',
    hashtags: ['#HealingMusic', '#4KNature', '#StressRelief', '#MeditationMusic'],
  },
  {
    id: 'PVKWwF-c-kc',
    title: '16 Minutes of Deep Sleep & Stress Relief Music | Peaceful Instrumental',
    lead: 'Wind down before bed with 16 minutes of soft instrumental music for deep sleep, quiet reading, and stress relief.\nSave this video to your sleep playlist so you can replay it anytime.',
    chapters: [
      ['0:00', 'Evening Rest Intro'],
      ['5:30', 'Deep Calm Instrumental'],
      ['11:15', 'Quiet Sleep Fade'],
    ],
    engagementPrompt:
      'Which sound helps you sleep fastest: rain, ocean waves, forest sounds, or soft piano? Comment below!',
    hashtags: ['#DeepSleepMusic', '#StressRelief', '#SleepingMusic', '#CalmMusic'],
  },
  {
    id: 'YBKDxS8e0iA',
    title: 'Morning Walk Music | Calm & Uplifting Instrumental Relaxation',
    lead: 'Start your morning calmly with gentle instrumental music and fresh outdoor nature clips.\nNice to play during a morning walk, breakfast, coffee, or quiet planning time.',
    chapters: [
      ['0:00', 'Fresh Morning Views'],
      ['1:45', 'Gentle Walk Music'],
      ['3:40', 'Calm Morning Finish'],
    ],
    engagementPrompt:
      'What time do you usually wake up? Drop a comment below and tap Like if you enjoy calm morning music.',
    hashtags: ['#MorningMusic', '#CalmMusic', '#RelaxingMusic', '#PeacefulMorning'],
  },
  {
    id: 'W_sQDa4P3nQ',
    title: 'Calm Piano Music & Winter Snow Views for Studying, Reading & Sleep',
    lead: 'Watch quiet winter snow scenes while listening to soft piano music for studying, reading, or sleeping.\nSimple, distraction-free background music to help you stay calm and focused.',
    chapters: [
      ['0:00', 'Quiet Winter Snow'],
      ['2:20', 'Soft Piano for Focus'],
      ['4:40', 'Peaceful Winter Night'],
    ],
    engagementPrompt:
      'Do snowy views make you feel more sleepy or focused? Share in the comments and leave a Like.',
    hashtags: ['#CalmPiano', '#WinterSnow', '#StudyMusic', '#SleepMusic'],
  },
  {
    id: 'zlZ3bbX_kP0',
    title: 'Gentle Piano Music & Rain Sounds for Deep Sleep | Calm Night Ambience',
    lead: 'Relax and fall asleep faster with soft piano music mixed with steady rain sounds.\nPlay it quietly next to your bed at night or while studying on a rainy afternoon.',
    chapters: [
      ['0:00', 'Soft Piano and Light Rain'],
      ['2:45', 'Steady Rain Ambience'],
      ['5:35', 'Quiet Sleep Ending'],
    ],
    engagementPrompt:
      'Are you listening for sleep, study, or stress relief today? Let me know in the comments and subscribe for longer rain mixes.',
    hashtags: ['#RainSounds', '#PianoAndRain', '#SleepMusic', '#CalmNight'],
  },
  {
    id: 'DiFatc4QRXs',
    title: 'Ultra 4K Nature Relaxation Video | Soothing Music with Nature Sounds',
    lead: 'Enjoy clear 4K nature scenery paired with soft relaxing music and natural background sounds.\nGreat for resting your eyes between study sessions or playing on a TV screen at home.',
    chapters: [
      ['0:00', 'Ultra 4K Nature Views'],
      ['1:45', 'Peaceful Natural Sounds'],
      ['3:35', 'Calm Horizon Closing'],
    ],
    engagementPrompt:
      'Which nature scene looked best to you? Drop a comment below and hit Like for more 4K videos.',
    hashtags: ['#4KNature', '#RelaxingVideo', '#NatureSounds', '#AmbientMusic'],
  },
  {
    id: 'fTS7_A8zsF4',
    title: 'Exotic Birds in 4K Ultra HD | Calming Nature & Relaxing Music',
    lead: 'Watch colorful birds in 4K Ultra HD with gentle background music for relaxation and stress relief.\nA peaceful nature video for bird lovers and quiet screen breaks.',
    chapters: [
      ['0:00', 'Colorful Birds in 4K'],
      ['1:30', 'Peaceful Bird Clips'],
      ['3:05', 'Calm Nature Outro'],
    ],
    engagementPrompt:
      'Which bird was your favorite in this video? Comment below and tap Like to support the channel.',
    hashtags: ['#4KBirds', '#NatureRelaxation', '#CalmingMusic', '#Wildlife4K'],
  },
  {
    id: 'HhYh3aOJQ9E',
    title: 'Deep Sleep Meditation Music | Calming Music for Peaceful Rest',
    lead: 'Clear your head before sleep with slow, calming meditation music made for peaceful nighttime rest.\nTake slow breaths and let the gentle music help you unwind.',
    chapters: [
      ['0:00', 'Quiet Evening Start'],
      ['2:30', 'Deep Sleep Calm'],
      ['5:00', 'Restful Night Fade'],
    ],
    engagementPrompt:
      'What helps you fall asleep best after a long day? Share your tip in the comments and leave a Like.',
    hashtags: ['#SleepMeditation', '#DeepSleep', '#MeditationMusic', '#CalmMind'],
  },
  {
    id: '4YbYWNQFCgo',
    title: '10 Minute Mindfulness Meditation Music | Calm Your Mind & Be Present',
    lead: 'Take 10 quiet minutes to pause, breathe slowly, and focus on the present moment with soft meditation music.\nHelpful for morning breathing, short mindfulness breaks, or relaxing after work.',
    chapters: [
      ['0:00', 'Slow Breathing Intro'],
      ['3:30', 'Present Moment Focus'],
      ['7:00', 'Gentle Return'],
    ],
    engagementPrompt:
      'Did you listen to this for morning meditation or an afternoon break? Tell me in the comments.',
    hashtags: ['#Mindfulness', '#10MinuteMeditation', '#CalmMind', '#MeditationMusic'],
  },
  {
    id: '7m1o-_DmWQE',
    title: 'Peaceful Yoga & Meditation Music | Calming Stress Relief Music',
    lead: 'Move through stretching, yoga, or slow breathing with nearly 9 minutes of peaceful, steady instrumental music.\nSmooth pacing keeps your session calm and focused from start to finish.',
    chapters: [
      ['0:00', 'Warm Up and Breathing'],
      ['3:00', 'Steady Yoga Flow'],
      ['6:00', 'Quiet Rest Pose'],
    ],
    engagementPrompt:
      'Do you prefer soft music or pure nature sounds during yoga? Comment below and hit Like.',
    hashtags: ['#YogaMusic', '#MeditationMusic', '#StressRelief', '#PeacefulMusic'],
  },
  {
    id: 'kJOBWX4TPnw',
    title: '10 Minutes of Soothing Instrumental Music for Relaxation & Reading',
    lead: 'Listen to 10 minutes of gentle instrumental music for reading, quiet studying, and relaxing at home.\nSoft melodies without lyrics so you can keep your focus.',
    chapters: [
      ['0:00', 'Gentle Instrumental Start'],
      ['3:30', 'Warm Peaceful Melody'],
      ['7:05', 'Soft Closing Notes'],
    ],
    engagementPrompt:
      'Save this track to your reading playlist and let me know in the comments what music style you want next.',
    hashtags: ['#InstrumentalMusic', '#SoothingMusic', '#RelaxingMusic', '#ReadingMusic'],
  },
  {
    id: 'Ra6A_qf0GWY',
    title: '4K Birds & Wildlife Relaxation | 5 Minutes of Nature & Calm Music',
    lead: 'Take a 5-minute break with clear 4K birds and wildlife clips paired with calm background music.\nEasy, peaceful visuals for whenever you need a short rest from work.',
    chapters: [
      ['0:00', '4K Wildlife Intro'],
      ['1:55', 'Birds and Calm Nature'],
      ['3:50', 'Peaceful Closing'],
    ],
    engagementPrompt:
      'Which wildlife clip did you like most? Leave a comment below and subscribe for more 4K nature videos.',
    hashtags: ['#4KWildlife', '#Birds4K', '#NatureRelaxation', '#CalmingMusic'],
  },
  {
    id: 'GhdRoDS-i1Q',
    title: '4K Wildlife & Scenic Nature | Calm Instrumental Background Music',
    lead: 'Watch wildlife and natural landscapes with calm instrumental background music for relaxing or studying.\nNice as a peaceful background video on your laptop or TV.',
    chapters: [
      ['0:00', 'Wild Nature Opening'],
      ['1:55', 'Animals in Calm Nature'],
      ['3:55', 'Scenic Outro'],
    ],
    engagementPrompt:
      'Where are you watching from today? Drop your country in the comments and tap Like if you enjoy wildlife videos.',
    hashtags: ['#WildlifeHD', '#ScenicNature', '#CalmMusic', '#RelaxingVideo'],
  },
  {
    id: 'DgHyeVfdcuA',
    title: '5 Minute Deep Meditation Music | Relax Mind, Body & Find Calm',
    lead: 'Take 5 minutes to slow down your breathing and relax your mind and body with soft meditation music.\nClose your eyes, breathe out slowly, and let go of daily stress.',
    chapters: [
      ['0:00', 'Deep Breath Start'],
      ['1:50', 'Quiet Inner Calm'],
      ['3:50', 'Gentle Finish'],
    ],
    engagementPrompt:
      'How do you feel after 5 minutes of quiet breathing? Share one word in the comments and hit Like.',
    hashtags: ['#5MinuteMeditation', '#InnerPeace', '#DeepMeditation', '#Relaxation'],
  },
  {
    id: 'r8ttewRx4Rc',
    title: 'Satisfying Scenic Nature & Calming Music for Stress Relief',
    lead: 'Enjoy satisfying nature clips and calming music when you want a peaceful break from a busy schedule.\nSimple relaxing visuals and gentle audio to help you unwind.',
    chapters: [
      ['0:00', 'Calming Nature Start'],
      ['1:45', 'Smooth Scenic Clips'],
      ['3:40', 'Quiet Ending'],
    ],
    engagementPrompt:
      'If this video helped you feel calmer today, tap Like and tell me in the comments what you are doing right now.',
    hashtags: ['#SatisfyingNature', '#CalmingMusic', '#StressRelief', '#RelaxingVideo'],
  },
  {
    id: 'VwDKCHABP4s',
    title: 'Deep Focus & Study Music | 5 Minutes of Ambient Concentration Music',
    lead: 'Stay focused with 5 minutes of clean ambient study music and wildlife clips.\nNo lyrics and no sudden loud noises, making it great for short study sprints or reading.',
    chapters: [
      ['0:00', 'Focus Warm Up'],
      ['1:55', 'Steady Concentration Music'],
      ['3:50', 'Calm Study Finish'],
    ],
    engagementPrompt:
      'What subject or task are you working on today? Comment your goal below!',
    hashtags: ['#DeepFocus', '#StudyMusic', '#ConcentrationMusic', '#AmbientMusic'],
  },
  {
    id: 'Wawkdxm6cwY',
    title: 'Autumn Calm: 13 Minutes of Soothing Instrumental Music for Focus & Sleep',
    lead: 'Relax with 13 minutes of soothing instrumental music and autumn nature scenes for studying, meditation, or resting.\nWarm, gentle tones to help clear mental tiredness.',
    chapters: [
      ['0:00', 'Autumn Nature Intro'],
      ['4:30', 'Steady Calm Music'],
      ['9:00', 'Quiet Peaceful Ending'],
    ],
    engagementPrompt:
      'Which season is your favorite for relaxing: Autumn, Winter, Spring, or Summer? Tell me in the comments.',
    hashtags: ['#AutumnCalm', '#MeditationMusic', '#InstrumentalMusic', '#FocusMusic'],
  },
  {
    id: '66IcEmHl0ak',
    title: 'Ocean Waves & Soft Piano Music for Sleep and Stress Relief',
    lead: 'Listen to steady ocean waves mixed with soft piano melodies to help you relax, read, or fall asleep.\nGreat for bedtime listening or calming down after a tiring day.',
    chapters: [
      ['0:00', 'Ocean Shore and Piano'],
      ['1:45', 'Steady Wave Rhythm'],
      ['3:35', 'Calm Night Ending'],
    ],
    engagementPrompt:
      'Do ocean waves or rain sounds help you relax more? Vote in the comments and tap Like!',
    hashtags: ['#OceanWaves', '#PianoMusic', '#SleepMusic', '#StressRelief'],
  },
  {
    id: 'ee3bJI8jdp8',
    title: 'Deep Sleep & Stress Relief Music | Calm Night Meditation Music',
    lead: 'Rest easier tonight with calm sleep and meditation music made to help you unwind and quiet your mind at bedtime.\nPlay at a comfortable low volume as you get ready to sleep.',
    chapters: [
      ['0:00', 'Quiet Evening Start'],
      ['1:35', 'Deep Calm Music'],
      ['3:15', 'Restful Sleep Outro'],
    ],
    engagementPrompt:
      'If this helped you relax tonight, hit Like and comment whether you want 1-hour, 3-hour, or 8-hour versions next.',
    hashtags: ['#DeepSleepMusic', '#StressRelief', '#MeditationMusic', '#SleepingMusic'],
  },
  {
    id: 'PKJOCemW96M',
    title: 'Peaceful Wildlife & Nature | 7 Minutes of Calming Meditation Music',
    lead: 'Enjoy 7 minutes of peaceful wildlife clips and calming meditation music for study breaks, mindfulness, or evening rest.\nClean nature visuals paired with gentle background music.',
    chapters: [
      ['0:00', 'Wildlife Opening'],
      ['2:30', 'Nature and Calm Music'],
      ['5:05', 'Peaceful Closing'],
    ],
    engagementPrompt:
      'What animal or landscape brings you the most peace? Share in the comments and leave a Like.',
    hashtags: ['#MeditationMusic', '#NatureRelaxation', '#WildlifeCalm', '#PeacefulMusic'],
  },
  {
    id: 'EQvWIy_S6ZQ',
    title: '4K Scenic Nature Relaxation Film | 12 Minutes of Landscapes & Calm Music',
    lead: 'Watch 12 minutes of 4K nature landscapes with calm ambient music for TV backgrounds, study breaks, or evening relaxation.',
    chapters: [
      ['0:00', '4K Landscape Opening'],
      ['4:00', 'Scenic Calm Journey'],
      ['8:15', 'Peaceful Horizon Finale'],
    ],
    engagementPrompt:
      'Where in the world are you watching this 4K video from? Drop your city or country in the comments.',
    hashtags: ['#4KNature', '#ScenicRelaxation', '#4KFilm', '#CalmingMusic'],
  },
  {
    id: '2ckZT-uQKr4',
    title: '4K Ultra HD Birds & Wildlife | Calm Music for Focus & Relaxation',
    lead: 'Watch a 4K Ultra HD collection of birds and wildlife paired with calm music for focus, reading, or quiet relaxation at home.',
    chapters: [
      ['0:00', '4K Birds Collection'],
      ['2:25', 'Wildlife and Calm Music'],
      ['4:50', 'Peaceful Nature Outro'],
    ],
    engagementPrompt:
      'Are you watching on Phone, Laptop, or TV today? Let me know in the comments and tap Like.',
    hashtags: ['#4KBirds', '#4KWildlife', '#DeepFocus', '#RelaxingMusic'],
  },
  {
    id: 'XmHyjEVBLDk',
    title: 'Calm Nature & Sleep Music | 5 Minutes of Peaceful Natural Ambience',
    lead: 'Spend 5 quiet minutes with calm nature views and gentle sleep music to lower stress and settle in for the night.',
    chapters: [
      ['0:00', 'Gentle Nature Ambience'],
      ['1:45', 'Deep Calm and Rest'],
      ['3:35', 'Soft Sleep Ending'],
    ],
    engagementPrompt:
      'Comment what time it is where you are listening right now, and subscribe for weekly sleep and nature videos.',
    hashtags: ['#SleepMusic', '#CalmNature', '#RelaxingMusic', '#NaturalAmbience'],
  },
];

function assertCleanCopy(label, text) {
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(text)) {
      const m = text.match(rule.re);
      throw new Error(`Sanitizer failed on ${label}: matched ${rule.name} ("${m?.[0]}")`);
    }
  }
}

async function ytRequest(token, method, apiPath, bodyObj = null) {
  const url = `${API_BASE}/${apiPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(bodyObj ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(bodyObj ? { body: JSON.stringify(bodyObj) } : {}),
  });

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
    throw err;
  }
  return data;
}

async function main() {
  // Pre-flight zero-tolerance sanitizer check before touching YouTube API
  assertCleanCopy('CHANNEL_DESCRIPTION', CHANNEL_DESCRIPTION);
  for (const pl of PLAYLIST_SPECS) {
    assertCleanCopy(`PLAYLIST:${pl.id}:title`, pl.title);
    assertCleanCopy(`PLAYLIST:${pl.id}:description`, pl.description);
  }
  const builtVideos = VIDEO_SPECS.map((spec) => {
    const description = buildDescription(spec);
    assertCleanCopy(`VIDEO:${spec.id}:title`, spec.title);
    assertCleanCopy(`VIDEO:${spec.id}:description`, description);
    return { ...spec, description };
  });
  console.log('Pre-flight sanitizer passed: 0 em-dashes, 0 en-dashes, 0 bullets, 0 smart quotes, 0 AI cliches.');

  const token = await getAuthorizedAccessToken();

  // Fetch current channel branding & current tags for all 24 videos so nothing is lost
  const chResp = await ytRequest(token, 'GET', 'channels?part=brandingSettings&mine=true');
  const existingBranding = chResp?.items?.[0]?.brandingSettings?.channel || {};

  const ids = builtVideos.map((v) => v.id).join(',');
  const curVidsResp = await ytRequest(token, 'GET', `videos?part=snippet&id=${encodeURIComponent(ids)}`);
  const existingTagMap = new Map();
  for (const v of curVidsResp?.items || []) {
    existingTagMap.set(v.id, Array.isArray(v.snippet?.tags) ? v.snippet.tags : []);
  }

  const report = {
    humanizedAtUtc: new Date().toISOString(),
    channelUpdated: false,
    playlistsUpdated: 0,
    videosUpdated: 0,
    errors: [],
  };

  // 1. Update channel description while preserving enriched keywords, trailer, country
  try {
    await ytRequest(token, 'PUT', 'channels?part=brandingSettings', {
      id: CHANNEL_ID,
      brandingSettings: {
        channel: {
          description: CHANNEL_DESCRIPTION,
          keywords: existingBranding.keywords,
          unsubscribedTrailer: existingBranding.unsubscribedTrailer || 'cfhMLDOs1uE',
          country: existingBranding.country || 'PK',
        },
      },
    });
    report.channelUpdated = true;
    console.log('UPDATED channel description (humanized, 0 em-dashes).');
  } catch (err) {
    console.error(`FAILED channel update: ${err.message}`);
    report.errors.push({ step: 'channel', error: err.message });
  }

  // 2. Update all 4 playlist descriptions
  for (const pl of PLAYLIST_SPECS) {
    try {
      await ytRequest(token, 'PUT', 'playlists?part=snippet,status', {
        id: pl.id,
        snippet: {
          title: pl.title,
          description: pl.description,
          defaultLanguage: 'en',
        },
        status: { privacyStatus: 'public' },
      });
      report.playlistsUpdated++;
      console.log(`UPDATED playlist ${pl.id}: ${pl.title}`);
    } catch (err) {
      console.error(`FAILED playlist ${pl.id}: ${err.message}`);
      report.errors.push({ step: 'playlist', id: pl.id, error: err.message });
    }
  }

  // 3. Update all 24 public videos preserving enriched tags
  for (const v of builtVideos) {
    const preservedTags = existingTagMap.get(v.id) || [];
    try {
      await ytRequest(token, 'PUT', 'videos?part=snippet', {
        id: v.id,
        snippet: {
          title: v.title,
          description: v.description,
          tags: preservedTags,
          categoryId: '10',
          defaultLanguage: 'en',
          defaultAudioLanguage: 'en-US',
        },
      });
      report.videosUpdated++;
      console.log(`UPDATED ${v.id} (tags=${preservedTags.length}): ${v.title}`);
    } catch (err) {
      console.error(`FAILED video ${v.id}: ${err.message}`);
      report.errors.push({ step: 'video', id: v.id, error: err.message });
    }
  }

  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\nReport saved to ${REPORT_PATH}`);
  console.log(
    `Summary: channelUpdated=${report.channelUpdated}, playlistsUpdated=${report.playlistsUpdated}, videosUpdated=${report.videosUpdated}, errors=${report.errors.length}`
  );
  if (report.errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
});
