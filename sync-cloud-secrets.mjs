/**
 * Secure Cloud Secrets & State Initializer.
 * Reads local .env, client_secret.json, token.json, and assets/cloud-deploy.json,
 * creates/reuses a Private GitHub State Gist + DASHBOARD_ACCESS_KEY,
 * pushes encrypted secrets to BOTH GitHub Actions Secrets and Vercel Environment Variables,
 * and seeds the Private Gist with initial analytics & config state.
 * Never echoes secret values to stdout.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { loadEnv } from './lib/env.mjs';
import { pushCloudFilesFromDir, SYNCED_STATE_FILES } from './lib/cloud-state.mjs';

const ROOT_DIR = import.meta.dirname;
const REPO = process.env.GITHUB_REPO || 'tesmarkhan4-jpg/youtube-automation-studio';
const GH_EXE = fsSync.existsSync('C:\\Program Files\\GitHub CLI\\gh.exe')
  ? 'C:\\Program Files\\GitHub CLI\\gh.exe'
  : 'gh';

loadEnv(ROOT_DIR);

async function loadCloudDeployMeta() {
  const metaPath = path.join(ROOT_DIR, 'assets', 'cloud-deploy.json');
  if (!fsSync.existsSync(metaPath)) return {};
  try {
    return JSON.parse(await fs.readFile(metaPath, 'utf8'));
  } catch {
    return {};
  }
}

async function saveCloudDeployMeta(meta) {
  const metaPath = path.join(ROOT_DIR, 'assets', 'cloud-deploy.json');
  await fs.mkdir(path.dirname(metaPath), { recursive: true });
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

function getGhToken() {
  if (process.env.GH_CLOUD_TOKEN) return process.env.GH_CLOUD_TOKEN.trim();
  return execFileSync(GH_EXE, ['auth', 'token'], { encoding: 'utf8' }).trim();
}

async function ensurePrivateStateGist(ghToken, existingId) {
  if (existingId) {
    const chk = await fetch(`https://api.github.com/gists/${encodeURIComponent(existingId)}`, {
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'youtube-automation-studio',
      },
    });
    if (chk.ok) return existingId;
  }

  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ghToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'youtube-automation-studio',
    },
    body: JSON.stringify({
      description: 'Random stars YouTube Automation Cloud State (Private)',
      public: false,
      files: {
        'cloud-meta.json': {
          content: JSON.stringify({ createdAtUtc: new Date().toISOString(), repo: REPO }, null, 2) + '\n',
        },
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed creating Private State Gist (HTTP ${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return data.id;
}

function setGitHubSecret(name, value) {
  const res = spawnSync(GH_EXE, ['secret', 'set', name, '--repo', REPO], {
    input: String(value),
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (res.status !== 0) {
    throw new Error(`gh secret set ${name} failed: ${(res.stderr || res.stdout || '').trim()}`);
  }
}

function setVercelEnv(name, value, target = 'production') {
  const cmd = process.platform === 'win32' ? 'vercel.cmd' : 'vercel';
  const res = spawnSync(cmd, ['env', 'add', name, target, '--force', '--yes'], {
    cwd: ROOT_DIR,
    input: String(value),
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (res.status !== 0) {
    throw new Error(`vercel env add ${name} (${target}) failed: ${(res.stderr || res.stdout || '').trim()}`);
  }
}

async function main() {
  const ghToken = getGhToken();
  const deployMeta = await loadCloudDeployMeta();

  const stateGistId = await ensurePrivateStateGist(ghToken, process.env.STATE_GIST_ID || deployMeta.stateGistId);
  const dashboardAccessKey =
    process.env.DASHBOARD_ACCESS_KEY ||
    deployMeta.dashboardAccessKey ||
    crypto.randomBytes(18).toString('base64url');

  // Persist Gist ID and access key immediately so retries reuse the same Gist & key
  await saveCloudDeployMeta({
    ...deployMeta,
    repo: REPO,
    stateGistId,
    dashboardAccessKey,
  });

  const clientSecretPath = path.join(ROOT_DIR, 'client_secret.json');
  const tokenPath = path.join(ROOT_DIR, 'token.json');
  const tokenCh2Path = path.join(ROOT_DIR, 'token-ch2.json');
  const clientSecretJson = fsSync.existsSync(clientSecretPath)
    ? await fs.readFile(clientSecretPath, 'utf8')
    : '';
  const tokenJson = fsSync.existsSync(tokenPath) ? await fs.readFile(tokenPath, 'utf8') : '';
  const tokenCh2Json = fsSync.existsSync(tokenCh2Path) ? await fs.readFile(tokenCh2Path, 'utf8') : '';

  const secretPairs = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
    PEXELS_API_KEY: process.env.PEXELS_API_KEY || '',
    PIXABAY_API_KEY: process.env.PIXABAY_API_KEY || '',
    FREESOUND_API_KEY: process.env.FREESOUND_API_KEY || '',
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY || '',
    ELEVENLABS_VOICE_ID: process.env.ELEVENLABS_VOICE_ID || '',
    FB_PAGE_ID: process.env.FB_PAGE_ID || '',
    FB_PAGE_ACCESS_TOKEN: process.env.FB_PAGE_ACCESS_TOKEN || '',
    YOUTUBE_CLIENT_SECRET_JSON: clientSecretJson.trim(),
    YOUTUBE_TOKEN_JSON: tokenJson.trim(),
    YOUTUBE_CH2_TOKEN_JSON: tokenCh2Json.trim(),
    STATE_GIST_ID: stateGistId,
    GH_CLOUD_TOKEN: ghToken,
    GITHUB_REPO: REPO,
    DASHBOARD_ACCESS_KEY: dashboardAccessKey,
  };

  process.env.STATE_GIST_ID = stateGistId;
  process.env.GH_CLOUD_TOKEN = ghToken;

  const syncedNames = [];
  for (const [key, val] of Object.entries(secretPairs)) {
    if (!val) continue;
    if (!key.startsWith('GITHUB_')) {
      setGitHubSecret(key, val);
    }
    setVercelEnv(key, val, 'production');
    syncedNames.push(key);
  }

  const seeded = await pushCloudFilesFromDir(ROOT_DIR, SYNCED_STATE_FILES);

  const nextMeta = {
    repo: REPO,
    stateGistId,
    dashboardAccessKey,
    syncedSecretKeys: syncedNames,
    updatedAtUtc: new Date().toISOString(),
  };
  await saveCloudDeployMeta(nextMeta);

  console.log('=== Cloud Secrets & State Sync Complete ===');
  console.log(`GitHub Repo:   ${REPO}`);
  console.log(`State Gist ID: ${stateGistId}`);
  console.log(`Secrets Synced (${syncedNames.length}): ${syncedNames.join(', ')}`);
  console.log(`State Files Seeded to Gist: ${seeded.pushed}`);
  console.log(`Local cloud metadata saved to: assets/cloud-deploy.json (gitignored)`);
}

main().catch((err) => {
  console.error(`sync-cloud-secrets failed: ${err.message}`);
  process.exit(1);
});
