import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getAuthorizedAccessToken, getMyChannel } from '../youtube-client.mjs';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { appendActivity } from './activity-logger.mjs';

const REPLIES_REL = 'assets/comment-replies.json';
const REPLIES_CH2_REL = 'assets/comment-replies-ch2.json';
const MAX_STORED_REPLIES = 250;

const CH2_FALLBACK_REPLIES = [
  'Appreciate you dropping your take here on Quiet Signal. What is one subtle human habit that immediately catches your eye?',
  'Glad this breakdown clicked for you today. Have you noticed that exact pattern happen in real life recently?',
  'That is a sharp point and honestly more common than people think. Do you usually observe first or speak up right away?',
  'Thanks for watching and weighing in on this one. Which psychology topic should we decode in our next video?',
  'Appreciate you sharing that perspective with the channel. Silence really does tell you more than words most days.',
  'Good to see thoughtful viewers catching these details. Where in the world are you watching Quiet Signal from today?',
];

const FALLBACK_POOLS = {
  heart_emoji: [
    'Thank you sincerely for leaving that heart and connecting with us tonight. How are you feeling as you wind down right now?',
    'Grateful for the warmth you shared in the comments today. What part of this message stayed with your heart most?',
    'Sending calm strength and a gentle hug right back to you tonight. Do quiet reminders like this help you feel less alone?',
    'So thankful you paused to drop a heart here with us. Where in the world are you watching from tonight?',
    'Your support in this quiet space truly means so much to us. What kind of comforting topic would help your evening next?',
    'Holding gentle space for you after reading your heart comment tonight. Did tonight feel a little calmer while listening along?',
  ],
  heartbreak_comfort: [
    'Thank you for sharing a little love on such a tender topic tonight. Did one particular line bring your heart some comfort?',
    'Your kindness in the comments means more than you know on heavy nights. What has been helping you breathe easier lately?',
    'Sending steady strength back to you while you take things one evening at a time. Would you like more late night comfort reminders?',
    'So glad you found this quiet reminder when you needed a softer voice. How has your heart been holding up this week?',
    'Grateful to share a calm moment with you under this video tonight. What words help steady your spirit when nights get quiet?',
    'Thank you for being here and trusting us with a quiet minute tonight. Hope tomorrow feels lighter, and feel free to share anytime.',
  ],
  personal_story: [
    'Thank you for trusting this space with what your heart is carrying right now. How are you taking care of yourself tonight?',
    'Reading your words reminds us why honest comfort matters so much here. What helps calm your mind most when memories feel loud?',
    'Please remember you deserved loyalty, honesty, and gentle care from the start. Are you able to get any peaceful rest tonight?',
    'My heart truly goes out to you after reading what you shared today. Sending calm strength, and you are always welcome here.',
    'You showed real courage putting your feelings into words in this comment. Which gentle thought brings you the most peace tonight?',
    'Thank you for opening up instead of holding all that weight silently alone. How has your sleep been lately through all this?',
  ],
  question: [
    'Great question, thank you so much for asking and watching along with us today. What kind of mood or length works best for you?',
    'Happy to help with that, and I really appreciate you checking in here. Do you usually listen while resting or during quiet focus?',
    'Thank you for reaching out with that question under this video today. Let us know what sound or voice style you enjoy most.',
    'So glad you asked! Feel free to tell us what topic or calming sound you want on our channel next.',
  ],
  gratitude: [
    'Hearing that this brought you calm truly makes creating these videos worthwhile. Which moment in the video helped you relax the most?',
    'Thank you so much for sharing such kind words with us today. Do you listen more during quiet evenings or early mornings?',
    'So grateful this arrived right when you needed a gentler pace tonight. What other peaceful themes should we share for you soon?',
    'Your encouraging note really brightened our day in the studio. Feel free to come back anytime your mind needs calm rest.',
    'Thank you sincerely for listening and leaving such a thoughtful comment here. How many hours of soft background audio do you prefer?',
  ],
  sleep_calm: [
    'So glad these gentle sounds helped soften the quiet of your room tonight. Do you fall asleep faster to rain or piano?',
    'Thank you for resting here with us when the day finally slows down. How long do you usually keep calming tracks playing?',
    'Wishing you deep, uninterrupted sleep while this plays softly beside you tonight. Which sound helps quiet your mind fastest?',
    'Happy to share a peaceful backdrop for your evening wind-down today. Drop a note anytime if you have a favorite sleep mix.',
    'Thanks for listening along during your quiet rest hours tonight. Did the pacing feel smooth and gentle enough for sleep?',
  ],
  general: [
    'Thank you sincerely for watching and taking time to comment here today. What brought you to this video tonight?',
    'So grateful to have you spend a calm moment on Quiet Heart Healing with us. What kind of relaxing video helps you most lately?',
    'Appreciate you stopping by and connecting in the comments today. Let us know if you would enjoy more videos in this style.',
    'Thanks for leaving a note under this upload today. Where are you listening from, and how is your day going so far?',
    'Always glad to welcome thoughtful viewers like you into this quiet space. Which topics keep you feeling calmest each week?',
  ],
};

