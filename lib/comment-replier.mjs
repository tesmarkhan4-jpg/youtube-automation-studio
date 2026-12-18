import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getAuthorizedAccessToken, getMyChannel } from '../youtube-client.mjs';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { appendActivity } from './activity-logger.mjs';

const REPLIES_REL = 'assets/comment-replies.json';
const MAX_STORED_REPLIES = 250;

const FALLBACK_POOLS = {
  heart_emoji: [
    'Thank you for sharing a little warmth here today. Sending comfort and quiet peace right back to you.',
    'Grateful for this heart. Hope today brings you a softer moment and a calm breath.',
    'Sending gentle strength right back to you. So glad you stopped by tonight.',
    'Thank you for leaving that heart. You are always welcome here whenever things feel heavy.',
    'Holding space for you today. Hope this quiet reminder brought a small sense of comfort.',
    'Much love back to you. May your evening feel lighter and a bit calmer.',
    'Thank you so much for watching and dropping a heart. Take good care of your spirit today.',
    'Always glad to share a peaceful moment with you. Wishing you gentle rest tonight.',
  ],
  heartbreak_comfort: [
    'You carry a good heart, and quiet healing takes time. Be extra gentle with yourself tonight.',
    'Thank you for being here. Please remember your worth never depended on how someone treated you.',
    'Sending calm strength to you right now. Take things one quiet evening at a time.',
    'So grateful you listened today. Even on heavy nights, your peace still belongs to you.',
    'Please hear this whenever doubt creeps in: you deserved loyalty and honest care.',
    'Thank you for pausing here tonight. Let your mind rest a little easier knowing you are enough.',
    'Wishing you steady comfort as you heal. You do not have to rush through the hard days.',
    'Glad these words found you right on time. Keep protecting your quiet peace every day.',
  ],
  gratitude: [
    'So glad this brought you a moment of calm. Thank you sincerely for listening and leaving kind words.',
    'Appreciate you taking the time to write that. Wishing you peaceful focus and restful nights ahead.',
    'Thank you for being part of this quiet space. Always grateful when a track or message helps.',
    'Hearing that means a lot. Come back anytime you need calm sound or a gentle reset.',
    'Grateful to have you listening with us. Hope the rest of your day feels light and peaceful.',
    'Thank you kindly for sharing that. Wishing you deep rest and steady calm tonight.',
  ],
  sleep_calm: [
    'Hope these quiet sounds help your mind slow down tonight. Sleep deeply and wake refreshed.',
    'Thank you for listening in. Wishing you long hours of calm rest without distractions.',
    'So glad this helped set a peaceful mood. Let everything from today wait until morning.',
    'Wishing you smooth, uninterrupted rest while this plays softly in the background.',
    'Thanks for relaxing here with us tonight. May your room feel quiet, safe, and restful.',
    'Hope this gentle atmosphere eases your evening. Take care and rest well.',
  ],
  general: [
    'Thank you for taking a moment to watch and connect here. Wishing you real peace today.',
    'Appreciate you stopping by our channel. Hope this brought a calm minute to your day.',
    'Grateful for your presence here. Sending steady warmth and quiet strength your way.',
    'Thanks for leaving a note under this video. Always glad to welcome you back here.',
    'Wishing you a calmer, lighter hour ahead. Thank you for watching along with us.',
    'So glad you checked this out today. Take care of yourself and stay gentle with your mind.',
  ],
};

function isSpamComment(text) {
  const s = String(text || '');
  return /https?:\/\/|wa\.me|whatsapp|telegram|t\.me\/|crypto|forex|invest with|dm me on/i.test(s);
}

function classifyCommentMood(videoTitle, commentText) {
  const t = String(commentText || '').trim();
  const titleLower = String(videoTitle || '').toLowerCase();
  const strippedEmojiOnly = t.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s❤️♥️💙💜💛🤍🖤💚🙏✨🌸💕💔😭🥹]+/gu, '').trim();

  if (!strippedEmojiOnly && t.length > 0) {
    if (/(betrayal|cheating|husband|heartbreak|grief|worthy|deserve|heavy at night|healing words)/i.test(titleLower)) {
      return 'heartbreak_comfort';
    }
    return 'heart_emoji';
  }
  if (/(betrayal|cheated|hurt|heartbroken|crying|divorce|worthy|pain|heavy|husband|trust)/i.test(`${t} ${titleLower}`)) {
    return 'heartbreak_comfort';
  }
  if (/(thank|love this|helped|needed this|beautiful|bless|amen|peaceful|amazing|wonderful)/i.test(t)) {
    return 'gratitude';
  }
  if (/(sleep|rain|piano|relax|night|calm|study|focus|yoga|meditat)/i.test(`${t} ${titleLower}`)) {
    return 'sleep_calm';
  }
  return 'general';
}

