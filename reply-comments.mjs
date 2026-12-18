import dns from 'node:dns';
import net from 'node:net';
import { loadEnv } from './lib/env.mjs';
import { runAutoCommentReplies } from './lib/comment-replier.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

function parseArgs(argv) {
  const args = { dryRun: false, max: 10, softScopeWarn: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--max') args.max = Math.max(1, Math.min(30, Number(argv[++i] || 10)));
    else if (argv[i] === '--soft-scope-warn') args.softScopeWarn = true;
  }
  return args;
}

async function main() {
  const rootDir = import.meta.dirname;
  loadEnv(rootDir);
  const args = parseArgs(process.argv.slice(2));

  console.log(`[Comment Replier] Scanning unresponded comments (max=${args.max}, dryRun=${args.dryRun})...`);
  const res = await runAutoCommentReplies({
    rootDir,
    maxReplies: args.max,
    dryRun: args.dryRun,
  });

  if (res.needsReauthScope) {
    console.warn(`[Comment Replier] ${res.error}`);
    process.exit(args.softScopeWarn ? 0 : 1);
  }

  if (!res.ok) {
    console.error(`[Comment Replier] Failed: ${res.error || 'Unknown error'}`);
    process.exit(1);
  }

  console.log(
    `[Comment Replier] Checked ${res.checkedThreads} thread(s) | Unresponded=${res.unrespondedFound} | Replied=${res.repliedCount}`
  );
  for (const r of res.replies || []) {
    console.log(`  - [${r.videoId}] ${r.authorName} ("${r.commentText}") => "${r.replyText}"`);
  }
  if ((res.errors || []).length > 0) {
    console.warn(`[Comment Replier] Partial reply errors: ${JSON.stringify(res.errors)}`);
  }
}

main().catch((err) => {
  console.error(`[Comment Replier] Fatal error: ${err?.message || err}`);
  process.exit(1);
});
