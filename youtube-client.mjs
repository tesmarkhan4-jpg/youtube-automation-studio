import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { getDataRoot, isCloudEnv, isGistConfigured, readCloudJson, writeCloudJson } from './lib/cloud-state.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const ROOT_DIR = import.meta.dirname;
const CLIENT_SECRET_PATH = path.join(ROOT_DIR, 'client_secret.json');
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

function getTokenWriteRoot() {
  return getDataRoot(ROOT_DIR);
}

function tokenFileName(channelKey = 'ch1') {
  return channelKey === 'ch2' ? 'token-ch2.json' : 'token.json';
}

function tokenEnvName(channelKey = 'ch1') {
  return channelKey === 'ch2' ? 'YOUTUBE_CH2_TOKEN_JSON' : 'YOUTUBE_TOKEN_JSON';
}

export async function hasYouTubeCredentials(channelKey = 'ch1') {
  const envKey = tokenEnvName(channelKey);
  const fileName = tokenFileName(channelKey);
  if (process.env[envKey]) return true;
  if (fsSync.existsSync(path.join(getTokenWriteRoot(), fileName))) return true;
  if (fsSync.existsSync(path.join(ROOT_DIR, fileName))) return true;
  if (isGistConfigured()) {
    const gistToken = await readCloudJson(getTokenWriteRoot(), fileName, null);
    if (gistToken?.access_token) return true;
  }
  return false;
}

/**
 * Load OAuth client configuration from YOUTUBE_CLIENT_SECRET_JSON env or client_secret.json.
 */
export async function loadClientConfig() {
  const rawText = process.env.YOUTUBE_CLIENT_SECRET_JSON || (await fs.readFile(CLIENT_SECRET_PATH, 'utf8'));
  const raw = JSON.parse(rawText);
  const cfg = raw.installed || raw.web;
  if (!cfg || !cfg.client_id || !cfg.client_secret || !cfg.auth_uri || !cfg.token_uri) {
    throw new Error('Invalid client_secret config: missing required OAuth client fields.');
  }
  return {
    client_id: cfg.client_id,
    client_secret: cfg.client_secret,
    auth_uri: cfg.auth_uri,
    token_uri: cfg.token_uri,
  };
}

/**
 * Load stored OAuth tokens from writable cache, Private State Gist, YOUTUBE_TOKEN_JSON env, or token.json.
 */
export async function loadToken(channelKey = 'ch1') {
  const dataRoot = getTokenWriteRoot();
  const fileName = tokenFileName(channelKey);
  const envKey = tokenEnvName(channelKey);
  const localTokenPath = path.join(dataRoot, fileName);
  if (fsSync.existsSync(localTokenPath)) {
    try {
      const parsed = JSON.parse(await fs.readFile(localTokenPath, 'utf8'));
      if (parsed?.access_token) return parsed;
    } catch {
      // fall through
    }
  }

  if (isGistConfigured()) {
    const gistToken = await readCloudJson(dataRoot, fileName, null);
    if (gistToken?.access_token) return gistToken;
  }

  if (process.env[envKey]) {
    try {
      const envToken = JSON.parse(process.env[envKey]);
      if (envToken?.access_token) return envToken;
    } catch {
      // ignore invalid JSON env
    }
  }

  try {
    const raw = await fs.readFile(path.join(ROOT_DIR, fileName), 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Save OAuth tokens cleanly (locally to token.json/token-ch2.json, on Vercel to /tmp + Private State Gist).
 */
export async function saveToken(token, channelKey = 'ch1') {
  const dataRoot = getTokenWriteRoot();
  const fileName = tokenFileName(channelKey);
  if (isGistConfigured()) {
    await writeCloudJson(dataRoot, fileName, token, { syncToGist: true });
    return;
  }
  if (!isCloudEnv()) {
    await fs.writeFile(path.join(ROOT_DIR, fileName), JSON.stringify(token, null, 2) + '\n', 'utf8');
    return;
  }
  await fs.mkdir(dataRoot, { recursive: true });
  await fs.writeFile(path.join(dataRoot, fileName), JSON.stringify(token, null, 2) + '\n', 'utf8');
}

/**
 * Return a valid OAuth access token, refreshing it automatically if near expiry.
 */
export async function getAuthorizedAccessToken(channelKey = 'ch1') {
  const token = await loadToken(channelKey);
  if (!token || !token.access_token) {
    const hint = channelKey === 'ch2' ? 'node youtube-auth.mjs --channel ch2' : 'node youtube-auth.mjs';
    throw new Error(`No token found for ${channelKey}. Run "${hint}" first.`);
  }

  const needsRefresh = !token.expiry_date || Date.now() >= token.expiry_date - 60_000;
  if (!needsRefresh) {
    return token.access_token;
  }

  if (!token.refresh_token) {
    const hint = channelKey === 'ch2' ? 'node youtube-auth.mjs --channel ch2' : 'node youtube-auth.mjs';
    throw new Error(`Access token expired for ${channelKey} and no refresh_token is available. Re-run "${hint}".`);
  }

  const { client_id, client_secret, token_uri } = await loadClientConfig();
  const body = new URLSearchParams({
    client_id,
    client_secret,
    refresh_token: token.refresh_token,
    grant_type: 'refresh_token',
  });

  const res = await fetch(token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const msg = data.error_description || data.error || `HTTP ${res.status}`;
    throw new Error(`Failed to refresh access token: ${msg}`);
  }

  const updatedToken = {
    ...token,
    ...data,
    refresh_token: data.refresh_token || token.refresh_token,
    expiry_date: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  };
  await saveToken(updatedToken, channelKey);
  return updatedToken.access_token;
}

/**
 * Call a YouTube Data API v3 endpoint with the authorized Bearer token.
 */
export async function youtubeApi(apiPath, options = {}, channelKey = 'ch1') {
  const accessToken = await getAuthorizedAccessToken(channelKey);
  const normalizedPath = apiPath.replace(/^\/+/, '');
  const url = `${YOUTUBE_API_BASE}/${normalizedPath}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const apiMsg = data?.error?.message || `HTTP ${res.status} ${res.statusText}`;
    const err = new Error(apiMsg);
    err.status = res.status;
    err.details = data?.error;
    throw err;
  }

  return data;
}

/**
 * Fetch the authenticated user's YouTube channel(s).
 */
export async function getMyChannel(channelKey = 'ch1') {
  const data = await youtubeApi('channels?part=snippet,statistics,contentDetails&mine=true', {}, channelKey);
  return data?.items || [];
}

/**
 * List recent uploaded videos from the authenticated channel's uploads playlist.
 */
export async function listMyVideos(maxResults = 10, channelKey = 'ch1') {
  const channels = await getMyChannel(channelKey);
  const channel = channels[0];
  if (!channel) {
    throw new Error('No YouTube channel found for the authenticated Google account.');
  }
  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    return [];
  }
  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: String(maxResults),
  });
  const data = await youtubeApi(`playlistItems?${params.toString()}`);
  return data?.items || [];
}
