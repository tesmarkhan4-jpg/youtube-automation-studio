import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getDataRoot } from './cloud-state.mjs';
import { assertCleanCopy, sanitizeText } from './sanitizer.mjs';
import { generateUniqueReply } from './comment-replier.mjs';
import { appendActivity } from './activity-logger.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const GRAPH_VERSION = 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const FB_CONFIG_REL = 'assets/fb-config.json';
const FB_STATE_REL = 'assets/fb-state.json';

export const DEFAULT_FB_CONFIG = {
  enabled: false,
  dailyPostsPerDay: 2,
  peakSlotsUtc: ['18:30', '01:30'],
  language: 'en-US',
  targetCountries: ['US', 'GB', 'CA', 'AU'],
  duration: 48,
  clips: 5,
  voiceName: 'auto',
  autoReplyComments: true,
  updatedAtUtc: null,
};

export const EMPTY_FB_STATE = () => ({
  version: 1,
  updatedAtUtc: null,
  pageSnapshot: null,
  postedReels: [],
  repliedCommentIds: [],
  commentReplyEntries: [],
  lastSeoOptimizedAtUtc: null,
});

export function hasFacebookCredentials() {
  return Boolean(
    String(process.env.FB_PAGE_ID || '').trim() &&
      String(process.env.FB_PAGE_ACCESS_TOKEN || '').trim()
  );
}

export function getFacebookPageSeoBlueprint() {
  const blueprint = {
    name: 'Quiet Heart Healing',
    category: 'Health/beauty',
    altCategories: ['Personal blog', 'Mental health service', 'Community'],
    about:
      'Daily comforting voice notes for women healing from betrayal, divorce, overthinking, and mental stress. Warm English comfort every evening.',
    description: [
      'Welcome to Quiet Heart Healing.',
      '',
      'Every day we share warm, honest spoken comfort Reels in English for women carrying silent hurt from cheating, broken trust, divorce, 2 AM overthinking, mental stress, or exhaustion.',
      '',
      'Two calming Reels every day timed for US, UK, Canada, and Australia evenings:',
      '- Direct 1-on-1 emotional comfort spoken gently like a close friend beside you',
      '- Rebuilding self-worth, peaceful letting go, and quiet nightly breathing',
      '',
      'Tap Follow if you want a calm voice waiting right here for you whenever nights feel heavy.',
      '',
      'Note: Content here is for emotional encouragement and relaxation and does not replace medical or professional therapy.',
    ].join('\n'),
    website: 'https://www.youtube.com/@quiet-heart-healing',
    logoPath: 'assets/branding/channel-logo.png',
    bannerPath: 'assets/branding/channel-banner.png',
    targetCountries: ['US', 'GB', 'CA', 'AU'],
    peakSlotsUtc: ['18:30 (6:30 PM UK / 1:30 PM US East)', '01:30 (8:30 PM US East / 5:30 PM US West)'],
    hashtags: [
      '#EmotionalHealing',
      '#HealingAfterBetrayal',
      '#WomensHealing',
      '#OverthinkingRelief',
      '#QuietHeartHealing',
      '#Reels',
    ],
  };

  assertCleanCopy('fb.about', blueprint.about);
  assertCleanCopy('fb.description', blueprint.description);
  return blueprint;
}

export async function loadFbConfig(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const full = path.join(dataRoot, FB_CONFIG_REL);
  if (!fsSync.existsSync(full)) return { ...DEFAULT_FB_CONFIG };
  try {
    const raw = JSON.parse(await fs.readFile(full, 'utf8'));
    return {
      ...DEFAULT_FB_CONFIG,
      ...(raw && typeof raw === 'object' ? raw : {}),
      peakSlotsUtc: Array.isArray(raw?.peakSlotsUtc) && raw.peakSlotsUtc.length
        ? raw.peakSlotsUtc
        : DEFAULT_FB_CONFIG.peakSlotsUtc,
      targetCountries: Array.isArray(raw?.targetCountries) && raw.targetCountries.length
        ? raw.targetCountries
        : DEFAULT_FB_CONFIG.targetCountries,
    };
  } catch {
    return { ...DEFAULT_FB_CONFIG };
  }
}

