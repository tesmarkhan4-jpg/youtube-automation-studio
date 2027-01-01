import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import ffmpegPath from 'ffmpeg-static';
import ffprobePkg from 'ffprobe-static';
import { extractAssetKey, recordJobAssets } from './asset-history.mjs';

const execFileAsync = promisify(execFile);
const ffprobePath = ffprobePkg.path;

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

function findBrowserPath() {
  for (const c of BROWSER_CANDIDATES) {
    if (fsSync.existsSync(c)) return c;
  }
  return null;
}

function escapeCaptionHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const CAPTION_THEMES = {
  'sunrise-amber': {
    bg: 'rgba(36, 20, 10, 0.58)',
    border: '1.5px solid rgba(253, 186, 116, 0.52)',
    shadow: '0 18px 46px rgba(0,0,0,0.48), 0 0 28px rgba(251, 146, 60, 0.16)',
    textColor: '#fffbeb',
    fontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: '46px',
    fontWeight: '700',
    letterSpacing: '0.01em',
    padBottom: '470px',
    badgeBg: 'rgba(251, 146, 60, 0.24)',
    badgeBorder: '1.5px solid rgba(253, 186, 116, 0.52)',
    badgeColor: '#ffedd5',
  },
  'ocean-mist': {
    bg: 'rgba(7, 29, 41, 0.60)',
    border: '1.5px solid rgba(94, 234, 212, 0.45)',
    shadow: '0 18px 46px rgba(0,0,0,0.52), 0 0 28px rgba(45, 212, 191, 0.14)',
    textColor: '#f0fdfa',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    fontSize: '46px',
    fontWeight: '700',
    letterSpacing: '0.015em',
    padBottom: '410px',
    badgeBg: 'rgba(45, 212, 191, 0.20)',
    badgeBorder: '1.5px solid rgba(94, 234, 212, 0.48)',
    badgeColor: '#ccfbf1',
  },
  'forest-sage': {
    bg: 'rgba(8, 28, 22, 0.60)',
    border: '1.5px solid rgba(134, 239, 172, 0.44)',
    shadow: '0 18px 46px rgba(0,0,0,0.50), 0 0 28px rgba(74, 222, 128, 0.12)',
    textColor: '#f0fdf4',
    fontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: '45px',
    fontWeight: '700',
    letterSpacing: '0.01em',
    padBottom: '365px',
    badgeBg: 'rgba(74, 222, 128, 0.18)',
    badgeBorder: '1.5px solid rgba(134, 239, 172, 0.45)',
    badgeColor: '#dcfce7',
  },
  'velvet-lavender': {
    bg: 'rgba(24, 14, 42, 0.62)',
    border: '1.5px solid rgba(216, 180, 254, 0.48)',
    shadow: '0 18px 46px rgba(0,0,0,0.56), 0 0 28px rgba(192, 132, 252, 0.16)',
    textColor: '#faf5ff',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    fontSize: '46px',
    fontWeight: '600',
    letterSpacing: '0.02em',
    padBottom: '440px',
    badgeBg: 'rgba(192, 132, 252, 0.22)',
    badgeBorder: '1.5px solid rgba(216, 180, 254, 0.50)',
    badgeColor: '#f3e8ff',
  },
  'midnight-gold': {
    bg: 'rgba(6, 10, 22, 0.62)',
    border: '1.5px solid rgba(253, 224, 71, 0.36)',
    shadow: '0 18px 46px rgba(0,0,0,0.58), 0 0 28px rgba(251, 191, 36, 0.12)',
    textColor: '#fffaf0',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    fontSize: '47px',
    fontWeight: '800',
    letterSpacing: '0.005em',
    padBottom: '405px',
    badgeBg: 'rgba(251, 191, 36, 0.22)',
    badgeBorder: '1.5px solid rgba(253, 224, 71, 0.45)',
    badgeColor: '#fde68a',
  },
  'human-cinema': {
    bg: 'rgba(10, 10, 14, 0.34)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    shadow: '0 12px 32px rgba(0,0,0,0.52)',
    textColor: '#ffffff',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    fontSize: '50px',
    fontWeight: '800',
    letterSpacing: '0.01em',
    padBottom: '435px',
    badgeBg: 'rgba(245, 158, 11, 0.22)',
    badgeBorder: '1.5px solid rgba(251, 191, 36, 0.55)',
    badgeColor: '#fde68a',
  },
};

function highlightPowerWords(text = '') {
  const POWER_RE =
    /\b(POWERFUL|IGNORE|SECRETLY|DISLIKES|NEVER|WEAK|SILENCE|DANGEROUS|DESTROYS|MANIPULATORS|MANIPULATE|HAPPIEST|WISE|WISELY|RESPECT|RESPECTS|CONFIDENCE|COMPLIMENTS|COLDNESS|KINDNESS|BREAKS|UNEASY|STOP|TRUTH|MISTAKE|SIGNS|SIGN|RULE|SECONDS|ALONE|QUIET|TRUST)\b/gi;
  return escapeCaptionHtml(text).replace(
    POWER_RE,
    '<span style="color:#fbbf24;">$&</span>'
  );
}

function splitCaptionLineToChunks(lines = []) {
  const out = [];
  for (const raw of lines) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const words = clean.split(' ');
    if (words.length <= 9) {
      out.push(clean);
      continue;
    }
    const mid = Math.ceil(words.length / 2);
    out.push(words.slice(0, mid).join(' '));
    out.push(words.slice(mid).join(' '));
  }
  return out;
}

