import crypto from 'node:crypto';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { getMyChannel, loadClientConfig, saveToken } from './youtube-client.mjs';

const SCOPES = [
  'https://www.googleapis.com/auth/youtube',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
];

const TIMEOUT_MS = 300_000;

function base64UrlEncode(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function openBrowser(url) {
  execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], (err) => {
    if (err) {
      console.log('Could not open browser automatically. Please open the URL above manually.');
    }
  });
}

function sendHtml(res, statusCode, title, bodyText) {
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
      `<body style="font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 16px;">` +
      `<h2>${title}</h2><p>${bodyText}</p></body></html>`
  );
}

async function main() {
  const chArgIdx = process.argv.indexOf('--channel');
  const channelKey = chArgIdx >= 0 && process.argv[chArgIdx + 1] === 'ch2' ? 'ch2' : 'ch1';
  const tokenLabel = channelKey === 'ch2' ? 'token-ch2.json' : 'token.json';
  const { client_id, client_secret, auth_uri, token_uri } = await loadClientConfig();

  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
  const expectedState = base64UrlEncode(crypto.randomBytes(16));

  let timeoutHandle;
  const authResult = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const errParam = reqUrl.searchParams.get('error');
        if (errParam) {
          const errDesc = reqUrl.searchParams.get('error_description') || errParam;
          sendHtml(res, 400, 'YouTube Authorization Failed', `Google returned: ${errParam}`);
          clearTimeout(timeoutHandle);
          server.close(() => reject(new Error(`OAuth error: ${errDesc}`)));
          return;
        }

        const returnedState = reqUrl.searchParams.get('state');
        if (returnedState !== expectedState) {
          sendHtml(res, 400, 'Invalid OAuth State', 'State mismatch. Please close this tab and retry.');
          clearTimeout(timeoutHandle);
          server.close(() => reject(new Error('OAuth state mismatch.')));
          return;
        }

        const code = reqUrl.searchParams.get('code');
        if (!code) {
          sendHtml(res, 400, 'Missing Authorization Code', 'No code parameter was returned.');
          clearTimeout(timeoutHandle);
          server.close(() => reject(new Error('Missing authorization code in callback.')));
          return;
        }

        sendHtml(
          res,
          200,
          'YouTube Connected!',
          'YouTube Connected! You can close this tab and return to Antigravity.'
        );
        clearTimeout(timeoutHandle);
        const addr = server.address();
        const redirectUri = `http://127.0.0.1:${addr.port}/callback`;
        server.close(() => resolve({ code, redirectUri }));
      } catch (err) {
        clearTimeout(timeoutHandle);
        server.close(() => reject(err));
      }
    });

    server.on('error', (err) => {
      clearTimeout(timeoutHandle);
      reject(err);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

      const authParams = new URLSearchParams({
        client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        state: expectedState,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });

      const authUrl = `${auth_uri}?${authParams.toString()}`;
      console.log('Opening Google sign-in page in your browser...');
      console.log(`AUTH_URL: ${authUrl}`);
      openBrowser(authUrl);

      timeoutHandle = setTimeout(() => {
        server.close(() => reject(new Error('Timed out waiting for Google OAuth callback (5 minutes).')));
      }, TIMEOUT_MS);
    });
  });

  const tokenBody = new URLSearchParams({
    code: authResult.code,
    client_id,
    client_secret,
    redirect_uri: authResult.redirectUri,
    code_verifier: codeVerifier,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch(token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString(),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    const msg = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
    throw new Error(`Token exchange failed: ${msg}`);
  }

  const storedToken = {
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    scope: tokenData.scope,
    token_type: tokenData.token_type,
    expires_in: tokenData.expires_in,
    expiry_date: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
  };

  await saveToken(storedToken, channelKey);
  console.log(`OAuth token saved to ${tokenLabel} (${channelKey}).`);

  try {
    const channels = await getMyChannel(channelKey);
    if (!channels.length) {
      console.error(`Token saved to ${tokenLabel}, but no YouTube channel was returned for this account.`);
      process.exit(2);
    }
    const ch = channels[0];
    console.log(`=== YouTube Channel Connected (${channelKey}) ===`);
    console.log(`Title: ${ch.snippet?.title || 'N/A'}`);
    console.log(`Handle: ${ch.snippet?.customUrl || 'N/A'}`);
    console.log(`Channel ID: ${ch.id}`);
    console.log(`Subscribers: ${ch.statistics?.subscriberCount ?? 'hidden'}`);
    console.log(`Total Views: ${ch.statistics?.viewCount ?? 'N/A'}`);
    console.log(`Video Count: ${ch.statistics?.videoCount ?? 'N/A'}`);
  } catch (err) {
    console.error(`Token saved to token.json, but YouTube Data API verification failed: ${err.message}`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