export async function saveFbConfig(rootDir, patch = {}) {
  const dataRoot = getDataRoot(rootDir);
  const current = await loadFbConfig(rootDir);
  const next = {
    ...current,
    ...patch,
    dailyPostsPerDay: 2,
    language: 'en-US',
    updatedAtUtc: new Date().toISOString(),
  };
  const full = path.join(dataRoot, FB_CONFIG_REL);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

export async function loadFbState(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const full = path.join(dataRoot, FB_STATE_REL);
  if (!fsSync.existsSync(full)) return EMPTY_FB_STATE();
  try {
    const raw = JSON.parse(await fs.readFile(full, 'utf8'));
    return {
      ...EMPTY_FB_STATE(),
      ...(raw && typeof raw === 'object' ? raw : {}),
      postedReels: Array.isArray(raw?.postedReels) ? raw.postedReels : [],
      repliedCommentIds: Array.isArray(raw?.repliedCommentIds) ? raw.repliedCommentIds : [],
      commentReplyEntries: Array.isArray(raw?.commentReplyEntries) ? raw.commentReplyEntries : [],
    };
  } catch {
    return EMPTY_FB_STATE();
  }
}

export async function saveFbState(rootDir, state) {
  const dataRoot = getDataRoot(rootDir);
  const full = path.join(dataRoot, FB_STATE_REL);
  await fs.mkdir(path.dirname(full), { recursive: true });
  const next = {
    ...EMPTY_FB_STATE(),
    ...state,
    updatedAtUtc: new Date().toISOString(),
  };
  await fs.writeFile(full, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

function getCreds() {
  const pageId = String(process.env.FB_PAGE_ID || '').trim();
  const token = String(process.env.FB_PAGE_ACCESS_TOKEN || '').trim();
  if (!pageId || !token) {
    throw new Error('Missing FB_PAGE_ID or FB_PAGE_ACCESS_TOKEN environment variable.');
  }
  return { pageId, token };
}

export async function fetchFacebookPageSnapshot() {
  if (!hasFacebookCredentials()) {
    return {
      connected: false,
      reason: 'FB_PAGE_ID or FB_PAGE_ACCESS_TOKEN not configured yet.',
    };
  }
  const { pageId, token } = getCreds();
  try {
    const fields = 'id,name,followers_count,fan_count,about,description,link,picture.type(large)';
    const pageRes = await fetch(
      `${GRAPH_BASE}/${encodeURIComponent(pageId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    const pageJson = await pageRes.json().catch(() => null);
    if (!pageRes.ok || pageJson?.error) {
      return {
        connected: false,
        reason: pageJson?.error?.message || `Facebook API HTTP ${pageRes.status}`,
      };
    }

    const reelsRes = await fetch(
      `${GRAPH_BASE}/${encodeURIComponent(pageId)}/video_reels?fields=id,description,created_time,permalink_url,length&limit=20&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    const reelsJson = await reelsRes.json().catch(() => null);
    const reels = Array.isArray(reelsJson?.data)
      ? reelsJson.data.map((r) => ({
          id: r.id,
          description: r.description || '',
          createdTime: r.created_time || null,
          permalinkUrl: r.permalink_url
            ? (String(r.permalink_url).startsWith('http')
                ? r.permalink_url
                : `https://www.facebook.com${r.permalink_url}`)
            : `https://www.facebook.com/reel/${r.id}`,
          lengthSec: Number(r.length || 0),
        }))
      : [];

    return {
      connected: true,
      fetchedAtUtc: new Date().toISOString(),
      id: pageJson.id,
      name: pageJson.name || 'Quiet Heart Healing',
      followersCount: Number(pageJson.followers_count || pageJson.fan_count || 0),
      fanCount: Number(pageJson.fan_count || 0),
      about: pageJson.about || '',
      description: pageJson.description || '',
      link: pageJson.link || `https://www.facebook.com/${pageJson.id}`,
      pictureUrl: pageJson.picture?.data?.url || '',
      reelsCount: reels.length,
      recentReels: reels,
    };
  } catch (err) {
    return {
      connected: false,
      reason: err.message,
    };
  }
}

export async function optimizeFacebookPageSeo({ rootDir } = {}) {
  const { pageId, token } = getCreds();
  const bp = getFacebookPageSeoBlueprint();

  const body = new URLSearchParams({
    about: bp.about,
    description: bp.description,
    website: bp.website,
    access_token: token,
  });

  const res = await fetch(`${GRAPH_BASE}/${encodeURIComponent(pageId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error || data?.success === false) {
    throw new Error(data?.error?.message || `Facebook Page SEO update failed (HTTP ${res.status})`);
  }

  const snapshot = await fetchFacebookPageSnapshot();
  if (rootDir) {
    const state = await loadFbState(rootDir);
    state.lastSeoOptimizedAtUtc = new Date().toISOString();
    state.pageSnapshot = snapshot.connected ? snapshot : state.pageSnapshot;
    await saveFbState(rootDir, state);
    await appendActivity(rootDir, {
      type: 'fb_seo_upgrade',
      status: 'ok',
      title: 'Optimized Facebook Page SEO Metadata',
      summary: `Updated about, description, and website for ${snapshot.name || bp.name} targeting US/UK/CA/AU English audience.`,
    }).catch(() => {});
  }
  return { ok: true, updated: ['about', 'description', 'website'], snapshot };
}

/**
 * Official 3-step Meta Reels Upload API (start -> binary upload -> finish/publish).
 */
export async function uploadFacebookReel({ videoPath, description, title = '' }) {
  const { pageId, token } = getCreds();
  const stat = await fs.stat(videoPath);
  const fileBytes = await fs.readFile(videoPath);
  const cleanDesc = sanitizeText(description || title || 'Quiet Heart Healing');
  assertCleanCopy('fb.reel.description', cleanDesc);

  // Step 1: Initialize upload session
  const startRes = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(pageId)}/video_reels`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        upload_phase: 'start',
        access_token: token,
      }).toString(),
      signal: AbortSignal.timeout(20000),
    }
  );
  const startJson = await startRes.json().catch(() => null);
  if (!startRes.ok || startJson?.error || !startJson?.video_id || !startJson?.upload_url) {
    throw new Error(
      `FB Reel start failed (HTTP ${startRes.status}): ${startJson?.error?.message || 'missing video_id/upload_url'}`
    );
  }
  const { video_id: videoId, upload_url: uploadUrl } = startJson;

  // Step 2: Upload MP4 bytes to Meta rupload URL
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${token}`,
      offset: '0',
      file_size: String(stat.size),
      'Content-Type': 'application/octet-stream',
    },
    body: fileBytes,
    signal: AbortSignal.timeout(180000),
  });
  const uploadJson = await uploadRes.json().catch(() => null);
  if (!uploadRes.ok || uploadJson?.success === false) {
    throw new Error(
      `FB Reel binary upload failed (HTTP ${uploadRes.status}): ${uploadJson?.debug_info?.message || JSON.stringify(uploadJson || {}).slice(0, 180)}`
    );
  }

  // Step 3: Publish Reel
  const finishParams = new URLSearchParams({
    upload_phase: 'finish',
    video_id: String(videoId),
    video_state: 'PUBLISHED',
    description: cleanDesc,
    access_token: token,
  });
  if (title) {
    finishParams.set('title', sanitizeText(title).slice(0, 120));
  }
  const finishRes = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(pageId)}/video_reels`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: finishParams.toString(),
      signal: AbortSignal.timeout(30000),
    }
  );
  const finishJson = await finishRes.json().catch(() => null);
  if (!finishRes.ok || finishJson?.error || finishJson?.success === false) {
    throw new Error(
      `FB Reel publish failed (HTTP ${finishRes.status}): ${finishJson?.error?.message || JSON.stringify(finishJson || {}).slice(0, 180)}`
    );
  }

  return {
    videoId: String(videoId),
    reelUrl: `https://www.facebook.com/reel/${videoId}`,
    publishedAtUtc: new Date().toISOString(),
  };
}

