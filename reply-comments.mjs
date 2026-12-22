import dns from 'node:dns';
import net from 'node:net';
import { loadEnv } from './lib/env.mjs';
import { runAutoCommentReplies } from './lib/comment-replier.mjs';
import { hasYouTubeCredentials } from './youtube-client.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

function parseArgs(argv) {
  const args = { dryRun: false, max: 10, softScopeWarn: false, channel: 'both' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--max') args.max = Math.max(1, Math.min(30, Number(argv[++i] || 10)));
    else if (argv[i] === '--soft-scope-warn') args.softScopeWarn = true;
    else if (argv[i] === '--channel') args.channel = String(argv[++i] || 'both').toLowerCase();
  }
  if (!['ch1', 'ch2', 'both'].includes(args.channel)) args.channel = 'both';
  return args;
}

async function runForChannel(rootDir, channelKey, args) {
  console.log(`\n[Comment Replier:${channelKey}] Scanning unresponded comments (max=${args.max}, dryRun=${args.dryRun})...`);
  const res = await runAutoCommentReplies({
    rootDir,
    maxReplies: args.max,
    dryRun: args.dryRun,
    channelKey,
  });

  if (res.needsReauthScope) {
    console.warn(`[Comment Replier:${channelKey}] ${res.error}`);
    return args.softScopeWarn ? true : false;
  }

  if (!res.ok) {
    console.error(`[Comment Replier:${channelKey}] Failed: ${res.error || 'Unknown error'}`);
    return false;
  }

  console.log(
    `[Comment Replier:${channelKey}] Checked ${res.checkedThreads} thread(s) | Unresponded=${res.unrespondedFound} | Replied=${res.repliedCount}`
  );
  for (const r of res.replies || []) {
    console.log(`  - [${r.videoId}] ${r.authorName} ("${r.commentText}") => "${r.replyText}"`);
  }
  if ((res.errors || []).length > 0) {
    console.warn(`[Comment Replier:${channelKey}] Partial reply errors: ${JSON.stringify(res.errors)}`);
  }
  return true;
}

async function main() {
  const rootDir = import.meta.dirname;
  loadEnv(rootDir);
  const args = parseArgs(process.argv.slice(2));

  const targets = [];
  if (args.channel === 'both' || args.channel === 'ch1') {
    targets.push('ch1');
  }
  if (args.channel === 'both' || args.channel === 'ch2') {
    if (args.channel === 'ch2' || (await hasYouTubeCredentials('ch2'))) {
      targets.push('ch2');
    } else {
      console.log('[Comment Replier:ch2] No ch2 token configured; skipping.');
    }
  }

  let allOk = true;
  for (const ch of targets) {
    const ok = await runForChannel(rootDir, ch, args);
    if (!ok) allOk = false;
  }
  if (!allOk) process.exit(1);
}

main().catch((err) => {
  console.error(`[Comment Replier] Fatal error: ${err?.message || err}`);
  process.exit(1);
});
