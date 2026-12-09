import { getAuthorizedAccessToken } from './youtube-client.mjs';

const API_BASE = 'https://www.googleapis.com/youtube/v3';

const TARGET_PLAYLISTS = [
  { id: 'PLD4GIv7I4PNU', label: 'Deep Sleep & Rain Sounds (Calming Night Music)' },
  { id: 'PLScsMzbrNNWE', label: 'Study Focus & Deep Work Ambient Music' },
  { id: 'PLwJkzv3xQZ42HH9PvWEXizdyD7yQRPo3l', label: '4K Nature, Birds & Scenic Relaxation' },
  { id: 'PLU3hui9DJaL4', label: 'Mindfulness Meditation & Yoga Music' },
];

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

  if (res.status === 204) return null;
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
  const token = await getAuthorizedAccessToken();

  const before = await ytRequest(token, 'GET', 'channelSections?part=snippet,contentDetails&mine=true');
  const existingSections = before?.items || [];
  console.log(`Found ${existingSections.length} existing Home Tab section(s).`);

  // 1. Remove any leaking 'subscriptions' section
  for (const sec of existingSections) {
    if (sec.snippet?.type === 'subscriptions') {
      await ytRequest(token, 'DELETE', `channelSections?id=${encodeURIComponent(sec.id)}`);
      console.log(`REMOVED leaking 'subscriptions' section: ${sec.id}`);
    }
  }

  // 2. Refresh sections list to check existing singleplaylist IDs
  const mid = await ytRequest(token, 'GET', 'channelSections?part=snippet,contentDetails&mine=true');
  const currentSections = mid?.items || [];
  const existingPlaylistIds = new Set();
  for (const sec of currentSections) {
    for (const pid of sec.contentDetails?.playlists || []) {
      existingPlaylistIds.add(pid);
    }
  }

  // 3. Add missing singleplaylist sections
  let errors = 0;
  for (const pl of TARGET_PLAYLISTS) {
    if (existingPlaylistIds.has(pl.id)) {
      console.log(`SKIP playlist section already on Home Tab: ${pl.label} (${pl.id})`);
      continue;
    }
    try {
      const created = await ytRequest(token, 'POST', 'channelSections?part=snippet,contentDetails', {
        snippet: { type: 'singleplaylist' },
        contentDetails: { playlists: [pl.id] },
      });
      console.log(`ADDED Home Tab playlist shelf: ${pl.label} (${pl.id}) -> section ${created.id}`);
    } catch (err) {
      errors++;
      console.error(`FAILED adding playlist shelf ${pl.id}: ${err.message}`);
    }
  }

  // 4. Verify final Home Tab sections
  const after = await ytRequest(token, 'GET', 'channelSections?part=snippet,contentDetails&mine=true');
  const finalSections = after?.items || [];
  console.log(`\n=== Verified Home Tab Sections (${finalSections.length}) ===`);
  for (const sec of finalSections.sort((a, b) => (a.snippet?.position ?? 0) - (b.snippet?.position ?? 0))) {
    const pls = sec.contentDetails?.playlists?.join(',') || '-';
    console.log(
      `pos=${sec.snippet?.position} | type=${sec.snippet?.type} | playlists=${pls} | id=${sec.id}`
    );
  }

  if (errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exit(1);
});
