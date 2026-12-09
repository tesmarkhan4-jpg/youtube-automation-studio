import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const CLIENT_SECRET_PATH = path.join(import.meta.dirname, 'client_secret.json');
const TOKEN_PATH = path.join(import.meta.dirname, 'token.json');
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

/**
 * Load OAuth client configuration from client_secret.json.
 */
export async function loadClientConfig() {
  const rawText = await fs.readFile(CLIENT_SECRET_PATH, 'utf8');
  const raw = JSON.parse(rawText);
  const cfg = raw.installed || raw.web;
  if (!cfg || !cfg.client_id || !cfg.client_secret || !cfg.auth_uri || !cfg.token_uri) {
    throw new Error('Invalid client_secret.json: missing required OAuth client fields.');
  }
  return {
    client_id: cfg.client_id,
    client_secret: cfg.client_secret,
    auth_uri: cfg.auth_uri,
    token_uri: cfg.token_uri,
  };
}

/**
 * Load stored OAuth tokens from token.json. Returns null if not found.
 */
export async function loadToken() {
  try {
    const raw = await fs.readFile(TOKEN_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Save OAuth tokens to token.json.
 */
export async function saveToken(token) {
  await fs.writeFile(TOKEN_PATH, JSON.stringify(token, null, 2) + '\n', 'utf8');
}

/**
 * Return a valid OAuth access token, refreshing it automatically if near expiry.
 */
export async function getAuthorizedAccessToken() {
  const token = await loadToken();
  if (!token || !token.access_token) {
    throw new Error('No token found in token.json. Run "node youtube-auth.mjs" first.');
  }

  const needsRefresh = !token.expiry_date || Date.now() >= token.expiry_date - 60_000;
  if (!needsRefresh) {
    return token.access_token;
  }

  if (!token.refresh_token) {
    throw new Error('Access token expired and no refresh_token is available. Re-run "node youtube-auth.mjs".');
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
  await saveToken(updatedToken);
  return updatedToken.access_token;
}

/**
 * Call a YouTube Data API v3 endpoint with the authorized Bearer token.
 */
export async function youtubeApi(apiPath, options = {}) {
  const accessToken = await getAuthorizedAccessToken();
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
export async function getMyChannel() {
  const data = await youtubeApi('channels?part=snippet,statistics,contentDetails&mine=true');
  return data?.items || [];
}

/**
 * List recent uploaded videos from the authenticated channel's uploads playlist.
 */
export async function listMyVideos(maxResults = 10) {
  const channels = await getMyChannel();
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
