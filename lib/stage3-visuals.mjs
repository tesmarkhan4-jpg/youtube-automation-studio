import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { downloadFileCurl, fetchMixkitVideos } from './mixkit-fetcher.mjs';
import { extractAssetKey } from './asset-history.mjs';

const execFileAsync = promisify(execFile);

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

const PALETTES = {
  'sleep-glow': {
    mode: 'night',
    skyTop: '#050816',
    skyMid: '#0f1c3f',
    skyLow: '#1d3557',
    moon: '#e0f2fe',
    glow: 'rgba(125, 211, 252, 0.35)',
    hillFar: '#0b152c',
    hillMid: '#070f22',
    hillNear: '#040814',
    waterTop: '#0b1833',
    waterBot: '#040916',
    particle: 'rgba(186, 230, 253, 0.72)',
    warmAccent: '#7dd3fc',
    rainLines: true,
    aurora: false,
    sunbeams: false,
  },
  'ocean-serenity': {
    mode: 'ocean',
    skyTop: '#041421',
    skyMid: '#0a2e42',
    skyLow: '#134e5e',
    moon: '#ccfbf1',
    glow: 'rgba(45, 212, 191, 0.32)',
    hillFar: '#082738',
    hillMid: '#051c29',
    hillNear: '#03111a',
    waterTop: '#0c3b4f',
    waterBot: '#041621',
    particle: 'rgba(153, 246, 228, 0.65)',
    warmAccent: '#2dd4bf',
    rainLines: false,
    aurora: false,
    sunbeams: false,
  },
  'winter-cozy': {
    mode: 'winter',
    skyTop: '#0a1426',
    skyMid: '#1b2c4a',
    skyLow: '#334e73',
    moon: '#eff6ff',
    glow: 'rgba(147, 197, 253, 0.38)',
    hillFar: '#16243d',
    hillMid: '#0f1a2e',
    hillNear: '#09101f',
    waterTop: '#162844',
    waterBot: '#0a1324',
    particle: 'rgba(239, 246, 255, 0.88)',
    warmAccent: '#93c5fd',
    rainLines: false,
    aurora: false,
    sunbeams: false,
  },
  'study-focus': {
    mode: 'study',
    skyTop: '#140f0a',
    skyMid: '#2a1d12',
    skyLow: '#4a3019',
    moon: '#fef3c7',
    glow: 'rgba(251, 191, 36, 0.32)',
    hillFar: '#1f160e',
    hillMid: '#160f09',
    hillNear: '#0d0905',
    waterTop: '#241a10',
    waterBot: '#0e0a06',
    particle: 'rgba(253, 230, 138, 0.68)',
    warmAccent: '#f59e0b',
    rainLines: false,
    aurora: false,
    sunbeams: true,
  },
  'meditation-zen': {
    mode: 'zen',
    skyTop: '#120b24',
    skyMid: '#251742',
    skyLow: '#432864',
    moon: '#fef9c3',
    glow: 'rgba(251, 191, 36, 0.35)',
    hillFar: '#1b1133',
    hillMid: '#130b26',
    hillNear: '#0a0616',
    waterTop: '#1d1338',
    waterBot: '#0b0718',
    particle: 'rgba(253, 224, 71, 0.72)',
    warmAccent: '#fbbf24',
    rainLines: false,
    aurora: false,
    sunbeams: true,
  },
  'yoga-sunrise': {
    mode: 'yoga',
    skyTop: '#31102f',
    skyMid: '#9a3412',
    skyLow: '#f59e0b',
    moon: '#fef3c7',
    glow: 'rgba(253, 224, 71, 0.48)',
    hillFar: '#3b1d2e',
    hillMid: '#271422',
    hillNear: '#150b16',
    waterTop: '#92400e',
    waterBot: '#1e101c',
    particle: 'rgba(254, 240, 138, 0.85)',
    warmAccent: '#fbbf24',
    rainLines: false,
    aurora: false,
    sunbeams: true,
  },
  'healing-aurora': {
    mode: 'healing',
    skyTop: '#040a18',
    skyMid: '#071b2b',
    skyLow: '#0d333b',
    moon: '#d1fae5',
    glow: 'rgba(52, 211, 153, 0.34)',
    hillFar: '#081c28',
    hillMid: '#05131c',
    hillNear: '#030a10',
    waterTop: '#082933',
    waterBot: '#030c14',
    particle: 'rgba(110, 231, 183, 0.82)',
    warmAccent: '#34d399',
    rainLines: false,
    aurora: true,
    sunbeams: false,
  },
  'nature-4k': {
    mode: 'nature',
    skyTop: '#061a14',
    skyMid: '#0f3629',
    skyLow: '#1d5c45',
    moon: '#fde68a',
    glow: 'rgba(251, 191, 36, 0.34)',
    hillFar: '#0b291f',
    hillMid: '#071d16',
    hillNear: '#04120d',
    waterTop: '#0e3529',
    waterBot: '#051711',
    particle: 'rgba(253, 230, 138, 0.75)',
    warmAccent: '#fbbf24',
    rainLines: false,
    aurora: false,
    sunbeams: true,
  },
};

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (fsSync.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge binary for scene rendering.');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function listAssetFiles(dir, exts) {
  if (!fsSync.existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && exts.includes(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(dir, e.name));
}

async function findLocalAssets(rootDir, kind, topicFolder, exts) {
  const baseDir = path.join(rootDir, 'assets', kind);
  if (topicFolder) {
    const topicFiles = await listAssetFiles(path.join(baseDir, topicFolder), exts);
    if (topicFiles.length) return topicFiles;
  }
  return listAssetFiles(baseDir, exts);
}

const UNIVERSAL_FALLBACK_QUERIES = [
  'rain drops window',
  'calm ocean waves',
  'misty forest morning',
  'candlelight night',
  'sunset clouds sky',
  'peaceful lake nature',
  'soft sunrise mist',
  'waterfall forest',
];

function shuffleArray(list) {
  const arr = [...(list || [])];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickBestPexelsMp4(videoFiles, orientation) {
  const mp4s = (videoFiles || []).filter((f) => f.file_type === 'video/mp4' && (f.width >= 720 || f.height >= 720));
  if (!mp4s.length) return null;
  const targetWidth = orientation === 'portrait' ? 1080 : 1920;
  const oriented = mp4s.filter((f) =>
    orientation === 'portrait' ? (f.height || 0) >= (f.width || 0) : (f.width || 0) >= (f.height || 0)
  );
  const pool = oriented.length ? oriented : mp4s;
  return [...pool].sort((a, b) => Math.abs((a.width || 0) - targetWidth) - Math.abs((b.width || 0) - targetWidth))[0];
}

async function downloadPexelsClips({
  queries,
  orientation,
  cacheDir,
  maxClips = 3,
  maxPerQuery = 1,
  excludeKeys = new Set(),
}) {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey || maxClips <= 0) return [];
  await fs.mkdir(cacheDir, { recursive: true });
  const downloaded = [];
  const seenKeys = new Set(excludeKeys);
  const shuffledQueries = shuffleArray(queries);

  for (const q of shuffledQueries) {
    if (downloaded.length >= maxClips) break;
    let queryCount = 0;
    for (const page of [1, 2]) {
      if (downloaded.length >= maxClips || queryCount >= maxPerQuery) break;
      const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&orientation=${orientation}&per_page=15&page=${page}`;
      const res = await fetch(url, { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(15000) }).catch((e) => {
        console.warn(`[Pexels Video] Request error for "${q}" p${page}: ${e?.message}`);
        return null;
      });
      if (!res) continue;
      if (!res.ok) {
        console.warn(`[Pexels Video] HTTP ${res.status} for "${q}" p${page}`);
        break;
      }
      const data = await res.json().catch(() => null);
      const rawVids = shuffleArray(data?.videos || []);
      const vids = [
        ...rawVids.filter((v) => Number(v.duration || 0) >= 5),
        ...rawVids.filter((v) => Number(v.duration || 0) < 5),
      ];
      for (const vid of vids) {
        if (downloaded.length >= maxClips || queryCount >= maxPerQuery) break;
        const assetKey = `pexels-${vid.id}`;
        if (seenKeys.has(assetKey)) continue;

        const outPath = path.join(cacheDir, `${assetKey}.mp4`);
        if (fsSync.existsSync(outPath)) {
          const st = await fs.stat(outPath).catch(() => null);
          if (st && st.size >= 200 * 1024) {
            seenKeys.add(assetKey);
            queryCount += 1;
            downloaded.push({ path: outPath, assetKey, source: 'pexels-cache', query: q, id: vid.id });
            continue;
          }
        }

        const best = pickBestPexelsMp4(vid.video_files, orientation);
        if (!best?.link) continue;

        const dl = await downloadFileCurl(best.link, outPath, 200 * 1024, 180);
        if (!dl) continue;
        seenKeys.add(assetKey);
        queryCount += 1;
        console.log(`[Pexels Video] Downloaded ${vid.id} (${(dl.bytes / (1024 * 1024)).toFixed(2)} MB, query="${q}")`);
        downloaded.push({ path: outPath, assetKey, source: 'pexels', query: q, id: vid.id });
      }
    }
  }
  return downloaded;
}

async function downloadPixabayClips({
  queries,
  cacheDir,
  maxClips = 3,
  maxPerQuery = 1,
  excludeKeys = new Set(),
}) {
  const apiKey = process.env.PIXABAY_API_KEY;
  if (!apiKey || maxClips <= 0) return [];
  await fs.mkdir(cacheDir, { recursive: true });
  const downloaded = [];
  const seenKeys = new Set(excludeKeys);
  const shuffledQueries = shuffleArray(queries);

  for (const q of shuffledQueries) {
    if (downloaded.length >= maxClips) break;
    let queryCount = 0;
    for (const page of [1, 2]) {
      if (downloaded.length >= maxClips || queryCount >= maxPerQuery) break;
      const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&per_page=15&page=${page}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch((e) => {
        console.warn(`[Pixabay Video] Request error for "${q}" p${page}: ${e?.message}`);
        return null;
      });
      if (!res) continue;
      if (!res.ok) {
        console.warn(`[Pixabay Video] HTTP ${res.status} for "${q}" p${page}`);
        break;
      }
      const data = await res.json().catch(() => null);
      const rawHits = shuffleArray(data?.hits || []);
      const hits = [
        ...rawHits.filter((h) => Number(h.duration || 0) >= 5),
        ...rawHits.filter((h) => Number(h.duration || 0) < 5),
      ];
      for (const hit of hits) {
        if (downloaded.length >= maxClips || queryCount >= maxPerQuery) break;
        const assetKey = `pixabay-${hit.id}`;
        if (seenKeys.has(assetKey)) continue;

        const outPath = path.join(cacheDir, `${assetKey}.mp4`);
        if (fsSync.existsSync(outPath)) {
          const st = await fs.stat(outPath).catch(() => null);
          if (st && st.size >= 200 * 1024) {
            seenKeys.add(assetKey);
            queryCount += 1;
            downloaded.push({ path: outPath, assetKey, source: 'pixabay-cache', query: q, id: hit.id });
            continue;
          }
        }

        const mp4Url = hit.videos?.medium?.url || hit.videos?.large?.url;
        if (!mp4Url) continue;

        const dl = await downloadFileCurl(mp4Url, outPath, 200 * 1024, 180);
        if (!dl) continue;
        seenKeys.add(assetKey);
        queryCount += 1;
        console.log(`[Pixabay Video] Downloaded ${hit.id} (${(dl.bytes / (1024 * 1024)).toFixed(2)} MB, query="${q}")`);
        downloaded.push({ path: outPath, assetKey, source: 'pixabay', query: q, id: hit.id });
      }
    }
  }
  return downloaded;
}

function buildOutroOverlayHtml({ width, height, hookTitle, hookSub, accent, isShort = false }) {
  const title = escapeHtml(hookTitle || 'SUBSCRIBE FOR DAILY PEACE');
  const sub = escapeHtml(hookSub || 'COMMENT BELOW & SUBSCRIBE');
  const padBottom = isShort ? '320px' : '90px';
  const titleSize = isShort ? '44px' : '46px';
  const subSize = isShort ? '24px' : '24px';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px; height: ${height}px;
    background: transparent; overflow: hidden;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .wrap {
    width: 100%; height: 100%;
    display: flex; align-items: flex-end; justify-content: center;
    padding: 0 64px ${padBottom};
  }
  .card {
    max-width: 920px;
    background: rgba(6, 10, 22, 0.72);
    border: 1.5px solid rgba(255, 255, 255, 0.24);
    border-radius: 26px;
    padding: 24px 40px;
    text-align: center;
    box-shadow: 0 20px 54px rgba(0, 0, 0, 0.62);
  }
  .pill {
    display: inline-block;
    padding: 6px 18px;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.22);
    border: 1.5px solid rgba(253, 224, 71, 0.45);
    color: #fde68a;
    font-size: 18px;
    font-weight: 800;
    letter-spacing: 0.14em;
    margin-bottom: 12px;
  }
  .title {
    color: #f8fafc;
    font-size: ${titleSize};
    font-weight: 800;
    letter-spacing: 0.03em;
    line-height: 1.14;
  }
  .sub {
    margin-top: 8px;
    color: ${accent || '#7dd3fc'};
    font-size: ${subSize};
    font-weight: 700;
    letter-spacing: 0.1em;
  }
  .act-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-top: 16px;
  }
  .act-btn {
    padding: 8px 18px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.72);
    border: 1.5px solid rgba(255, 255, 255, 0.34);
    color: #f8fafc;
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.08em;
  }
  .act-btn-sub {
    background: rgba(251, 191, 36, 0.25);
    border-color: rgba(253, 224, 71, 0.62);
    color: #fde68a;
  }
  .gentle-footer {
    margin-top: 12px;
    color: rgba(255, 250, 240, 0.80);
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="pill">STAY CLOSE · QUIET HEART HEALING</div>
      <div class="title">${title}</div>
      <div class="sub">${sub}</div>
      <div class="act-row">
        <span class="act-btn">LIKE</span>
        <span class="act-btn">COMMENT</span>
        <span class="act-btn">SHARE</span>
        <span class="act-btn act-btn-sub">SUBSCRIBE</span>
      </div>
      <div class="gentle-footer">Like to save · Comment a heart · Share with a friend · Subscribe for tomorrow</div>
    </div>
  </div>
</body>
</html>`;
}

function buildScenicPlateHtml({ width, height, palette, variantIndex, audioMood }) {
  const sunX = [0.68, 0.34, 0.50][variantIndex % 3];
  const sunY = palette.mode === 'yoga' ? [0.56, 0.52, 0.58][variantIndex % 3] : [0.22, 0.26, 0.20][variantIndex % 3];
  const shift = variantIndex * 95;
  const showRain = Boolean(palette.rainLines || (palette.mode === 'study' && audioMood === 'rain-piano'));

  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>*{margin:0;padding:0;} html,body{width:${width}px;height:${height}px;overflow:hidden;background:#050816;}</style></head>
<body>
<canvas id="c" width="${width}" height="${height}"></canvas>
<script>
const c = document.getElementById('c');
const ctx = c.getContext('2d');
const W = ${width}, H = ${height}, shift = ${shift};

// 1. Sky gradient
const sky = ctx.createLinearGradient(0, 0, 0, H * 0.68);
sky.addColorStop(0, '${palette.skyTop}');
sky.addColorStop(0.58, '${palette.skyMid}');
sky.addColorStop(1, '${palette.skyLow}');
ctx.fillStyle = sky;
ctx.fillRect(0, 0, W, H);

let seed = 1337 + ${variantIndex} * 97;
function rnd(){ seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

// 2. Stars (subtle for sunrise, bright for night/aurora)
const starCount = '${palette.mode}' === 'yoga' ? 45 : 165;
for (let i = 0; i < starCount; i++) {
  const x = rnd() * W;
  const y = rnd() * H * 0.52;
  const r = 0.6 + rnd() * 1.9;
  ctx.fillStyle = 'rgba(255,255,255,' + (0.18 + rnd() * 0.62).toFixed(2) + ')';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// 3. Optional Aurora Borealis curtains (Healing theme)
if (${Boolean(palette.aurora)}) {
  const bands = [
    { y0: H * 0.18, amp: H * 0.08, c1: 'rgba(16, 185, 129, 0.36)', c2: 'rgba(139, 92, 246, 0.08)', h: H * 0.30 },
    { y0: H * 0.26, amp: H * 0.06, c1: 'rgba(52, 211, 153, 0.30)', c2: 'rgba(56, 189, 248, 0.06)', h: H * 0.25 },
  ];
  for (let b = 0; b < bands.length; b++) {
    const band = bands[b];
    for (let x = 0; x < W; x += 6) {
      const wave = Math.sin((x + shift * 2 + b * 240) * 0.0045) * band.amp + Math.cos(x * 0.009) * 18;
      const topY = band.y0 + wave;
      const ag = ctx.createLinearGradient(0, topY, 0, topY + band.h);
      ag.addColorStop(0, 'rgba(0,0,0,0)');
      ag.addColorStop(0.28, band.c1);
      ag.addColorStop(0.75, band.c2);
      ag.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ag;
      ctx.fillRect(x, topY, 7, band.h);
    }
  }
}

// 4. Sun/Moon + Halo + Optional Crepuscular Sunbeams
const mx = W * ${sunX}, my = H * ${sunY};
const halo = ctx.createRadialGradient(mx, my, 10, mx, my, Math.min(W, H) * 0.48);
halo.addColorStop(0, '${palette.glow}');
halo.addColorStop(1, 'rgba(0,0,0,0)');
ctx.fillStyle = halo;
ctx.fillRect(0, 0, W, H);

if (${Boolean(palette.sunbeams)}) {
  ctx.save();
  ctx.translate(mx, my);
  for (let r = 0; r < 10; r++) {
    const ang = -0.9 + r * 0.22 + (${variantIndex} * 0.05);
    ctx.rotate(0.22);
    const rg = ctx.createLinearGradient(0, 0, 0, -Math.max(W, H) * 0.7);
    rg.addColorStop(0, 'rgba(254, 240, 138, 0.08)');
    rg.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-45, -Math.max(W, H) * 0.7);
    ctx.lineTo(45, -Math.max(W, H) * 0.7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

ctx.fillStyle = '${palette.moon}';
const orbRadius = '${palette.mode}' === 'yoga' ? Math.min(W, H) * 0.075 : Math.min(W, H) * 0.044;
ctx.beginPath(); ctx.arc(mx, my, orbRadius, 0, Math.PI * 2); ctx.fill();

// 5. Layered mountain ridges
function drawMountain(baseY, amp, freq, color, phase) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) {
    const nx = (x + shift + phase) * freq;
    const y = baseY - Math.abs(Math.sin(nx) * amp + Math.sin(nx * 2.3) * amp * 0.38);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}
const horizonY = H * 0.66;
drawMountain(horizonY, H * 0.14, 0.0032, '${palette.hillFar}', 0);
drawMountain(horizonY + H * 0.03, H * 0.10, 0.0048, '${palette.hillMid}', 180);
drawMountain(horizonY + H * 0.06, H * 0.06, 0.0065, '${palette.hillNear}', 360);

// 6. Lake water reflection
const water = ctx.createLinearGradient(0, horizonY, 0, H);
water.addColorStop(0, '${palette.waterTop}');
water.addColorStop(1, '${palette.waterBot}');
ctx.fillStyle = water;
ctx.fillRect(0, horizonY, W, H - horizonY);

for (let i = 0; i < 42; i++) {
  const ry = horizonY + 8 + i * ((H - horizonY) / 44);
  const rw = 22 + rnd() * (68 + i * 2.6);
  ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + rnd() * 0.14).toFixed(2) + ')';
  ctx.fillRect(mx - rw / 2 + (rnd() - 0.5) * 32, ry, rw, 2.5);
}

// 7. Pine silhouettes in foreground corners
function drawPine(cx, baseY, h, color) {
  ctx.fillStyle = color;
  for (let tier = 0; tier < 4; tier++) {
    const ty = baseY - h * (0.25 + tier * 0.20);
    const tw = h * (0.36 - tier * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx, ty - h * 0.28);
    ctx.lineTo(cx - tw, ty);
    ctx.lineTo(cx + tw, ty);
    ctx.closePath();
    ctx.fill();
  }
}
for (let i = 0; i < 7; i++) {
  drawPine(W * (0.04 + i * 0.045), H * 0.99, H * (0.14 + (i % 3) * 0.05), '#04070e');
  drawPine(W * (0.96 - i * 0.042), H * 0.99, H * (0.13 + ((i + 1) % 3) * 0.05), '#04070e');
}

// 8. Glowing bokeh / firefly particles
for (let i = 0; i < 48; i++) {
  const px = rnd() * W;
  const py = H * 0.25 + rnd() * H * 0.65;
  const pr = 2 + rnd() * 6.5;
  const g = ctx.createRadialGradient(px, py, 0, px, py, pr * 2.5);
  g.addColorStop(0, '${palette.particle}');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, pr * 2.5, 0, Math.PI * 2); ctx.fill();
}

// 9. Rain streaks ONLY for rain/sleep mood
if (${showRain}) {
  ctx.strokeStyle = 'rgba(200, 230, 255, 0.14)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 140; i++) {
    const rx = rnd() * W;
    const ry = rnd() * H;
    const len = 24 + rnd() * 44;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - len * 0.18, ry + len);
    ctx.stroke();
  }
}
</script>
</body>
</html>`;
}

function buildShortHookOverlayHtml({ width, height, hookText, accent }) {
  const lines = String(hookText)
    .split('\n')
    .map((l) => escapeHtml(l.trim()))
    .filter(Boolean);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    background: transparent;
    overflow: hidden;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .wrap {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    padding-top: 290px;
  }
  .card {
    max-width: 900px;
    padding: 36px 52px;
    border-radius: 28px;
    background: rgba(8, 14, 30, 0.72);
    border: 2px solid rgba(255, 255, 255, 0.24);
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    text-align: center;
  }
  .line1 {
    color: #ffffff;
    font-size: 62px;
    font-weight: 900;
    line-height: 1.15;
    text-shadow: 0 4px 14px rgba(0,0,0,0.8);
  }
  .line2 {
    margin-top: 10px;
    color: ${accent};
    font-size: 56px;
    font-weight: 800;
    line-height: 1.15;
    text-shadow: 0 4px 14px rgba(0,0,0,0.8);
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="line1">${lines[0] || 'Take a deep breath'}</div>
      ${lines[1] ? `<div class="line2">${lines[1]}</div>` : ''}
    </div>
  </div>
</body>
</html>`;
}

async function renderHtmlToPng({ browserPath, profileDir, html, outPng, width, height, transparent = false }) {
  const htmlPath = outPng.replace(/\.png$/i, '.html');
  await fs.writeFile(htmlPath, html, 'utf8');
  const linuxFlags = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
  const args = [
    '--headless=new',
    '--disable-gpu',
    ...linuxFlags,
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    ...(transparent ? ['--default-background-color=00000000'] : []),
    `--screenshot=${outPng}`,
    pathToFileURL(htmlPath).href,
  ];
  await execFileAsync(browserPath, args);
  await fs.rm(htmlPath, { force: true });
}

function buildLongIntroOverlayHtml({ width, height, hookTitle, hookSub, accent }) {
  const title = escapeHtml(hookTitle || 'RELAXING MUSIC');
  const sub = escapeHtml(hookSub || 'QUIET HEART HEALING');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    background: transparent;
    overflow: hidden;
    font-family: 'Segoe UI', system-ui, sans-serif;
  }
  .wrap {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    padding: 0 0 88px 88px;
  }
  .pill {
    padding: 24px 36px;
    border-radius: 20px;
    background: rgba(8, 14, 30, 0.72);
    border-left: 6px solid ${accent};
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);
  }
  .title {
    color: #ffffff;
    font-size: 46px;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1.1;
  }
  .sub {
    margin-top: 8px;
    color: ${accent};
    font-size: 26px;
    font-weight: 700;
    letter-spacing: 0.14em;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="pill">
      <div class="title">${title}</div>
      <div class="sub">${sub}</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Stage 3: Acquire unique visuals from local assets, Pexels/Pixabay APIs, Mixkit, or 7-theme Atmospheric Studio.
 */
export async function runStage3Visuals({
  rootDir,
  jobDir,
  seoPlan,
  visualMode = 'multi',
  clipsOverride = null,
  excludeVideoKeys = new Set(),
}) {
  console.log(`\n[Stage 3] Acquiring and rendering visuals (mode=${visualMode})...`);
  const { format, durationSeconds, creative } = seoPlan;
  const width = format === 'short' ? 1080 : 1920;
  const height = format === 'short' ? 1920 : 1080;
  const orientation = format === 'short' ? 'portrait' : 'landscape';

  const targetClips =
    visualMode === 'seamless-single'
      ? 1
      : clipsOverride && Number(clipsOverride) >= 1
      ? Number(clipsOverride)
      : format === 'short'
      ? 3
      : 5;

  const visualDir = path.join(jobDir, 'visuals');
  const videoCacheDir = path.join(rootDir, 'assets', 'cache', 'videos', creative.topicFolder || 'nature');
  await fs.mkdir(visualDir, { recursive: true });
  await fs.mkdir(videoCacheDir, { recursive: true });

  const items = [];
  const usedSources = new Set();
  const jobSeenKeys = new Set();
  const combinedExclude = new Set(excludeVideoKeys);

  const addUnique = (candidates) => {
    for (const c of candidates) {
      if (items.length >= targetClips) break;
      const assetKey = extractAssetKey(c);
      if (!assetKey || jobSeenKeys.has(assetKey)) continue;
      jobSeenKeys.add(assetKey);
      combinedExclude.add(assetKey);
      items.push({ ...c, assetKey });
      usedSources.add(String(c.source || 'stock').replace(/-cache.*$/, ''));
    }
  };

  // Priority 1: Topic-specific or root local original videos in assets/videos/<topic>/
  const localVideos = await findLocalAssets(rootDir, 'videos', creative.topicFolder, ['.mp4', '.mov', '.mkv']);
  if (localVideos.length) {
    const freshLocal = localVideos.filter((p) => !combinedExclude.has(extractAssetKey(p)));
    const pickedLocal = freshLocal.length ? freshLocal : localVideos;
    addUnique(pickedLocal.map((p) => ({ kind: 'video', path: p, assetKey: extractAssetKey(p), source: 'assets-videos' })));
  }

  // Priority 2: Pexels free stock API (maxPerQuery: 1 on pass 1 so every Short gets scenes from distinct queries)
  if (items.length < targetClips) {
    const pexelsClips = await downloadPexelsClips({
      queries: creative.visualQueries,
      orientation,
      cacheDir: videoCacheDir,
      maxClips: targetClips - items.length,
      maxPerQuery: 1,
      excludeKeys: combinedExclude,
    });
    addUnique(pexelsClips.map((c) => ({ kind: 'video', ...c })));
  }

  // Priority 3: Pixabay free stock API (maxPerQuery: 1 for variety)
  if (items.length < targetClips) {
    const pixabayClips = await downloadPixabayClips({
      queries: creative.visualQueries,
      cacheDir: videoCacheDir,
      maxClips: targetClips - items.length,
      maxPerQuery: 1,
      excludeKeys: combinedExclude,
    });
    addUnique(pixabayClips.map((c) => ({ kind: 'video', ...c })));
  }

  // Priority 4: Free real 1080p HD stock videos from Mixkit (zero API key required!)
  if (items.length < targetClips) {
    const mixkitClips = await fetchMixkitVideos({
      rootDir,
      topicFolder: creative.topicFolder,
      maxClips: targetClips - items.length,
      excludeKeys: combinedExclude,
    });
    addUnique(mixkitClips);
  }

  // Second-pass broad real stock queries (maxPerQuery: 2 to guarantee full multi-scene diversity)
  if (items.length < targetClips) {
    const broadPexels = await downloadPexelsClips({
      queries: UNIVERSAL_FALLBACK_QUERIES,
      orientation,
      cacheDir: videoCacheDir,
      maxClips: targetClips - items.length,
      maxPerQuery: 2,
      excludeKeys: combinedExclude,
    });
    addUnique(broadPexels.map((c) => ({ kind: 'video', ...c })));
  }
  if (items.length < targetClips) {
    const broadPixabay = await downloadPixabayClips({
      queries: UNIVERSAL_FALLBACK_QUERIES,
      cacheDir: videoCacheDir,
      maxClips: targetClips - items.length,
      maxPerQuery: 2,
      excludeKeys: combinedExclude,
    });
    addUnique(broadPixabay.map((c) => ({ kind: 'video', ...c })));
  }
  if (items.length < targetClips && creative.topicFolder !== 'nature') {
    const broadMixkit = await fetchMixkitVideos({
      rootDir,
      topicFolder: 'nature',
      maxClips: targetClips - items.length,
      excludeKeys: combinedExclude,
    });
    addUnique(broadMixkit);
  }

  // Priority 5: Local photos if zero videos acquired across all providers
  if (!items.length) {
    const localPhotos = await findLocalAssets(rootDir, 'photos', creative.topicFolder, ['.jpg', '.jpeg', '.png']);
    if (localPhotos.length) {
      addUnique(
        localPhotos.map((p) => ({ kind: 'image', path: p, assetKey: extractAssetKey(p), source: 'assets-photos' }))
      );
    }
  }

  const browserPath = findBrowser();
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-vis-prof-'));
  const palette = PALETTES[creative.theme] || PALETTES['sleep-glow'];

  try {
    // Refuse synthetic cartoon fallback by default; real stock video is mandatory
    if (!items.length) {
      if (process.env.ALLOW_SYNTHETIC_VISUALS !== 'true') {
        throw new Error(
          'Stage 3 aborted: failed to acquire real stock video clips from Pexels, Pixabay, or Mixkit (refusing synthetic cartoon fallback)'
        );
      }
      usedSources.add(`atmospheric-studio(${creative.theme})`);
      const plateCount = visualMode === 'seamless-single' ? 1 : Math.min(3, targetClips);
      for (let i = 0; i < plateCount; i++) {
        const platePath = path.join(visualDir, `scene-${i + 1}.png`);
        const html = buildScenicPlateHtml({
          width,
          height,
          palette,
          variantIndex: i,
          audioMood: creative.audioMood,
        });
        await renderHtmlToPng({ browserPath, profileDir, html, outPng: platePath, width, height });
        items.push({
          kind: 'image',
          path: platePath,
          assetKey: `studio-${creative.theme}-${i + 1}`,
          source: 'atmospheric-studio',
          variant: i + 1,
        });
      }
    }

    // Optional Short hook overlay PNG (transparent background)
    let hookOverlayPath = null;
    if (format === 'short' && creative.shortHookText) {
      hookOverlayPath = path.join(visualDir, 'hook-overlay.png');
      const hookHtml = buildShortHookOverlayHtml({
        width,
        height,
        hookText: creative.shortHookText,
        accent: palette.warmAccent,
      });
      await renderHtmlToPng({
        browserPath,
        profileDir,
        html: hookHtml,
        outPng: hookOverlayPath,
        width,
        height,
        transparent: true,
      });
    }

    // Optional Long-Form opening lower-third title card PNG (fades out after first 4.5s)
    let introOverlayPath = null;
    if (format === 'long' && durationSeconds >= 20) {
      introOverlayPath = path.join(visualDir, 'intro-overlay.png');
      const introHtml = buildLongIntroOverlayHtml({
        width,
        height,
        hookTitle: creative.thumbnailHook,
        hookSub: creative.thumbnailSub,
        accent: palette.warmAccent,
      });
      await renderHtmlToPng({
        browserPath,
        profileDir,
        html: introHtml,
        outPng: introOverlayPath,
        width,
        height,
        transparent: true,
      });
    }

    // Unique closing Subscribe + engagement card overlay PNG
    let outroOverlayPath = null;
    if (durationSeconds >= 18 && (format === 'long' || seoPlan.voiceMode !== 'guided')) {
      outroOverlayPath = path.join(visualDir, 'outro-overlay.png');
      const outroHtml = buildOutroOverlayHtml({
        width,
        height,
        hookTitle: creative.outroHookTitle,
        hookSub: creative.outroHookSub,
        accent: palette.warmAccent,
        isShort: format === 'short',
      });
      await renderHtmlToPng({
        browserPath,
        profileDir,
        html: outroHtml,
        outPng: outroOverlayPath,
        width,
        height,
        transparent: true,
      });
    }

    const sourceType = [...usedSources].join('+') || 'mixkit';
    const visuals = {
      sourceType,
      visualMode,
      targetClips,
      width,
      height,
      items,
      hookOverlayPath,
      introOverlayPath,
      outroOverlayPath,
      generatedAtUtc: new Date().toISOString(),
    };

    const outPath = path.join(jobDir, '03-visuals.json');
    await fs.writeFile(outPath, JSON.stringify(visuals, null, 2) + '\n', 'utf8');
    console.log(`[Stage 3] Visuals ready (${sourceType}): ${items.length}/${targetClips} unique clip/plate(s) at ${width}x${height}`);
    return visuals;
  } finally {
    await fs.rm(profileDir, { recursive: true, force: true });
  }
}