export function buildCaptionHtml({
  line,
  width,
  height,
  isOpening = false,
  isFinalCta = false,
  captionTheme = 'midnight-gold',
  channelKey = 'ch1',
  hookHeadline = '',
  badgeLabel = 'QUIET HEART HEALING',
  ctaHint = 'Want to listen to me again? Tap Subscribe · Quiet Heart Healing',
  actionBarText = 'Like to save · Comment below · Share with a friend · Subscribe for more',
}) {
  const isCh2 = channelKey === 'ch2' || captionTheme === 'human-cinema';
  const th = CAPTION_THEMES[captionTheme] || CAPTION_THEMES['midnight-gold'];

  if (isCh2) {
    const headline = String(hookHeadline || '').trim();
    const topHeadlineHtml = headline
      ? `<div class="hook-top"><div class="hook-text">${highlightPowerWords(headline)}</div></div>`
      : '';
    const finalPillHtml = isFinalCta
      ? `<div class="sub-cta" style="margin-top:6px;">QUIET SIGNAL · SUBSCRIBE</div>`
      : '';
    return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; background: transparent; overflow: hidden; font-family: 'Segoe UI', system-ui, sans-serif; }
  .wrap { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 195px 64px 470px; }
  .hook-top { max-width: 940px; padding: 18px 34px; border-radius: 22px; background: rgba(9, 11, 16, 0.72); border: 1.5px solid rgba(251, 191, 36, 0.42); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6); text-align: center; }
  .hook-text { color: #ffffff; font-size: 56px; font-weight: 900; line-height: 1.15; letter-spacing: 0.01em; text-transform: uppercase; text-shadow: 0 4px 16px rgba(0,0,0,0.92); }
  .mid-spacer { flex: 1; }
  .bottom-stack { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%; }
  .pill { max-width: 940px; padding: 18px 34px; border-radius: 20px; background: rgba(10, 12, 16, 0.54); border: 1px solid rgba(255, 255, 255, 0.14); box-shadow: 0 12px 32px rgba(0,0,0,0.58); text-align: center; }
  .txt { color: #ffffff; font-size: 54px; font-weight: 900; letter-spacing: 0.01em; line-height: 1.22; text-shadow: 0 5px 18px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,0.95); }
  .sub-cta { display: inline-block; padding: 10px 26px; border-radius: 999px; background: rgba(245, 158, 11, 0.28); border: 1.5px solid rgba(251, 191, 36, 0.75); color: #fde68a; font-size: 22px; font-weight: 900; letter-spacing: 0.14em; box-shadow: 0 10px 28px rgba(0,0,0,0.52); }
</style>
</head>
<body><div class="wrap">${topHeadlineHtml}<div class="mid-spacer"></div><div class="bottom-stack"><div class="pill"><div class="txt">${escapeCaptionHtml(line)}</div></div>${finalPillHtml}</div></div></body>
</html>`;
  }

  const showBadge = isOpening || isFinalCta;
  const topPillText = isFinalCta
    ? `${badgeLabel} · QUIET HEART HEALING`
    : badgeLabel;
  const actionPillsHtml = isFinalCta
    ? `<div class="action-bar">
        <span class="act-pill">LIKE</span>
        <span class="act-pill">COMMENT</span>
        <span class="act-pill">SHARE</span>
        <span class="act-pill act-sub">SUBSCRIBE</span>
      </div>`
    : '';
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; background: transparent; overflow: hidden; font-family: ${th.fontFamily}; }
  .wrap { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 14px; padding: 0 64px ${th.padBottom}; }
  .sub-cta {
    display: inline-block; padding: 8px 22px; border-radius: 999px;
    background: ${th.badgeBg}; border: ${th.badgeBorder};
    color: ${th.badgeColor}; font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 21px; font-weight: 800; letter-spacing: 0.13em;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  }
  .pill {
    max-width: 940px; padding: 26px 42px; border-radius: 26px;
    background: ${th.bg}; border: ${th.border};
    box-shadow: ${th.shadow}; text-align: center;
  }
  .txt { color: ${th.textColor}; font-size: ${th.fontSize}; font-weight: ${th.fontWeight}; letter-spacing: ${th.letterSpacing}; line-height: 1.28; text-shadow: 0 4px 14px rgba(0,0,0,0.85); }
  .action-bar {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 12px;
    margin-top: 4px;
  }
  .act-pill {
    padding: 9px 20px; border-radius: 999px;
    background: rgba(15, 23, 42, 0.72); border: ${th.badgeBorder};
    color: ${th.textColor}; font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 19px; font-weight: 800; letter-spacing: 0.08em;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
  }
  .act-sub {
    background: ${th.badgeBg}; color: ${th.badgeColor};
  }
  .gentle-hint {
    margin-top: 2px; color: rgba(255, 250, 240, 0.88); font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 19px; font-weight: 600; letter-spacing: 0.03em; text-align: center;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.92);
  }
</style>
</head>
<body><div class="wrap">${showBadge ? `<div class="sub-cta">${escapeCaptionHtml(topPillText)}</div>` : ''}<div class="pill"><div class="txt">${escapeCaptionHtml(line)}</div></div>${actionPillsHtml}${isFinalCta ? `<div class="gentle-hint">${escapeCaptionHtml(actionBarText || ctaHint)}</div>` : ''}</div></body>
</html>`;
}

async function renderCaptionOverlays({
  segDir,
  lines,
  voiceDurationSec,
  totalVideoDurationSec = null,
  width,
  height,
  platform = 'youtube',
  captionTheme = 'midnight-gold',
  channelKey = 'ch1',
  hookHeadline = '',
  contentFormat = null,
  episodeNumber = null,
  badgeLabel = null,
  actionBarText = null,
}) {
  const isCh2 = channelKey === 'ch2' || captionTheme === 'human-cinema';
  const isFacebook = String(platform || 'youtube').toLowerCase() === 'facebook';
  const defaultBadge = isCh2
    ? 'QUIET SIGNAL'
    : badgeLabel ||
      (contentFormat === 'to-the-woman'
        ? 'TO THE WOMAN'
        : contentFormat === 'story-episode'
        ? episodeNumber ? `STORY · EPISODE ${episodeNumber}` : 'QUIET STORY'
        : contentFormat === 'meditation-episode'
        ? episodeNumber ? `MEDITATION · EPISODE ${episodeNumber}` : 'GUIDED MEDITATION'
        : contentFormat === 'heartbreak-healing'
        ? 'HEART TO HEART'
        : 'FOR EVERY WOMAN');
  const ctaHint = isCh2
    ? 'Quiet Signal · Subscribe for tomorrow'
    : isFacebook
    ? 'Want to listen to me again? Tap Follow · Quiet Heart Healing'
    : 'Want to listen to me again? Tap Subscribe · Quiet Heart Healing';
  const renderLines =
    isCh2 && lines.length <= 6 ? splitCaptionLineToChunks(lines) : lines;
  const browserPath = findBrowserPath();
  if (!browserPath || !renderLines.length) return [];

  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-cap-prof-'));
  const totalChars = renderLines.reduce((acc, l) => acc + Math.max(8, l.length), 0);
  const startBase = 0.25;
  const totalSpan = Math.max(renderLines.length * 1.9, Number(voiceDurationSec || 18));

  const captions = [];
  let cursor = startBase;

  try {
    for (let i = 0; i < renderLines.length; i++) {
      const line = renderLines[i];
      const dur = (Math.max(8, line.length) / totalChars) * totalSpan;
      const start = Number(cursor.toFixed(2));
      const naturalEnd = Number((cursor + dur).toFixed(2));
      const isLast = i === renderLines.length - 1;
      const end =
        isLast && totalVideoDurationSec
          ? Number(Math.max(naturalEnd, Number(totalVideoDurationSec) - 0.35).toFixed(2))
          : naturalEnd;
      cursor += dur;

      const htmlPath = path.join(segDir, `caption-${i}.html`);
      const pngPath = path.join(segDir, `caption-${i}.png`);
      const html = buildCaptionHtml({
        line,
        width,
        height,
        isOpening: i === 0,
        isFinalCta: i === renderLines.length - 1,
        captionTheme,
        channelKey,
        hookHeadline,
        badgeLabel: defaultBadge,
        ctaHint,
        actionBarText: actionBarText || ctaHint,
      });
      await fs.writeFile(htmlPath, html, 'utf8');
      const linuxFlags = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
      await execFileAsync(browserPath, [
        '--headless=new',
        '--disable-gpu',
        ...linuxFlags,
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${profileDir}`,
        `--window-size=${width},${height}`,
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        '--default-background-color=00000000',
        `--screenshot=${pngPath}`,
        pathToFileURL(htmlPath).href,
      ]);
      captions.push({ pngPath, start, end });
    }
  } finally {
    await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
  return captions;
}

const SLOWMO_PTS_LONG = 1.35; // ~0.74x dreamy slow-motion
const SLOWMO_PTS_SHORT = 1.30; // ~0.77x smooth slow-motion

function shuffleArray(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Build a multi-bag randomly shuffled sequence of scene indices (0..N-1) covering `totalDurationSec + 25s`.
 * Ensures scene index 0 starts first, consecutive bags never share the exact same order (for N>=3),
 * and no clip ever plays twice back-to-back across bag boundaries.
 */
function buildShuffledSceneOrder(segMeta, totalDurationSec) {
  const n = segMeta.length;
  if (n === 0) return [];
  if (n === 1) {
    const step = Math.max(4, Number(segMeta[0].dur || 10));
    const count = Math.max(2, Math.ceil((totalDurationSec + 25) / step));
    return Array(count).fill(0);
  }

  const order = [];
  let coveredSec = 0;

  // Bag 1 starts with index 0 so the intro title card lands cleanly on seg-1.mp4
  const firstBag = [0, ...shuffleArray(Array.from({ length: n - 1 }, (_, i) => i + 1))];
  for (const idx of firstBag) {
    order.push(idx);
    coveredSec += Number(segMeta[idx]?.dur || 14);
  }

  let prevBag = firstBag;
  let bagIndex = 1;
  while (coveredSec < totalDurationSec + 25) {
    let bag = shuffleArray(Array.from({ length: n }, (_, i) => i));
    const lastIdx = order[order.length - 1];

    if (bag[0] === lastIdx) {
      const swapPos = 1 + Math.floor(Math.random() * (bag.length - 1));
      [bag[0], bag[swapPos]] = [bag[swapPos], bag[0]];
    }

    if (n >= 3 && bag.every((v, i) => v === prevBag[i])) {
      bag = shuffleArray(bag);
      if (bag[0] === lastIdx) {
        const swapPos = 1 + Math.floor(Math.random() * (bag.length - 1));
        [bag[0], bag[swapPos]] = [bag[swapPos], bag[0]];
      }
    }

    for (const idx of bag) {
      order.push(idx);
      coveredSec += Number(segMeta[idx]?.dur || 14);
      if (coveredSec >= totalDurationSec + 25) break;
    }
    prevBag = bag;
    bagIndex += 1;
    if (bagIndex > 500) break;
  }

  return order;
}

function emitProgress({ pct, stage = 'Stage 5', step, etaSec = null, detail = '' }) {
  const payload = {
    pct: Math.max(0, Math.min(100, Math.round(pct))),
    stage,
    step,
    etaSec: etaSec === null ? null : Math.max(0, Math.round(etaSec)),
    detail,
  };
  console.log(`[PROGRESS] ${JSON.stringify(payload)}`);
}

async function probeMedia(filePath) {
  const { stdout } = await execFileAsync(ffprobePath, [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  return JSON.parse(stdout);
}

/**
 * Run FFmpeg with live `-progress pipe:1` streaming so the dashboard shows real % and ETA.
 */
function runFfmpegWithProgress(args, { step, expectedSec = 0, basePct = 45, spanPct = 45 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-progress', 'pipe:1', '-nostats', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const startMs = Date.now();
    let lastEmitMs = 0;
    let outBuf = '';
    let lastOutTimeSec = 0;
    const stderrLines = [];

    emitProgress({
      pct: basePct,
      step,
      etaSec: expectedSec > 0 ? null : 5,
      detail: expectedSec > 0 ? `0/${Math.round(expectedSec)}s rendered` : 'Encoding...',
    });

    child.stdout.on('data', (chunk) => {
      outBuf += chunk.toString('utf8');
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop() || '';
      for (const line of lines) {
        const eq = line.indexOf('=');
        if (eq === -1) continue;
        const k = line.slice(0, eq).trim();
        const v = line.slice(eq + 1).trim();
        if (k === 'out_time_us' || k === 'out_time_ms') {
          const us = Number(v);
          if (Number.isFinite(us) && us >= 0) {
            lastOutTimeSec = us / 1_000_000;
          }
        } else if (k === 'progress' && (v === 'continue' || v === 'end')) {
          const nowMs = Date.now();
          if (v === 'end' || nowMs - lastEmitMs >= 1500) {
            lastEmitMs = nowMs;
            if (expectedSec > 0) {
              const frac = v === 'end' ? 1 : Math.min(0.99, lastOutTimeSec / expectedSec);
              const elapsedSec = (nowMs - startMs) / 1000;
              const etaSec =
                v === 'end'
                  ? 0
                  : frac > 0.03
                  ? Math.round(elapsedSec * ((1 - frac) / frac))
                  : null;
              emitProgress({
                pct: basePct + frac * spanPct,
                step,
                etaSec,
                detail: `${Math.min(Math.round(lastOutTimeSec), Math.round(expectedSec))}/${Math.round(
                  expectedSec
                )}s`,
              });
            }
          }
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const lines = chunk.toString('utf8').split(/\r?\n/).filter(Boolean);
      stderrLines.push(...lines);
      if (stderrLines.length > 25) stderrLines.splice(0, stderrLines.length - 25);
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        emitProgress({
          pct: basePct + spanPct,
          step,
          etaSec: 0,
          detail: expectedSec > 0 ? `${Math.round(expectedSec)}/${Math.round(expectedSec)}s` : 'Done',
        });
        resolve();
      } else {
        reject(new Error(`FFmpeg exited ${code} (${step}): ${stderrLines.slice(-8).join(' | ')}`));
      }
    });
  });
}

async function buildSegmentFromImage({
  imagePath,
  outClipPath,
  width,
  height,
  durationSec,
  zoomDirection,
  softEdges = false,
  basePct,
  spanPct,
  label,
}) {
  const fps = 30;
  const frames = Math.max(30, Math.round(durationSec * fps));
  const upW = width * 2;
  const upH = height * 2;
  const zoomExpr =
    zoomDirection === 'in'
      ? `min(zoom+0.0005,1.12)`
      : `if(lte(zoom,1.0),1.12,max(1.001,zoom-0.0005))`;

  const vfParts = [
    `scale=${upW}:${upH}:force_original_aspect_ratio=increase`,
    `crop=${upW}:${upH}`,
    `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=${fps}`,
    'eq=contrast=1.04:saturation=1.08',
  ];
  if (softEdges) {
    const fadeOutStart = Math.max(0.5, durationSec - 1.2).toFixed(2);
    vfParts.push(`fade=t=in:st=0:d=1.2,fade=t=out:st=${fadeOutStart}:d=1.2`);
  }
  vfParts.push('setsar=1', 'settb=AVTB', 'format=yuv420p');

  await runFfmpegWithProgress(
    [
      '-y',
      '-loop',
      '1',
      '-i',
      imagePath,
      '-vf',
      vfParts.join(','),
      '-t',
      String(durationSec),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '19',
      '-r',
      '30',
      '-video_track_timescale',
      '15360',
      '-force_key_frames',
      'expr:gte(t,n_forced*2)',
      outClipPath,
    ],
    { step: label, expectedSec: durationSec, basePct, spanPct }
  );
}

async function buildSegmentFromVideo({
  videoPath,
  outClipPath,
  width,
  height,
  durationSec,
  slowmoPts = SLOWMO_PTS_LONG,
  softEdges = false,
  basePct,
  spanPct,
  label,
}) {
  const vfParts = [
    `scale=${width}:${height}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}`,
    `setpts=${slowmoPts}*PTS`,
    'fps=30',
    'eq=contrast=1.06:saturation=1.10:brightness=-0.015',
    'vignette=PI/6',
  ];
  if (softEdges) {
    const fadeOutStart = Math.max(0.5, durationSec - 1.2).toFixed(2);
    vfParts.push(`fade=t=in:st=0:d=1.2,fade=t=out:st=${fadeOutStart}:d=1.2`);
  }
  vfParts.push('setsar=1', 'settb=AVTB', 'format=yuv420p');

  await runFfmpegWithProgress(
    [
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      videoPath,
      '-t',
      String(durationSec),
      '-an',
      '-vf',
      vfParts.join(','),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-r',
      '30',
      '-video_track_timescale',
      '15360',
      '-force_key_frames',
      'expr:gte(t,n_forced*2)',
      outClipPath,
    ],
    { step: label, expectedSec: durationSec, basePct, spanPct }
  );
}

/**
 * Build a truly seamless single-visual slow-motion loop by splitting the clip at its midpoint and crossfading
 * the tail into the head so the loop seam is invisible when repeated.
 */
async function buildSeamlessSingleClip({ item, segDir, outClipPath, width, height, targetDurationSec }) {
  if (item.kind !== 'video') {
    await buildSegmentFromImage({
      imagePath: item.path,
      outClipPath,
      width,
      height,
      durationSec: Math.min(targetDurationSec, 20),
      zoomDirection: 'in',
      basePct: 45,
      spanPct: 35,
      label: 'Rendering scenic loop master',
    });
    return;
  }

  const probe = await probeMedia(item.path);
  const vStream = probe.streams?.find((s) => s.codec_type === 'video');
  const rawDur = Number(probe.format?.duration || vStream?.duration || 8);

  if (!Number.isFinite(rawDur) || rawDur < 4) {
    await buildSegmentFromVideo({
      videoPath: item.path,
      outClipPath,
      width,
      height,
      durationSec: Math.min(targetDurationSec, 20),
      slowmoPts: SLOWMO_PTS_LONG,
      basePct: 45,
      spanPct: 35,
      label: 'Preparing slow-motion loop master',
    });
    return;
  }

  const workDur = Math.min(Math.max(rawDur * SLOWMO_PTS_LONG, 8), 18);
  const normPath = path.join(segDir, 'seamless-norm.mp4');
  const normVf = [
    `scale=${width}:${height}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}`,
    `setpts=${SLOWMO_PTS_LONG}*PTS`,
    'fps=30',
    'eq=contrast=1.06:saturation=1.10:brightness=-0.015',
    'vignette=PI/6',
    'setsar=1',
    'settb=AVTB',
    'format=yuv420p',
  ].join(',');

  await runFfmpegWithProgress(
    [
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      item.path,
      '-t',
      workDur.toFixed(3),
      '-an',
      '-vf',
      normVf,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '19',
      normPath,
    ],
    { step: 'Rendering 0.74x cinematic slow-motion scene', expectedSec: workDur, basePct: 44, spanPct: 18 }
  );

  const half = workDur / 2;
  const fadeDur = Math.min(2.5, Math.max(0.8, half * 0.42));
  const offset = Math.max(0.2, half - fadeDur);

  const fc = [
    `[0:v]trim=start=${half.toFixed(3)}:end=${workDur.toFixed(3)},setpts=PTS-STARTPTS,fps=30,settb=AVTB[tail]`,
    `[0:v]trim=start=0:end=${half.toFixed(3)},setpts=PTS-STARTPTS,fps=30,settb=AVTB[head]`,
    `[tail][head]xfade=transition=fade:duration=${fadeDur.toFixed(3)}:offset=${offset.toFixed(3)},format=yuv420p[loopv]`,
  ].join(';');

  try {
    await runFfmpegWithProgress(
      [
        '-y',
        '-i',
        normPath,
        '-filter_complex',
        fc,
        '-map',
        '[loopv]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-r',
        '30',
        '-video_track_timescale',
        '15360',
        '-force_key_frames',
        'expr:gte(t,n_forced*2)',
        outClipPath,
      ],
      { step: 'Blending invisible loop seam', expectedSec: workDur - fadeDur, basePct: 62, spanPct: 18 }
    );
  } finally {
    await fs.rm(normPath, { force: true }).catch(() => {});
  }
}

function escapeConcatPath(p) {
  return p.replace(/\\/g, '/').replace(/'/g, "'\\''");
}

/**
 * Stage 5: Cinematic slow-motion & randomly shuffled non-repeating multi-scene editor (or seamless single-loop)
 * with fast `-c:v copy` assembly and live FFmpeg progress telemetry.
 */
export async function runStage5Editor({ rootDir, jobDir, seoPlan, visuals, audio, allowReuse = false, platform = 'youtube', editStyle = 'calm' }) {
  const isHumanCinematic = editStyle === 'human-cinematic' || seoPlan?.channelKey === 'ch2';
  console.log(`\n[Stage 5] Editing video & generating 1280x720 thumbnail (style=${isHumanCinematic ? 'human-cinematic' : 'calm'})...`);
  emitProgress({ pct: 42, step: isHumanCinematic ? 'Preparing fast human-paced 1.0x cinema scenes' : 'Preparing Stage 5 slow-motion & shuffled scenes', detail: `${visuals.items.length} visual(s)` });

  const { format, creative } = seoPlan;
  const durationSeconds = Math.max(
    Number(seoPlan.durationSeconds || 20),
    Number(audio.effectiveDuration || 0)
  );
  const { width, height, items, hookOverlayPath, introOverlayPath, visualMode = 'multi' } = visuals;

  const segDir = path.join(jobDir, 'segments');
  await fs.mkdir(segDir, { recursive: true });

  const finalVideoPath = path.join(jobDir, 'final-video.mp4');
  const activeOverlayPath = format === 'short' ? hookOverlayPath : introOverlayPath;

  let thumbSource = items[0]?.path;
  let thumbExtractTime = '2.00';
  let usedItems = items;
  let shuffledOrder = [];
  let slowMotionFactor = 1.0;

  if (visualMode === 'seamless-single' || items.length === 1) {
    slowMotionFactor = Number((1 / SLOWMO_PTS_LONG).toFixed(2));
    usedItems = [items[0]];
    shuffledOrder = [0];

    const cycleVideoPath = path.join(segDir, 'cycle-video.mp4');
    await buildSeamlessSingleClip({
      item: items[0],
      segDir,
      outClipPath: cycleVideoPath,
      width,
      height,
      targetDurationSec: durationSeconds,
    });
    const cycleProbe = await probeMedia(cycleVideoPath);
    const cycleDur = Number(cycleProbe.format?.duration || 10);

    thumbSource = format === 'short' && items[0]?.kind === 'video' ? items[0].path : cycleVideoPath;
    thumbExtractTime = format === 'short' && items[0]?.kind === 'video' ? '2.00' : Math.min(3.0, cycleDur * 0.4).toFixed(2);

    if (durationSeconds > cycleDur + 1.0) {
      let firstCyclePath = cycleVideoPath;
      if (activeOverlayPath) {
        const introCyclePath = path.join(segDir, 'intro-cycle.mp4');
        const ovDur = Math.min(4.5, cycleDur * 0.5);
        const fc = [
          `[0:v]fade=t=in:st=0:d=0.9[vbase]`,
          `[1:v]format=rgba,fade=t=in:st=0.25:d=0.45:alpha=1,fade=t=out:st=${Math.max(0.5, ovDur - 0.5).toFixed(2)}:d=0.5:alpha=1[ov]`,
          `[vbase][ov]overlay=0:0:enable='between(t,0.2,${ovDur.toFixed(2)})',fps=30,format=yuv420p[vfinal]`,
        ].join(';');

        await runFfmpegWithProgress(
          [
            '-y',
            '-i',
            cycleVideoPath,
            '-loop',
            '1',
            '-t',
            (ovDur + 0.5).toFixed(2),
            '-i',
            activeOverlayPath,
            '-filter_complex',
            fc,
            '-map',
            '[vfinal]',
            '-t',
            cycleDur.toFixed(2),
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-r',
            '30',
            '-video_track_timescale',
            '15360',
            '-force_key_frames',
            'expr:gte(t,n_forced*2)',
            introCyclePath,
          ],
          { step: 'Baking opening title card once', expectedSec: cycleDur, basePct: 80, spanPct: 8 }
        );
        firstCyclePath = introCyclePath;
      }

      const repeatsNeeded = Math.max(2, Math.ceil(durationSeconds / Math.max(1, cycleDur)) + 1);
      const concatListPath = path.join(segDir, 'concat-list.txt');
      const lines = [`file '${escapeConcatPath(firstCyclePath)}'`];
      for (let i = 1; i < repeatsNeeded; i++) {
        lines.push(`file '${escapeConcatPath(cycleVideoPath)}'`);
      }
      await fs.writeFile(concatListPath, lines.join('\n') + '\n', 'utf8');

      await runFfmpegWithProgress(
        [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          concatListPath,
          '-i',
          audio.outputPath,
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-t',
          String(durationSeconds),
          '-c:v',
          'copy',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          finalVideoPath,
        ],
        { step: 'Fast stream-copying seamless video + audio', expectedSec: durationSeconds, basePct: 88, spanPct: 9 }
      );
    } else {
      const fadeOutDur = format === 'long' ? Math.min(1.8, durationSeconds * 0.15) : Math.min(0.8, durationSeconds * 0.15);
      const fadeOutStart = Math.max(0.5, durationSeconds - fadeOutDur);
      const fadeFilter = `fade=t=in:st=0:d=0.9,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)}`;
      if (activeOverlayPath) {
        const ovDur = format === 'short' ? Math.min(4.2, Math.max(2.5, durationSeconds * 0.25)) : Math.min(4.5, durationSeconds * 0.25);
        const fc = [
          `[0:v]${fadeFilter}[vbase]`,
          `[1:v]format=rgba,fade=t=in:st=0.25:d=0.45:alpha=1,fade=t=out:st=${Math.max(0.5, ovDur - 0.5).toFixed(2)}:d=0.5:alpha=1[ov]`,
          `[vbase][ov]overlay=0:0:enable='between(t,0.2,${ovDur.toFixed(2)})'[vfinal]`,
        ].join(';');
        await runFfmpegWithProgress(
          [
            '-y',
            '-i',
            cycleVideoPath,
            '-loop',
            '1',
            '-t',
            (ovDur + 0.5).toFixed(2),
            '-i',
            activeOverlayPath,
            '-i',
            audio.outputPath,
            '-filter_complex',
            fc,
            '-map',
            '[vfinal]',
            '-map',
            '2:a',
            '-t',
            String(durationSeconds),
            '-c:v',
            'libx264',
            '-preset',
            'fast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'copy',
            '-movflags',
            '+faststart',
            finalVideoPath,
          ],
          { step: 'Final slow-motion encode with title overlay', expectedSec: durationSeconds, basePct: 80, spanPct: 17 }
        );
      } else {
        await runFfmpegWithProgress(
          [
            '-y',
            '-i',
            cycleVideoPath,
            '-i',
            audio.outputPath,
            '-vf',
            fadeFilter,
            '-map',
            '0:v',
            '-map',
            '1:a',
            '-t',
            String(durationSeconds),
            '-c:v',
            'libx264',
            '-preset',
            'fast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'copy',
            '-movflags',
            '+faststart',
            finalVideoPath,
          ],
          { step: 'Final slow-motion encode + audio mux', expectedSec: durationSeconds, basePct: 80, spanPct: 17 }
        );
      }
    }
  } else if (format === 'long' && durationSeconds > 60) {
    // Multi-Visual Long-Form: randomly shuffle unique scenes + 0.74x slow-motion + soft fades + multi-bag non-adjacent concat!
    slowMotionFactor = Number((1 / SLOWMO_PTS_LONG).toFixed(2));
    usedItems = shuffleArray(items).slice(0, 8);
    const segCount = usedItems.length;
    const segSpan = 36 / segCount;

    const segMeta = [];
    for (let i = 0; i < segCount; i++) {
      const it = usedItems[i];
      const segOut = path.join(segDir, `seg-${i + 1}.mp4`);
      const label = `Slow-motion scene ${i + 1}/${segCount} (${slowMotionFactor}x)`;
      const basePct = 42 + i * segSpan;

      let clipDur = 16;
      if (it.kind === 'video') {
        const pr = await probeMedia(it.path).catch(() => null);
        const rawDur = Number(pr?.format?.duration || 12);
        clipDur = Number(Math.min(Math.max(rawDur * SLOWMO_PTS_LONG, 12), 24).toFixed(2));
        await buildSegmentFromVideo({
          videoPath: it.path,
          outClipPath: segOut,
          width,
          height,
          durationSec: clipDur,
          slowmoPts: SLOWMO_PTS_LONG,
          softEdges: true,
          basePct,
          spanPct: segSpan,
          label,
        });
      } else {
        await buildSegmentFromImage({
          imagePath: it.path,
          outClipPath: segOut,
          width,
          height,
          durationSec: clipDur,
          zoomDirection: i % 2 === 0 ? 'in' : 'out',
          softEdges: true,
          basePct,
          spanPct: segSpan,
          label,
        });
      }
      segMeta.push({ path: segOut, dur: clipDur });
    }

    thumbSource = segMeta[0].path;
    thumbExtractTime = Math.min(3.0, segMeta[0].dur * 0.4).toFixed(2);

    let firstSegPath = segMeta[0].path;
    if (activeOverlayPath) {
      const introSegPath = path.join(segDir, 'intro-seg.mp4');
      const seg0Dur = segMeta[0].dur;
      const ovDur = Math.min(4.5, seg0Dur * 0.5);
      const fc = [
        `[0:v]null[vbase]`,
        `[1:v]format=rgba,fade=t=in:st=0.25:d=0.45:alpha=1,fade=t=out:st=${Math.max(0.5, ovDur - 0.5).toFixed(2)}:d=0.5:alpha=1[ov]`,
        `[vbase][ov]overlay=0:0:enable='between(t,0.2,${ovDur.toFixed(2)})',fps=30,format=yuv420p[vfinal]`,
      ].join(';');

      await runFfmpegWithProgress(
        [
          '-y',
          '-i',
          segMeta[0].path,
          '-loop',
          '1',
          '-t',
          (ovDur + 0.5).toFixed(2),
          '-i',
          activeOverlayPath,
          '-filter_complex',
          fc,
          '-map',
          '[vfinal]',
          '-t',
          seg0Dur.toFixed(2),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-r',
          '30',
          '-video_track_timescale',
          '15360',
          '-force_key_frames',
          'expr:gte(t,n_forced*2)',
          introSegPath,
        ],
        { step: 'Baking opening title card onto scene 1', expectedSec: seg0Dur, basePct: 78, spanPct: 8 }
      );
      firstSegPath = introSegPath;
    }

    shuffledOrder = buildShuffledSceneOrder(segMeta, durationSeconds);

    let lastSegOverridePath = null;
    let midIntroOverridePath = null;
    let lastPos = -1;
    const midPos = shuffledOrder.length >= 4 ? 2 : -1;
    if (visuals.outroOverlayPath && fsSync.existsSync(visuals.outroOverlayPath) && shuffledOrder.length >= 2) {
      let acc = 0;
      for (let pos = 0; pos < shuffledOrder.length; pos++) {
        const d = Number(segMeta[shuffledOrder[pos]]?.dur || 10);
        acc += d;
        lastPos = pos;
        if (acc >= durationSeconds) break;
      }

      const bakeOverlayOnSeg = async (srcPath, srcDur, outName, labelStep, basePct) => {
        const ovLen = Math.min(9.0, Math.max(4.5, srcDur * 0.65));
        const ovStart = Math.max(0.5, (srcDur - ovLen) / 2);
        const ovEnd = Math.min(srcDur - 0.25, ovStart + ovLen);
        const outSegPath = path.join(segDir, outName);
        const fcOv = [
          `[0:v]null[vbase]`,
          `[1:v]format=rgba,fade=t=in:st=${ovStart.toFixed(2)}:d=0.45:alpha=1,fade=t=out:st=${Math.max(ovStart + 0.5, ovEnd - 0.45).toFixed(2)}:d=0.45:alpha=1[ov]`,
          `[vbase][ov]overlay=0:0:enable='between(t,${ovStart.toFixed(2)},${ovEnd.toFixed(2)})',fps=30,format=yuv420p[vfinal]`,
        ].join(';');
        await runFfmpegWithProgress(
          [
            '-y',
            '-i',
            srcPath,
            '-loop',
            '1',
            '-t',
            srcDur.toFixed(2),
            '-i',
            visuals.outroOverlayPath,
            '-filter_complex',
            fcOv,
            '-map',
            '[vfinal]',
            '-t',
            srcDur.toFixed(2),
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-r',
            '30',
            '-video_track_timescale',
            '15360',
            '-force_key_frames',
            'expr:gte(t,n_forced*2)',
            outSegPath,
          ],
          { step: labelStep, expectedSec: srcDur, basePct, spanPct: 2 }
        );
        return outSegPath;
      };

      const lastSegIdx = shuffledOrder[lastPos];
      lastSegOverridePath = await bakeOverlayOnSeg(
        segMeta[lastSegIdx].path,
        Number(segMeta[lastSegIdx].dur || 10),
        'outro-seg.mp4',
        'Baking 4-action CTA onto closing scene',
        83
      );

      if (midPos > 0 && midPos !== lastPos && shuffledOrder[midPos] !== 0) {
        const midSegIdx = shuffledOrder[midPos];
        midIntroOverridePath = await bakeOverlayOnSeg(
          segMeta[midSegIdx].path,
          Number(segMeta[midSegIdx].dur || 10),
          'mid-cta-seg.mp4',
          'Baking 4-action Like/Comment/Share/Subscribe card onto scene 3',
          81
        );
      }
    }

    const concatListPath = path.join(segDir, 'concat-list.txt');
    const lines = shuffledOrder.map((idx, pos) => {
      let clipFile = segMeta[idx].path;
      if (pos === 0) clipFile = firstSegPath;
      else if (midIntroOverridePath && pos === midPos) clipFile = midIntroOverridePath;
      else if (lastSegOverridePath && pos === lastPos) clipFile = lastSegOverridePath;
      return `file '${escapeConcatPath(clipFile)}'`;
    });
    await fs.writeFile(concatListPath, lines.join('\n') + '\n', 'utf8');

    await runFfmpegWithProgress(
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-i',
        audio.outputPath,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-t',
        String(durationSeconds),
        '-c:v',
        'copy',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        finalVideoPath,
      ],
      { step: `Stream-copying ${shuffledOrder.length} shuffled scenes + audio`, expectedSec: durationSeconds, basePct: 86, spanPct: 11 }
    );
  } else {
    // Shorts & short previews <= 60s: human-cinematic uses 1.0x natural real-time + fast 2.5-3.5s cuts; calm uses 0.77x slow-motion
    const pts = isHumanCinematic ? 1.0 : format === 'short' ? SLOWMO_PTS_SHORT : SLOWMO_PTS_LONG;
    slowMotionFactor = Number((1 / pts).toFixed(2));
    const maxShortClips = isHumanCinematic ? 10 : 6;
    usedItems = shuffleArray(items).slice(0, maxShortClips);
    shuffledOrder = usedItems.map((_, idx) => idx);

    const segCount = usedItems.length;
    const maxFade = isHumanCinematic ? 0.35 : format === 'short' ? 1.5 : 2.5;
    const crossfadeSec = Number(Math.min(maxFade, (durationSeconds / segCount) * 0.22).toFixed(2));
    const perSegSec = Number(((durationSeconds + crossfadeSec * (segCount - 1)) / segCount).toFixed(2));

    const segPaths = [];
    const segSpan = 26 / segCount;
    for (let i = 0; i < segCount; i++) {
      const it = usedItems[i];
      const segOut = path.join(segDir, `seg-${i + 1}.mp4`);
      const label = `Slow-motion scene ${i + 1}/${segCount} (${slowMotionFactor}x)`;
      const basePct = 42 + i * segSpan;
      if (it.kind === 'video') {
        await buildSegmentFromVideo({
          videoPath: it.path,
          outClipPath: segOut,
          width,
          height,
          durationSec: perSegSec,
          slowmoPts: pts,
          softEdges: false,
          basePct,
          spanPct: segSpan,
          label,
        });
      } else {
        await buildSegmentFromImage({
          imagePath: it.path,
          outClipPath: segOut,
          width,
          height,
          durationSec: perSegSec,
          zoomDirection: i % 2 === 0 ? 'in' : 'out',
          softEdges: false,
          basePct,
          spanPct: segSpan,
          label,
        });
      }
      segPaths.push(segOut);
    }

    const cycleVideoPath = path.join(segDir, 'cycle-video.mp4');
    const inputs = segPaths.flatMap((p) => ['-i', p]);
    const filterParts = [];
    for (let i = 0; i < segPaths.length; i++) {
      filterParts.push(`[${i}:v]fps=30,settb=AVTB,format=yuv420p[sv${i}]`);
    }

    let prevLabel = 'sv0';
    let currentLen = perSegSec;
    for (let i = 1; i < segPaths.length; i++) {
      const offset = Math.max(0.2, currentLen - crossfadeSec);
      const outLabel = i === segPaths.length - 1 ? 'vout' : `vx${i}`;
      filterParts.push(
        `[${prevLabel}][sv${i}]xfade=transition=dissolve:duration=${crossfadeSec.toFixed(2)}:offset=${offset.toFixed(2)}[${outLabel}]`
      );
      prevLabel = outLabel;
      currentLen = offset + perSegSec;
    }

    await runFfmpegWithProgress(
      [
        '-y',
        ...inputs,
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vout]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        cycleVideoPath,
      ],
      { step: `Crossfading ${segCount} shuffled slow-mo scenes`, expectedSec: durationSeconds, basePct: 68, spanPct: 12 }
    );

    thumbSource = format === 'short' && usedItems[0]?.kind === 'video' ? usedItems[0].path : cycleVideoPath;
    thumbExtractTime = format === 'short' && usedItems[0]?.kind === 'video' ? '2.00' : Math.max(0.5, durationSeconds * 0.45).toFixed(2);

    const fadeOutDur = format === 'long' ? Math.min(1.8, durationSeconds * 0.15) : Math.min(0.8, durationSeconds * 0.15);
    const fadeOutStart = Math.max(0.5, durationSeconds - fadeOutDur);
    const fadeFilter = `fade=t=in:st=0:d=0.9,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)}`;

    const guidedLines = format === 'short' && Array.isArray(audio.voiceInfo?.lines) ? audio.voiceInfo.lines : [];
    const captions = guidedLines.length
      ? await renderCaptionOverlays({
          segDir,
          lines: guidedLines,
          voiceDurationSec: audio.voiceInfo.voiceDurationSec,
          totalVideoDurationSec: durationSeconds,
          width,
          height,
          platform: seoPlan?.platform || platform || 'youtube',
          captionTheme: seoPlan?.creative?.captionTheme || 'midnight-gold',
          channelKey: seoPlan?.channelKey || 'ch1',
          hookHeadline: String(seoPlan?.title || '')
            .replace(/#\S+/g, '')
            .replace(/\|.*$/, '')
            .replace(/\s+/g, ' ')
            .trim(),
          contentFormat: seoPlan?.creative?.contentFormat || seoPlan?.contentFormat || null,
          episodeNumber: seoPlan?.creative?.episodeNumber || seoPlan?.episodeNumber || null,
          badgeLabel: seoPlan?.creative?.badgeLabel || null,
          actionBarText: seoPlan?.creative?.actionBarText || null,
        })
      : [];

    if (captions.length) {
      const capInputs = captions.flatMap((c) => ['-loop', '1', '-t', String(durationSeconds), '-i', c.pngPath]);
      const fcParts = [`[0:v]${fadeFilter}[v0]`];
      let prev = 'v0';
      captions.forEach((c, idx) => {
        const inpIdx = idx + 1;
        const fadeD = 0.25;
        const outLbl = idx === captions.length - 1 ? 'vfinal' : `vc${idx + 1}`;
        fcParts.push(
          `[${inpIdx}:v]format=rgba,fade=t=in:st=${c.start.toFixed(2)}:d=${fadeD}:alpha=1,fade=t=out:st=${Math.max(
            c.start + fadeD,
            c.end - fadeD
          ).toFixed(2)}:d=${fadeD}:alpha=1[cap${idx}]`
        );
        fcParts.push(
          `[${prev}][cap${idx}]overlay=0:0:enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})'[${outLbl}]`
        );
        prev = outLbl;
      });
      const audioInpIdx = captions.length + 1;

      await runFfmpegWithProgress(
        [
          '-y',
          '-i',
          cycleVideoPath,
          ...capInputs,
          '-i',
          audio.outputPath,
          '-filter_complex',
          fcParts.join(';'),
          '-map',
          '[vfinal]',
          '-map',
          `${audioInpIdx}:a`,
          '-t',
          String(durationSeconds),
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          finalVideoPath,
        ],
        { step: 'Final Short encode with guided captions + voice', expectedSec: durationSeconds, basePct: 80, spanPct: 17 }
      );
    } else if (activeOverlayPath || (visuals.outroOverlayPath && fsSync.existsSync(visuals.outroOverlayPath))) {
      const hasIntro = Boolean(activeOverlayPath && fsSync.existsSync(activeOverlayPath));
      const hasOutro = Boolean(visuals.outroOverlayPath && fsSync.existsSync(visuals.outroOverlayPath));
      const ovDur = format === 'short' ? Math.min(4.2, Math.max(2.5, durationSeconds * 0.25)) : Math.min(4.5, durationSeconds * 0.25);
      const outStart = Math.max(ovDur + 0.5, durationSeconds - 4.8);
      const outEnd = Math.max(outStart + 1.5, durationSeconds - 0.3);

      const extraInputs = [];
      const fcParts = [`[0:v]${fadeFilter}[vbase]`];
      let curLabel = 'vbase';
      let nextIdx = 1;

      if (hasIntro) {
        extraInputs.push('-loop', '1', '-t', (ovDur + 0.5).toFixed(2), '-i', activeOverlayPath);
        const introEndLabel = hasOutro ? 'vmid' : 'vfinal';
        fcParts.push(
          `[${nextIdx}:v]format=rgba,fade=t=in:st=0.25:d=0.45:alpha=1,fade=t=out:st=${Math.max(0.5, ovDur - 0.5).toFixed(2)}:d=0.5:alpha=1[ovIntro]`,
          `[${curLabel}][ovIntro]overlay=0:0:enable='between(t,0.2,${ovDur.toFixed(2)})'[${introEndLabel}]`
        );
        curLabel = introEndLabel;
        nextIdx += 1;
      }

      if (hasOutro) {
        extraInputs.push('-loop', '1', '-t', String(durationSeconds), '-i', visuals.outroOverlayPath);
        fcParts.push(
          `[${nextIdx}:v]format=rgba,fade=t=in:st=${outStart.toFixed(2)}:d=0.45:alpha=1,fade=t=out:st=${Math.max(outStart + 0.5, outEnd - 0.45).toFixed(2)}:d=0.45:alpha=1[ovOutro]`,
          `[${curLabel}][ovOutro]overlay=0:0:enable='between(t,${outStart.toFixed(2)},${outEnd.toFixed(2)})'[vfinal]`
        );
        nextIdx += 1;
      }

      await runFfmpegWithProgress(
        [
          '-y',
          '-i',
          cycleVideoPath,
          ...extraInputs,
          '-i',
          audio.outputPath,
          '-filter_complex',
          fcParts.join(';'),
          '-map',
          '[vfinal]',
          '-map',
          `${nextIdx}:a`,
          '-t',
          String(durationSeconds),
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          finalVideoPath,
        ],
        { step: 'Final encode with title & Subscribe outro overlays', expectedSec: durationSeconds, basePct: 80, spanPct: 17 }
      );
    } else {
      await runFfmpegWithProgress(
        [
          '-y',
          '-i',
          cycleVideoPath,
          '-i',
          audio.outputPath,
          '-vf',
          fadeFilter,
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-t',
          String(durationSeconds),
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          finalVideoPath,
        ],
        { step: 'Final encode + audio mux', expectedSec: durationSeconds, basePct: 80, spanPct: 17 }
      );
    }
  }

  emitProgress({ pct: 98, step: 'Generating 1280x720 custom thumbnail', etaSec: 5 });

  // Extract clean frame & render 1280x720 thumbnail using generate-thumbnails.mjs
  const thumbBgPath = path.join(jobDir, 'thumb-bg.jpg');
  await execFileAsync(ffmpegPath, [
    '-y',
    '-ss',
    thumbExtractTime,
    '-i',
    thumbSource,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    thumbBgPath,
  ]);

  const jobThumbId = `job-${path.basename(jobDir)}`;
  const thumbScript = path.join(rootDir, 'generate-thumbnails.mjs');
  await execFileAsync('node', [
    thumbScript,
    '--single',
    '--id',
    jobThumbId,
    '--hook',
    creative.thumbnailHook,
    '--sub',
    creative.thumbnailSub,
    '--badge',
    creative.thumbnailBadge,
    '--theme',
    creative.theme,
    '--bg',
    thumbBgPath,
  ]);

  const generatedThumbInRoot = path.join(rootDir, 'thumbnails', `${jobThumbId}.jpg`);
  const jobThumbPath = path.join(jobDir, 'thumbnail.jpg');
  await fs.copyFile(generatedThumbInRoot, jobThumbPath);
  await fs.rm(generatedThumbInRoot, { force: true });

  // Clean temporary segment files
  await fs.rm(segDir, { recursive: true, force: true });

  // Probe final MP4 with ffprobe
  const probe = await probeMedia(finalVideoPath);
  const vStream = probe.streams?.find((s) => s.codec_type === 'video');
  const aStream = probe.streams?.find((s) => s.codec_type === 'audio');
  const stat = await fs.stat(finalVideoPath);

  const videoKeys = usedItems.map((it) => extractAssetKey(it)).filter(Boolean);
  const musicKeys = Array.isArray(audio.trackKeys) ? audio.trackKeys.filter(Boolean) : [];

  if (!allowReuse && (videoKeys.length || musicKeys.length)) {
    await recordJobAssets(rootDir, {
      jobSlug: path.basename(jobDir),
      topic: seoPlan.topic,
      videoKeys,
      musicKeys,
    });
  }

  const renderInfo = {
    finalVideoPath,
    thumbnailPath: jobThumbPath,
    visualMode,
    seamlessLoop: visualMode === 'seamless-single' || usedItems.length === 1,
    slowMotionFactor,
    uniqueScenesCount: usedItems.length,
    shuffledOrder,
    clipCount: usedItems.length,
    videoKeys,
    musicKeys,
    bytes: stat.size,
    sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
    durationSeconds: Number(Number(probe.format?.duration || 0).toFixed(2)),
    videoStream: vStream ? `${vStream.codec_name} ${vStream.width}x${vStream.height}` : null,
    audioStream: aStream ? `${aStream.codec_name} ${aStream.sample_rate}Hz ${aStream.channels}ch` : null,
    renderedAtUtc: new Date().toISOString(),
  };

  await fs.writeFile(path.join(jobDir, '05-render.json'), JSON.stringify(renderInfo, null, 2) + '\n', 'utf8');
  emitProgress({ pct: 100, step: 'Render complete', etaSec: 0, detail: `${renderInfo.sizeMB} MB` });
  console.log(
    `[Stage 5] Rendered (${visualMode}, ${usedItems.length} shuffled ${slowMotionFactor}x scene(s)): ${renderInfo.videoStream} | ${renderInfo.audioStream} | ${renderInfo.durationSeconds}s | ${renderInfo.sizeMB} MB`
  );
  return renderInfo;
}
