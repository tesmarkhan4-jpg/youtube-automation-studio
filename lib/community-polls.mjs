import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { appendActivity } from './activity-logger.mjs';

const COMMUNITY_STATE_REL = 'assets/community-state.json';
const GEMINI_MODELS = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];

function resolveLatestVideos(snapshot = null, dailyPostedVideos = []) {
  const pubSnap = (snapshot?.videos || []).filter((v) => v.privacyStatus === 'public');
  const pool = [...(Array.isArray(dailyPostedVideos) ? dailyPostedVideos : []), ...pubSnap];

  const seen = new Set();
  const norm = [];
  for (const v of pool) {
    const id = v?.videoId || v?.id;
    if (!id || seen.has(id)) continue;
    if (v?.privacyStatus && v.privacyStatus !== 'public') continue;
    seen.add(id);
    const dur = Number(v?.durationSeconds || 0);
    norm.push({
      id,
      title: sanitizeText(v?.title || id),
      durationSeconds: dur,
      format: v?.format || (dur >= 600 ? 'long' : 'short'),
      url: `https://youtu.be/${id}`,
    });
  }

  const latestLong = norm.find((v) => v.format === 'long' || v.durationSeconds >= 600) || null;
  const latestShort = norm.find((v) => v.format === 'short' || (v.durationSeconds > 0 && v.durationSeconds <= 180)) || null;
  const handle = snapshot?.channel?.customUrl || '@quiet-heart-healing';
  return {
    handle,
    channelUrl: `https://www.youtube.com/${handle}`,
    channelPostsUrl: `https://www.youtube.com/${handle}/posts`,
    latestLong,
    latestShort,
  };
}

/**
 * Generates ready-to-post high-engagement YouTube Community Polls (legacy export kept for Weekly AI Report).
 */
export function getWeeklyCommunityPolls(snapshot = null) {
  const { channelUrl, latestLong, latestShort } = resolveLatestVideos(snapshot, []);
  const longLink = latestLong ? `${latestLong.url} (${latestLong.title})` : channelUrl;
  const shortLink = latestShort ? `${latestShort.url} (${latestShort.title})` : `${channelUrl}/shorts`;

  return [
    {
      id: 'poll-night-check',
      title: 'Evening Heart Check-In (Highest Comment & Vote Magnet)',
      question: 'Be honest tonight, what has your heart been carrying silently this week?',
      options: [
        'Broken trust or relationship hurt',
        'Overthinking that keeps me awake',
        'Exhausted trying to stay strong for everyone',
        'Feeling calmer slowly, healing step by step',
      ],
      firstCommentToPin: `Whichever one you tapped, you do not have to carry tonight alone. Listen to our latest calming session here while you rest: ${longLink}`,
    },
    {
      id: 'poll-sleep-sound',
      title: 'Tonight Mix Vote (Drives Traffic to 1-Hour Long-Form)',
      question: 'What helps quiet your mind fastest right before you fall asleep?',
      options: [
        'Spoken comforting words + soft rain',
        'Gentle rain on a window + solo piano',
        'Warm ocean waves under dark screen',
        'Slow 10-minute breath & meditation calm',
      ],
      firstCommentToPin: `Play tonight's calming rain and piano mix right here: ${longLink}`,
    },
    {
      id: 'poll-loyalty-reminder',
      title: 'Emotional Affirmation Poll (High Share & Save Rate)',
      question: 'Which reminder did you need to hear the most today?',
      options: [
        'It was never my fault',
        'I am still more than enough',
        'Better days and quiet peace are ahead',
        'My loyalty was a gift, not a flaw',
      ],
      firstCommentToPin: `Watch this soothing reminder whenever tonight feels heavy: ${shortLink}`,
    },
    {
      id: 'poll-timezone',
      title: 'Global Late-Night Check-In (Sparks Fast Two-Way Replies)',
      question: 'What time is it where you are scrolling right now?',
      options: [
        'Late night (trying to fall asleep)',
        'Morning (needing a calm start)',
        'Afternoon (deep work or quiet focus)',
        'Wide awake at 3 AM overthinking',
      ],
      firstCommentToPin: `If you voted late night or 3 AM, press play and let your shoulders drop here: ${longLink}`,
    },
  ];
}

