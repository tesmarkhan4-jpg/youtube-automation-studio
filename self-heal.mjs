import dns from 'node:dns';
import net from 'node:net';
import { runSelfHeal } from './lib/self-healer.mjs';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const args = new Set(process.argv.slice(2));
const autoApplySeo = args.has('--auto-apply-seo');
const retryThumbnails = !args.has('--no-thumbs');
const forceReport = args.has('--force-report') || !args.has('--skip-report');

runSelfHeal({
  rootDir: import.meta.dirname,
  autoApplySeo,
  retryThumbnails,
  forceReport,
}).catch((err) => {
  console.error(`Self-Heal failed: ${err.message}`);
  process.exit(1);
});