function isSpamComment(text) {
  const s = String(text || '');
  return /https?:\/\/|wa\.me|whatsapp|telegram|t\.me\/|crypto|forex|invest with|dm me on/i.test(s);
}

function isGibberishComment(text) {
  const s = String(text || '').trim();
  if (!s || /\s/.test(s) || !/^[A-Za-z]{6,}$/.test(s)) return false;
  const vowels = (s.match(/[aeiouy]/gi) || []).length;
  return vowels < 2 || vowels / s.length < 0.16;
}

async function acquireCommentLock(dataRoot, channelKey = 'ch1') {
  const lockName = channelKey === 'ch2' ? '.comment-replier-ch2.lock' : '.comment-replier.lock';
  const lockPath = path.join(dataRoot, 'assets', lockName);
  await fs.mkdir(path.dirname(lockPath), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.open(lockPath, 'wx');
      await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
      await handle.close();
      return lockPath;
    } catch (err) {
      if (err?.code !== 'EEXIST') return null;
      const st = await fs.stat(lockPath).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 10 * 60 * 1000) {
        await fs.rm(lockPath, { force: true }).catch(() => {});
        continue;
      }
      return null;
    }
  }
  return null;
}

async function releaseCommentLock(lockPath) {
  if (!lockPath) return;
  await fs.rm(lockPath, { force: true }).catch(() => {});
}