export const EMPTY_COMMUNITY_STATE = () => ({
  version: 1,
  updatedAtUtc: null,
  scheduledIds: {},
  customPack: null,
  historyCount: 0,
  lastGeneratedAtUtc: null,
  plannerMode: 'curated',
});

export async function loadCommunityState(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const full = path.join(dataRoot, COMMUNITY_STATE_REL);
  if (!fsSync.existsSync(full)) return EMPTY_COMMUNITY_STATE();
  try {
    const raw = JSON.parse(await fs.readFile(full, 'utf8'));
    return {
      ...EMPTY_COMMUNITY_STATE(),
      ...(raw && typeof raw === 'object' ? raw : {}),
      scheduledIds: raw?.scheduledIds && typeof raw.scheduledIds === 'object' ? raw.scheduledIds : {},
      customPack: Array.isArray(raw?.customPack) && raw.customPack.length ? raw.customPack : null,
    };
  } catch {
    return EMPTY_COMMUNITY_STATE();
  }
}

export async function saveCommunityState(rootDir, state) {
  const dataRoot = getDataRoot(rootDir);
  const full = path.join(dataRoot, COMMUNITY_STATE_REL);
  await fs.mkdir(path.dirname(full), { recursive: true });
  const next = {
    ...EMPTY_COMMUNITY_STATE(),
    ...state,
    updatedAtUtc: new Date().toISOString(),
  };
  await fs.writeFile(full, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

function buildCurated7DayPack({ latestLong, latestShort, channelUrl, variantSeed = 0 }) {
  const longRef = latestLong ? `${latestLong.url}` : channelUrl;
  const longTitle = latestLong ? latestLong.title : 'our latest calming rain and piano mix';
  const shortRef = latestShort ? `${latestShort.url}` : `${channelUrl}/shorts`;
  const shortTitle = latestShort ? latestShort.title : 'our latest healing comfort short';

  const packA = [
    {
      id: 'cm-d1-poll',
      day: 1,
      dayLabel: 'Day 1',
      type: 'poll',
      optimalTimeUtc: '19:00 UTC',
      title: 'Evening Heart Check-In',
      caption: 'Be honest tonight, what has your heart been carrying silently this week?',
      options: [
        'Broken trust or relationship hurt',
        'Divorce grief or feeling lonely',
        '2 AM overthinking & mental stress',
        'Tired from staying strong for everyone',
      ],
      firstCommentToPin: `Whichever one you tapped, you do not have to carry tonight alone. If you want to listen to me again whenever nights feel heavy, tap subscribe and rest with this calming mix: ${longRef}`,
    },
    {
      id: 'cm-d2-quote',
      day: 2,
      dayLabel: 'Day 2',
      type: 'quote_card',
      optimalTimeUtc: '01:00 UTC',
      title: 'Midnight Self-Worth Quote Card',
      quoteTheme: 'midnight-gold',
      quoteHeadline: 'HIS BETRAYAL WAS NEVER YOUR FLAW',
      quoteBody: 'You showed up with real love and real loyalty. Someone failing to protect a good woman never lowers your worth.',
      caption: [
        'Read this twice if tonight feels heavy.',
        'Loving honestly was never your mistake. Let yourself put down blame that was never yours to carry.',
        '',
        `Listen to tonight's comforting message here: ${shortRef}`,
        'Want to listen to me again tomorrow night? Tap Subscribe and stay close.',
      ].join('\n'),
      firstCommentToPin: 'Leave a quiet heart below if your chest needed this reminder tonight.',
    },
    {
      id: 'cm-d3-companion',
      day: 3,
      dayLabel: 'Day 3',
      type: 'video_companion',
      optimalTimeUtc: '19:00 UTC',
      title: 'Tonight Video Companion Post',
      caption: [
        `For anyone lying awake tonight, I made this quiet session for you: ${longTitle}`,
        '',
        'Put down every heavy conversation until morning, drop your shoulders, and let the soft rain keep you company while you rest.',
        '',
        `Press play here: ${longRef}`,
        'If my voice helps you relax and you want to listen again tomorrow, tap Subscribe so this space stays right beside you.',
      ].join('\n'),
      firstCommentToPin: 'Where in the world are you resting from tonight? Reply softly whenever you feel like sharing.',
    },
    {
      id: 'cm-d4-poll',
      day: 4,
      dayLabel: 'Day 4',
      type: 'poll',
      optimalTimeUtc: '19:00 UTC',
      title: 'Vote Tomorrow Healing Topic',
      caption: 'Which pain point do you want me to talk directly through in tomorrow evening video?',
      options: [
        'Healing after cheating & broken trust',
        'Starting over after divorce',
        'Stopping 2 AM overthinking',
        'When you feel tired from life',
      ],
      firstCommentToPin: `Your vote shapes tomorrow's video. Tap subscribe if you want to hear my voice talking directly to your choice tomorrow: ${shortRef}`,
    },
    {
      id: 'cm-d5-quote',
      day: 5,
      dayLabel: 'Day 5',
      type: 'quote_card',
      optimalTimeUtc: '01:00 UTC',
      title: 'Rest For Tired Minds Quote Card',
      quoteTheme: 'velvet-indigo',
      quoteHeadline: 'STOP TRYING TO BE BRAVE TONIGHT',
      quoteBody: 'Even the strongest woman gets tired from holding everything together quietly. Let yourself exhale and rest here.',
      caption: [
        'Nobody checks on the woman who always keeps everyone else calm.',
        'Tonight, nobody is asking anything from you. Just breathe in slowly and let tomorrow wait.',
        '',
        `If my voice helps you exhale, keep this close and tap Subscribe for calm evenings: ${longRef}`,
      ].join('\n'),
      firstCommentToPin: 'You carried enough today. Wishing you deep, peaceful sleep tonight.',
    },
    {
      id: 'cm-d6-poll',
      day: 6,
      dayLabel: 'Day 6',
      type: 'poll',
      optimalTimeUtc: '19:00 UTC',
      title: 'Bedtime Audio Preference Poll',
      caption: 'What helps quiet your thoughts fastest right before you drift off to sleep?',
      options: [
        'Soft female voice + gentle rain',
        'Pure rain on window + soft piano',
        '2-hour dark-screen overnight rain',
        'Quiet breathing & calm reassurance',
      ],
      firstCommentToPin: `Press play on tonight's full mix right here and let your shoulders drop: ${longRef}`,
    },
    {
      id: 'cm-d7-quote',
      day: 7,
      dayLabel: 'Day 7',
      type: 'quote_card',
      optimalTimeUtc: '19:00 UTC',
      title: 'Support Circle Community Thread',
      quoteTheme: 'warm-dusk',
      quoteHeadline: 'YOU ARE NOT WALKING ALONE',
      quoteBody: 'Drop one kind word or a quiet heart below for another woman who is trying to heal silently tonight.',
      caption: [
        'Sometimes one small kind note from a stranger reminds a hurting woman she still matters.',
        'Share one word that helped you breathe easier this week, or simply leave a heart below.',
        '',
        `And if you want to listen to me again whenever nights get lonely, tap Subscribe and stay in this circle: ${shortRef}`,
      ].join('\n'),
      firstCommentToPin: `Grateful for every gentle soul in this circle. Listen to tonight's calm short here: ${shortRef}`,
    },
  ];

  if (variantSeed % 2 === 1) {
    packA[1] = {
      ...packA[1],
      quoteHeadline: 'STARTING OVER TAKES COURAGE',
      quoteBody: 'Whether divorce, betrayal, or silence changed your life, your warmth and future still belong completely to you.',
    };
    packA[4] = {
      ...packA[4],
      quoteHeadline: 'LET TOMORROW WAIT TILL MORNING',
      quoteBody: 'You do not have to solve your entire life at two in the morning. Put the weight down and breathe softly with me.',
    };
  }

  return packA;
}

/**
 * Builds the live 7-Day Community Posts Hub payload with scheduled status & fresh video links.
 */
export function buildCommunityHubPack({ snapshot = null, dailyPostedVideos = [], communityState = null } = {}) {
  const ctx = resolveLatestVideos(snapshot, dailyPostedVideos);
  const state = communityState || EMPTY_COMMUNITY_STATE();
  const basePosts =
    Array.isArray(state.customPack) && state.customPack.length >= 4
      ? state.customPack
      : buildCurated7DayPack({ ...ctx, variantSeed: state.historyCount || 0 });

  const posts = basePosts.map((p, idx) => {
    const id = p.id || `cm-d${idx + 1}`;
    const schedInfo = state.scheduledIds?.[id] || null;
    const isScheduled = Boolean(schedInfo?.scheduled);
    const caption = sanitizeText(p.caption || '');
    const firstCommentToPin = sanitizeText(p.firstCommentToPin || '');
    return {
      id,
      day: Number(p.day || idx + 1),
      dayLabel: sanitizeText(p.dayLabel || `Day ${idx + 1}`),
      type: ['poll', 'quote_card', 'video_companion'].includes(p.type) ? p.type : 'quote_card',
      optimalTimeUtc: sanitizeText(p.optimalTimeUtc || (idx % 2 === 0 ? '19:00 UTC' : '01:00 UTC')),
      title: sanitizeText(p.title || `Day ${idx + 1} Community Post`),
      caption,
      options: Array.isArray(p.options) ? p.options.map((o) => sanitizeText(o)).slice(0, 4) : [],
      quoteTheme: ['midnight-gold', 'velvet-indigo', 'warm-dusk'].includes(p.quoteTheme)
        ? p.quoteTheme
        : 'midnight-gold',
      quoteHeadline: sanitizeText(p.quoteHeadline || ''),
      quoteBody: sanitizeText(p.quoteBody || ''),
      firstCommentToPin,
      status: isScheduled ? 'scheduled' : 'ready',
      scheduledAtUtc: schedInfo?.atUtc || null,
    };
  });

  const scheduledCount = posts.filter((p) => p.status === 'scheduled').length;
  const quoteCount = posts.filter((p) => p.type === 'quote_card').length;
  const pollCount = posts.filter((p) => p.type === 'poll').length;

  return {
    channelHandle: ctx.handle,
    channelPostsUrl: ctx.channelPostsUrl,
    latestLong: ctx.latestLong,
    latestShort: ctx.latestShort,
    plannerMode: state.plannerMode || 'curated',
    lastGeneratedAtUtc: state.lastGeneratedAtUtc || null,
    summary: {
      total: posts.length,
      readyCount: posts.length - scheduledCount,
      scheduledCount,
      quoteCount,
      pollCount,
    },
    posts,
  };
}

/**
 * Generates a fresh 7-day YouTube Community Posts pack via Gemini AI (with curated rotation fallback).
 */
export async function generateFreshCommunityPackWithGemini({
  rootDir,
  snapshot = null,
  dailyPostedVideos = [],
} = {}) {
  const ctx = resolveLatestVideos(snapshot, dailyPostedVideos);
  const state = await loadCommunityState(rootDir);
  const nextCount = Number(state.historyCount || 0) + 1;
  const longUrl = ctx.latestLong?.url || ctx.channelUrl;
  const longTitle = ctx.latestLong?.title || 'our latest rain and piano sleep mix';
  const shortUrl = ctx.latestShort?.url || `${ctx.channelUrl}/shorts`;

  let generatedPosts = null;
  let plannerMode = 'curated-rotated';

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const prompt = [
      'You are the warm, empathetic community strategist for the YouTube channel "Quiet Heart Healing" (@quiet-heart-healing).',
      'Audience: Women hurting from husband cheating/betrayal, divorce loneliness, 2 AM overthinking, mental stress, feeling unseen, or tired from life.',
      `Latest Long Video: "${longTitle}" (${longUrl})`,
      `Latest Short Video: (${shortUrl})`,
      'Generate a fresh 7-day YouTube Community Posts calendar as STRICT JSON array under key "posts":',
      '- Day 1: type="poll" (4 short relatable options, heart-check or healing vote)',
      '- Day 2: type="quote_card" (quoteTheme="midnight-gold", punchy 4-7 word uppercase quoteHeadline, 1-2 sentence warm quoteBody)',
      '- Day 3: type="video_companion" (warm companion post mentioning the Latest Long Video URL directly)',
      '- Day 4: type="poll" (4 short options asking which healing video topic to make next)',
      '- Day 5: type="quote_card" (quoteTheme="velvet-indigo", short reassuring quoteHeadline + quoteBody)',
      '- Day 6: type="poll" (4 short bedtime sound/comfort preference options)',
      '- Day 7: type="quote_card" (quoteTheme="warm-dusk", support-circle thread encouraging kindness + heart replies)',
      'Each item keys: day (1-7), dayLabel ("Day 1"...), type, optimalTimeUtc ("19:00 UTC" or "01:00 UTC"), title, caption, options (array of 4 strings for poll, [] otherwise), quoteTheme, quoteHeadline, quoteBody, firstCommentToPin.',
      'Strict Rules: Weave warm personal subscribe lines like "If you want to listen to me again, tap subscribe so I am right here for you." NO hypey begging, NO em-dashes, NO en-dashes, NO medical cure claims, NO AI buzzwords (sanctuary, soundscape, nervous system, crafted to, melt away, tranquil, tapestry, journey).',
      'Return STRICT JSON ONLY: {"posts": [...]}',
    ].join('\n');

    for (const model of GEMINI_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.85, responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(25000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const raw = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.posts) && parsed.posts.length >= 6) {
          const clean = parsed.posts.slice(0, 7).map((p, idx) => {
            const cleanItem = {
              id: `cm-gen${nextCount}-d${idx + 1}`,
              day: idx + 1,
              dayLabel: `Day ${idx + 1}`,
              type: ['poll', 'quote_card', 'video_companion'].includes(p.type) ? p.type : 'quote_card',
              optimalTimeUtc: idx % 2 === 0 ? '19:00 UTC' : '01:00 UTC',
              title: sanitizeText(p.title || `Day ${idx + 1} Post`),
              caption: sanitizeText(p.caption || ''),
              options: Array.isArray(p.options) ? p.options.map((o) => sanitizeText(o)).filter(Boolean).slice(0, 4) : [],
              quoteTheme: ['midnight-gold', 'velvet-indigo', 'warm-dusk'].includes(p.quoteTheme)
                ? p.quoteTheme
                : ['midnight-gold', 'velvet-indigo', 'warm-dusk'][idx % 3],
              quoteHeadline: sanitizeText(p.quoteHeadline || '').toUpperCase(),
              quoteBody: sanitizeText(p.quoteBody || ''),
              firstCommentToPin: sanitizeText(p.firstCommentToPin || ''),
            };
            assertCleanCopy(`community.d${idx + 1}.caption`, cleanItem.caption);
            return cleanItem;
          });
          generatedPosts = clean;
          plannerMode = model;
          break;
        }
      } catch {
        // try next Gemini model cleanly
      }
    }
  }

  if (!generatedPosts) {
    generatedPosts = buildCurated7DayPack({ ...ctx, variantSeed: nextCount }).map((p, idx) => ({
      ...p,
      id: `cm-cur${nextCount}-d${idx + 1}`,
    }));
  }

  const nextState = {
    ...state,
    customPack: generatedPosts,
    scheduledIds: {},
    historyCount: nextCount,
    lastGeneratedAtUtc: new Date().toISOString(),
    plannerMode,
  };
  await saveCommunityState(rootDir, nextState);

  await appendActivity(rootDir, {
    type: 'community_pack',
    status: 'ok',
    title: `Generated Fresh 7-Day Community Posts Pack (${plannerMode})`,
    summary: `3 Polls, 3 Quote Cards (1080x1080 PNG), 1 Video Companion linked to latest uploads.`,
  }).catch(() => {});

  return buildCommunityHubPack({ snapshot, dailyPostedVideos, communityState: nextState });
}