export async function loadCommentRepliesState(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, REPLIES_REL);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, 'utf8'));
    if (raw && Array.isArray(raw.entries)) {
      return {
        updatedAt: raw.updatedAt || null,
        totalReplied: Number(raw.totalReplied || raw.entries.length),
        entries: raw.entries,
      };
    }
  } catch {
    // empty fallback below
  }
  return { updatedAt: null, totalReplied: 0, entries: [] };
}

async function saveCommentRepliesState(rootDir, state) {
  const dataRoot = getDataRoot(rootDir);
  const filePath = path.join(dataRoot, REPLIES_REL);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
  return state;
}

function pickUniqueFallbackReply({ videoTitle, commentText, recentReplies = [] }) {
  const recentSet = new Set(recentReplies.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean));
  const mood = classifyCommentMood(videoTitle, commentText);
  const primaryPool = FALLBACK_POOLS[mood] || FALLBACK_POOLS.general;
  const allPools = [...primaryPool, ...FALLBACK_POOLS.heart_emoji, ...FALLBACK_POOLS.general, ...FALLBACK_POOLS.gratitude];

  for (const cand of allPools) {
    if (!recentSet.has(cand.toLowerCase())) {
      const clean = sanitizeText(cand);
      assertCleanCopy('commentReply.fallback', clean);
      return clean;
    }
  }

  const base = sanitizeText(primaryPool[recentReplies.length % primaryPool.length]);
  const fallbackWithNote = sanitizeText(`${base} Wishing you peace on ${new Date().toISOString().slice(0, 10)}.`);
  assertCleanCopy('commentReply.fallbackUnique', fallbackWithNote);
  return fallbackWithNote;
}

/**
 * Generates a short, warm, human creator reply unique against recentReplies.
 */
export async function generateUniqueReply({
  videoTitle = '',
  commentText = '',
  authorName = 'viewer',
  recentReplies = [],
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  const recentList = recentReplies.slice(0, 12).map((r) => sanitizeText(r)).filter(Boolean);

  if (apiKey) {
    try {
      const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';
      const prompt = [
        'You are the creator of the YouTube channel "Random stars" (warm emotional comfort Shorts, soft rain/piano sleep, healing reflection).',
        'Write ONE short, heartfelt, genuine reply from the creator side to a viewer comment.',
        '',
        `Video Title: ${sanitizeText(videoTitle || 'Healing Video')}`,
        `Viewer Name: ${sanitizeText(authorName || 'friend')}`,
        `Viewer Comment: ${String(commentText || '').trim()}`,
        '',
        'Rules:',
        '- 1 to 2 short natural human sentences (strictly 12 to 32 words total).',
        '- If the comment is only an emoji like a heart, warmly thank them and reflect the comforting theme of the video.',
        '- Never use em-dashes, en-dashes, hashtags, links, or repetitive AI words (sanctuary, soundscape, nervous system, crafted to, designed to, melt away, tranquil, tapestry).',
        '- Do not repeat phrasing from any of these recent replies:',
        ...recentList.map((r, i) => `  ${i + 1}. ${r}`),
        '- Return ONLY plain reply text with no quotes.',
      ].join('\n');

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.85, maxOutputTokens: 120 },
        }),
        signal: AbortSignal.timeout(18000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = sanitizeText(raw.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' '));
        const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
        const alreadyUsed = recentList.some((r) => r.toLowerCase() === cleaned.toLowerCase());
        if (cleaned && wordCount >= 6 && wordCount <= 48 && !alreadyUsed) {
          assertCleanCopy('commentReply.ai', cleaned);
          return cleaned;
        }
      }
    } catch {
      // Fall through cleanly to unique curated human pool
    }
  }

  return pickUniqueFallbackReply({ videoTitle, commentText, recentReplies: recentList });
}

async function resolveVideoTitleMap(rootDir, videoIds, token) {
  const titleMap = new Map();
  const dataRoot = getDataRoot(rootDir);
  const snapPath = path.join(dataRoot, 'assets', 'dashboard-snapshot.json');
  try {
    if (fsSync.existsSync(snapPath)) {
      const snap = JSON.parse(await fs.readFile(snapPath, 'utf8'));
      for (const v of snap?.videos || []) {
        if (v?.id && v?.title) titleMap.set(v.id, v.title);
      }
    }
  } catch {
    // ignore
  }

  const missing = [...new Set(videoIds.filter((id) => id && !titleMap.has(id)))];
  if (missing.length > 0 && token) {
    try {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(missing.slice(0, 40).join(','))}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) }
      );
      if (res.ok) {
        const data = await res.json().catch(() => null);
        for (const it of data?.items || []) {
          if (it?.id && it?.snippet?.title) titleMap.set(it.id, it.snippet.title);
        }
      }
    } catch {
      // non-fatal
    }
  }
  return titleMap;
}

/**
 * Fetches unresponded viewer comments on the channel and posts unique short AI replies.
 */