export async function runFacebookCommentReplies({ rootDir, maxReplies = 10 } = {}) {
  if (!hasFacebookCredentials()) {
    return {
      ok: false,
      needsCredentials: true,
      error: 'FB_PAGE_ID or FB_PAGE_ACCESS_TOKEN not configured yet.',
      checkedComments: 0,
      repliedCount: 0,
    };
  }
  const { pageId, token } = getCreds();
  const state = await loadFbState(rootDir);
  const repliedSet = new Set(state.repliedCommentIds || []);
  const recentReplyTexts = (state.commentReplyEntries || []).slice(0, 12).map((e) => e.replyText).filter(Boolean);

  const reelsRes = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(pageId)}/video_reels?fields=id,description&limit=10&access_token=${encodeURIComponent(token)}`,
    { signal: AbortSignal.timeout(15000) }
  );
  const reelsJson = await reelsRes.json().catch(() => null);
  const reels = Array.isArray(reelsJson?.data) ? reelsJson.data : [];

  let checkedComments = 0;
  let repliedCount = 0;
  const posted = [];

  for (const reel of reels) {
    if (repliedCount >= maxReplies) break;
    const cRes = await fetch(
      `${GRAPH_BASE}/${encodeURIComponent(reel.id)}/comments?fields=id,message,from,created_time,comments{id,from}&limit=25&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    const cJson = await cRes.json().catch(() => null);
    const comments = Array.isArray(cJson?.data) ? cJson.data : [];

    for (const c of comments) {
      if (repliedCount >= maxReplies) break;
      checkedComments += 1;
      if (!c?.id || !c?.message) continue;
      if (String(c?.from?.id || '') === pageId) continue;
      if (repliedSet.has(c.id)) continue;

      const existingReplies = Array.isArray(c?.comments?.data) ? c.comments.data : [];
      if (existingReplies.some((r) => String(r?.from?.id || '') === pageId)) {
        repliedSet.add(c.id);
        continue;
      }

      const rawReply = await generateUniqueReply({
        videoTitle: String(reel.description || 'Quiet Heart Healing').split('\n')[0].slice(0, 90),
        commentText: c.message,
        authorName: c?.from?.name || 'friend',
        recentReplies: recentReplyTexts,
      });
      const replyText = sanitizeText(rawReply);
      if (!replyText) continue;

      const postRes = await fetch(`${GRAPH_BASE}/${encodeURIComponent(c.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          message: replyText,
          access_token: token,
        }).toString(),
        signal: AbortSignal.timeout(15000),
      });
      const postJson = await postRes.json().catch(() => null);
      if (postRes.ok && postJson?.id) {
        repliedSet.add(c.id);
        recentReplyTexts.unshift(replyText);
        const entry = {
          commentId: c.id,
          reelId: reel.id,
          authorName: c?.from?.name || 'Viewer',
          commentText: String(c.message).slice(0, 200),
          replyText,
          repliedAtUtc: new Date().toISOString(),
        };
        state.commentReplyEntries = [entry, ...(state.commentReplyEntries || [])].slice(0, 120);
        posted.push(entry);
        repliedCount += 1;
        state.repliedCommentIds = [...repliedSet].slice(-500);
        await saveFbState(rootDir, state);
      }
    }
  }

  state.repliedCommentIds = [...repliedSet].slice(-500);
  await saveFbState(rootDir, state);

  if (repliedCount > 0) {
    await appendActivity(rootDir, {
      type: 'comment_reply',
      status: 'ok',
      title: `Auto-Replied to ${repliedCount} Facebook Reel Comment(s)`,
      summary: posted.map((p) => `${p.authorName}: "${p.replyText.slice(0, 60)}"`).join(' | '),
    }).catch(() => {});
  }

  return { ok: true, checkedComments, repliedCount, posted };
}