async function hasLiveChannelReplyOnThread(threadId, channelId, token) {
  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/comments?part=snippet&parentId=${encodeURIComponent(threadId)}&maxResults=20`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return (data?.items || []).some((c) => c?.snippet?.authorChannelId?.value === channelId);
  } catch {
    return false;
  }
}

function classifyCommentMood(videoTitle, commentText) {
  const t = String(commentText || '').trim();
  const titleLower = String(videoTitle || '').toLowerCase();
  const strippedEmojiOnly = t.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s❤️♥️💙💜💛🤍🖤💚🙏✨🌸💕💔😭🥹]+/gu, '').trim();

  if (/\?/.test(t) || /\b(what music|which song|track name|what voice|who is speaking|how long|can you make|could you)\b/i.test(t)) {
    return 'question';
  }
  if (
    /\b(my husband|he cheated|he left|going through|i feel|i am hurting|years of marriage|broke my heart|crying|cant sleep|i needed this so bad)\b/i.test(
      t
    )
  ) {
    return 'personal_story';
  }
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

export async function loadCommentRepliesState(rootDir, channelKey = 'ch1') {
  const dataRoot = getDataRoot(rootDir);
  const rel = channelKey === 'ch2' ? REPLIES_CH2_REL : REPLIES_REL;
  const filePath = path.join(dataRoot, rel);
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

async function saveCommentRepliesState(rootDir, state, channelKey = 'ch1') {
  const dataRoot = getDataRoot(rootDir);
  const rel = channelKey === 'ch2' ? REPLIES_CH2_REL : REPLIES_REL;
  const filePath = path.join(dataRoot, rel);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
  return state;
}

function pickUniqueFallbackReply({ videoTitle, commentText, recentReplies = [], channelKey = 'ch1' }) {
  const recentSet = new Set(recentReplies.map((r) => String(r || '').trim().toLowerCase()).filter(Boolean));
  if (channelKey === 'ch2') {
    for (const cand of CH2_FALLBACK_REPLIES) {
      if (!recentSet.has(cand.toLowerCase())) {
        const clean = sanitizeText(cand);
        assertCleanCopy('commentReply.ch2Fallback', clean);
        return clean;
      }
    }
    const base = sanitizeText(CH2_FALLBACK_REPLIES[recentReplies.length % CH2_FALLBACK_REPLIES.length]);
    return sanitizeText(`${base} Always great hearing from sharp thinkers.`);
  }
  const mood = classifyCommentMood(videoTitle, commentText);
  const primaryPool = FALLBACK_POOLS[mood] || FALLBACK_POOLS.general;
  const allPools = [
    ...primaryPool,
    ...FALLBACK_POOLS.heartbreak_comfort,
    ...FALLBACK_POOLS.heart_emoji,
    ...FALLBACK_POOLS.general,
    ...FALLBACK_POOLS.gratitude,
  ];

  for (const cand of allPools) {
    if (!recentSet.has(cand.toLowerCase())) {
      const clean = sanitizeText(cand);
      assertCleanCopy('commentReply.fallback', clean);
      return clean;
    }
  }

  const base = sanitizeText(primaryPool[recentReplies.length % primaryPool.length]);
  const fallbackWithNote = sanitizeText(`${base} Always happy to hear from you here.`);
  assertCleanCopy('commentReply.fallbackUnique', fallbackWithNote);
  return fallbackWithNote;
}

/**
 * Generates a short, warm, engaging 2-sentence creator reply unique against recentReplies.
 */
export async function generateUniqueReply({
  videoTitle = '',
  commentText = '',
  authorName = 'viewer',
  recentReplies = [],
  channelKey = 'ch1',
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  const recentList = recentReplies.slice(0, 12).map((r) => sanitizeText(r)).filter(Boolean);
  const models = ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'];

  if (apiKey) {
    const isCh2 = channelKey === 'ch2';
    const prompt = [
      isCh2
        ? 'You are the creator of the YouTube channel "Quiet Signal" (sharp, observant human psychology, body language, social intelligence, quiet confidence).'
        : 'You are the creator of the YouTube channel "Quiet Heart Healing" (warm emotional comfort Shorts, soft rain/piano sleep, healing reflection).',
      isCh2
        ? 'Write ONE genuine, sharp, conversational reply tailored specifically to this viewer comment.'
        : 'Write ONE genuine, humanized, deeply personal reply tailored specifically to this viewer comment.',
      '',
      `Video Title: ${sanitizeText(videoTitle || (isCh2 ? 'Psychology Video' : 'Healing Video'))}`,
      `Viewer Name: ${sanitizeText(authorName || 'friend')}`,
      `Viewer Comment: ${String(commentText || '').trim()}`,
      '',
      'Strict Rules:',
      '- Exactly 2 natural, complete sentences ending cleanly with punctuation (. ! or ?), totaling 16 to 38 words (not too short, not a long paragraph).',
      isCh2
        ? '- Sentence 1 MUST directly engage with what they commented using an observant, real-human creator tone (no cheesy motivational clichés).'
        : '- Sentence 1 MUST directly acknowledge what they specifically wrote (e.g., affirm "I am enough", thank them for calling a video beautiful, warmly acknowledge an emoji, or respond to their personal story).',
      isCh2
        ? '- Sentence 2 MUST ask a concise, thought-provoking follow-up question that invites them to reply back.'
        : '- Sentence 2 MUST ask a natural, warm, conversation-sparking follow-up question or gentle invitation so they feel heard and reply back.',
      '- Never use em-dashes, en-dashes, hashtags, links, or robotic AI cliches (sanctuary, soundscape, nervous system, crafted to, designed to, melt away, tranquil, tapestry).',
      '- Do not repeat phrasing from any of these recent replies:',
      ...recentList.map((r, i) => `  ${i + 1}. ${r}`),
      '- Return ONLY plain reply text with no quotes.',
    ].join('\n');

    for (const model of models) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.85, maxOutputTokens: 256 },
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const raw = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join(' ');
        const cleaned = sanitizeText(raw.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' '));
        const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
        const alreadyUsed = recentList.some((r) => r.toLowerCase() === cleaned.toLowerCase());
        const endsCleanly = /[.!?]$/.test(cleaned);
        if (cleaned && endsCleanly && wordCount >= 14 && wordCount <= 44 && !alreadyUsed) {
          assertCleanCopy('commentReply.ai', cleaned);
          return cleaned;
        }
      } catch {
        // Try next Gemini model cleanly
      }
    }
  }

  return pickUniqueFallbackReply({ videoTitle, commentText, recentReplies: recentList, channelKey });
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
export async function runAutoCommentReplies({ rootDir, maxReplies = 10, dryRun = false, channelKey = 'ch1' } = {}) {
  const effChannel = channelKey === 'ch2' ? 'ch2' : 'ch1';
  const channels = await getMyChannel(effChannel);
  const channel = channels[0];
  if (!channel?.id) {
    return { ok: false, needsReauthScope: false, repliedCount: 0, error: `No authenticated YouTube channel found for ${effChannel}.` };
  }
  const channelId = channel.id;
  const token = await getAuthorizedAccessToken(effChannel);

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

  const dataRoot = getDataRoot(rootDir);
  const lockPath = dryRun ? null : await acquireCommentLock(dataRoot, effChannel);
  if (!dryRun && !lockPath) {
    return {
      ok: true,
      needsReauthScope: false,
      skippedConcurrentLock: true,
      checkedThreads: 0,
      unrespondedFound: 0,
      repliedCount: 0,
      replies: [],
      errors: [],
    };
  }

  try {
    // Flush queued engagement comments for scheduled videos that have now gone public
    if (!dryRun) {
      const qPath = path.join(dataRoot, 'assets', 'pending-comments.json');
      try {
        const queued = JSON.parse(await fs.readFile(qPath, 'utf8'));
        if (Array.isArray(queued) && queued.length > 0) {
          const remaining = [];
          const nowMs = Date.now();
          let postedQueued = 0;
          for (const item of queued) {
            if ((item?.channelKey || 'ch1') !== effChannel) {
              remaining.push(item);
              continue;
            }
            const pubMs = Date.parse(item?.publishAt || '');
            const ready = !Number.isFinite(pubMs) || nowMs >= pubMs + 2 * 60_000;
            if (!ready || !item?.videoId || !item?.commentText) {
              remaining.push(item);
              continue;
            }
            const cRes = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                snippet: {
                  videoId: item.videoId,
                  topLevelComment: { snippet: { textOriginal: item.commentText } },
                },
              }),
              signal: AbortSignal.timeout(15000),
            }).catch(() => null);
            if (cRes && cRes.ok) {
              postedQueued += 1;
              await appendActivity(rootDir, {
                type: 'comment_reply',
                status: 'ok',
                title: 'Posted scheduled engagement comment',
                summary: `Video ${item.videoId}: "${String(item.commentText).slice(0, 75)}"`,
                videoId: item.videoId,
              }).catch(() => {});
            } else {
              const ageHours = (nowMs - Date.parse(item?.queuedAtUtc || 0)) / 3_600_000;
              if (!Number.isFinite(ageHours) || ageHours < 72) remaining.push(item);
            }
          }
          if (remaining.length !== queued.length || postedQueued > 0) {
            await fs.writeFile(qPath, JSON.stringify(remaining, null, 2) + '\n', 'utf8');
          }
        }
      } catch {
        // no queued comments file yet
      }
    }

    const state = await loadCommentRepliesState(rootDir, effChannel);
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
      if (!commentText || isSpamComment(commentText) || isGibberishComment(commentText)) continue;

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
      if (!dryRun) {
        const alreadyOnLive = await hasLiveChannelReplyOnThread(item.threadId, channelId, token);
        if (alreadyOnLive) {
          alreadyRepliedIds.add(item.commentId);
          continue;
        }
      }

      const videoTitle = titleMap.get(item.videoId) || '';
      const replyText = await generateUniqueReply({
        videoTitle,
        commentText: item.commentText,
        authorName: item.authorName,
        recentReplies: [...recentReplies, ...repliesPosted.map((r) => r.replyText)],
        channelKey: effChannel,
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
        alreadyRepliedIds.add(item.commentId);
        state.entries.unshift(record);
        state.totalReplied = Number(state.totalReplied || 0) + 1;
        state.updatedAt = new Date().toISOString();
        state.entries = state.entries.slice(0, MAX_STORED_REPLIES);
        await saveCommentRepliesState(rootDir, state, effChannel);
        await appendActivity(rootDir, {
          type: 'comment_reply',
          status: 'ok',
          title: effChannel === 'ch2' ? `[Quiet Signal] Replied to ${item.authorName}` : `Replied to ${item.authorName}`,
          summary: `"${item.commentText.slice(0, 60)}" -> "${replyText}"`,
          videoId: item.videoId || null,
        }).catch(() => {});
      }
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
  } finally {
    await releaseCommentLock(lockPath);
  }
}