export async function runAutoCommentReplies({ rootDir, maxReplies = 10, dryRun = false } = {}) {
  const channels = await getMyChannel();
  const channel = channels[0];
  if (!channel?.id) {
    return { ok: false, needsReauthScope: false, repliedCount: 0, error: 'No authenticated YouTube channel found.' };
  }
  const channelId = channel.id;
  const token = await getAuthorizedAccessToken();

  const threadsUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${encodeURIComponent(channelId)}&maxResults=50&order=time`;
  const threadsRes = await fetch(threadsUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  const threadsData = await threadsRes.json().catch(() => null);

  if (!threadsRes.ok) {
    const errReason = threadsData?.error?.errors?.[0]?.reason || '';
    const errMsg = threadsData?.error?.message || `HTTP ${threadsRes.status}`;
    const isScopeErr =
      threadsRes.status === 403 &&
      /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(`${errReason} ${errMsg}`);

    if (isScopeErr) {
      return {
        ok: false,
        needsReauthScope: true,
        repliedCount: 0,
        error: 'YouTube OAuth token missing youtube.force-ssl scope. Run: node youtube-auth.mjs; node sync-cloud-secrets.mjs',
      };
    }
    return { ok: false, needsReauthScope: false, repliedCount: 0, error: errMsg };
  }

  const state = await loadCommentRepliesState(rootDir);
  const alreadyRepliedIds = new Set(state.entries.map((e) => e.commentId).filter(Boolean));
  const recentReplies = state.entries.slice(0, 20).map((e) => e.replyText).filter(Boolean);

  const threads = Array.isArray(threadsData?.items) ? threadsData.items : [];
  const pending = [];

  for (const th of threads) {
    const top = th?.snippet?.topLevelComment;
    const topSnippet = top?.snippet;
    if (!top?.id || !topSnippet) continue;
    if (topSnippet.authorChannelId?.value === channelId) continue;
    if (alreadyRepliedIds.has(top.id)) continue;

    const existingReplies = th?.replies?.comments || [];
    const ownerAlreadyReplied = existingReplies.some((r) => r?.snippet?.authorChannelId?.value === channelId);
    if (ownerAlreadyReplied) continue;

    const commentText = String(topSnippet.textOriginal || topSnippet.textDisplay || '').trim();
    if (!commentText || isSpamComment(commentText)) continue;

    pending.push({
      threadId: th.id,
      commentId: top.id,
      videoId: th.snippet?.videoId || topSnippet.videoId || '',
      authorName: topSnippet.authorDisplayName || 'viewer',
      commentText,
      publishedAt: topSnippet.publishedAt || null,
    });
  }

  const titleMap = await resolveVideoTitleMap(
    rootDir,
    pending.map((p) => p.videoId),
    token
  );

  const targetList = pending.slice(0, Math.max(1, maxReplies));
  const repliesPosted = [];
  const errors = [];

  for (const item of targetList) {
    const videoTitle = titleMap.get(item.videoId) || '';
    const replyText = await generateUniqueReply({
      videoTitle,
      commentText: item.commentText,
      authorName: item.authorName,
      recentReplies: [...recentReplies, ...repliesPosted.map((r) => r.replyText)],
    });

    if (!dryRun) {
      const postRes = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            parentId: item.threadId,
            textOriginal: replyText,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const postData = await postRes.json().catch(() => null);
      if (!postRes.ok) {
        errors.push({
          commentId: item.commentId,
          videoId: item.videoId,
          error: postData?.error?.message || `HTTP ${postRes.status}`,
        });
        continue;
      }
    }

    const record = {
      commentId: item.commentId,
      threadId: item.threadId,
      videoId: item.videoId,
      videoTitle,
      authorName: item.authorName,
      commentText: item.commentText,
      replyText,
      repliedAtUtc: new Date().toISOString(),
      status: dryRun ? 'dry-run' : 'replied',
    };
    repliesPosted.push(record);
    recentReplies.unshift(replyText);

    if (!dryRun) {
      state.entries.unshift(record);
      state.totalReplied = Number(state.totalReplied || 0) + 1;
      await appendActivity(rootDir, {
        type: 'comment_reply',
        status: 'ok',
        title: `Replied to ${item.authorName}`,
        summary: `"${item.commentText.slice(0, 60)}" -> "${replyText}"`,
        videoId: item.videoId || null,
      }).catch(() => {});
    }
  }

  if (!dryRun && repliesPosted.length > 0) {
    state.updatedAt = new Date().toISOString();
    state.entries = state.entries.slice(0, MAX_STORED_REPLIES);
    await saveCommentRepliesState(rootDir, state);
  }

  return {
    ok: errors.length === 0 || repliesPosted.length > 0,
    needsReauthScope: false,
    dryRun,
    checkedThreads: threads.length,
    unrespondedFound: pending.length,
    repliedCount: repliesPosted.length,
    replies: repliesPosted,
    errors,
  };
}
