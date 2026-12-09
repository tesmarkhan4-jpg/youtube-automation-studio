import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

const THUMB_DIR = path.join(import.meta.dirname, 'thumbnails');
const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const THEMES = {
  'sleep-glow': {
    filter: 'brightness(0.86) contrast(1.12) saturate(1.15)',
    overlay:
      'linear-gradient(96deg, rgba(6,12,34,0.92) 0%, rgba(10,18,46,0.72) 45%, rgba(6,12,34,0.16) 100%), radial-gradient(circle at 80% 25%, rgba(56,189,248,0.14), transparent 55%)',
    accent: '#7dd3fc',
    badgeBg: 'rgba(14, 165, 233, 0.25)',
    badgeBorder: 'rgba(125, 211, 252, 0.72)',
    badgeText: '#e0f2fe',
    subColor: '#bae6fd',
    fontFamily: "'Segoe UI', 'Arial Black', system-ui, sans-serif",
  },
  'nature-4k': {
    filter: 'brightness(0.95) contrast(1.16) saturate(1.28)',
    overlay:
      'linear-gradient(92deg, rgba(5,20,14,0.88) 0%, rgba(7,28,20,0.58) 44%, rgba(0,0,0,0.10) 100%), linear-gradient(0deg, rgba(0,0,0,0.55) 0%, transparent 40%)',
    accent: '#fbbf24',
    badgeBg: 'rgba(245, 158, 11, 0.92)',
    badgeBorder: 'rgba(253, 224, 71, 0.9)',
    badgeText: '#111827',
    subColor: '#fde68a',
    fontFamily: "'Segoe UI', Impact, system-ui, sans-serif",
  },
  'study-focus': {
    filter: 'brightness(0.90) contrast(1.14) saturate(1.18)',
    overlay:
      'linear-gradient(95deg, rgba(18,13,8,0.92) 0%, rgba(28,20,12,0.68) 46%, rgba(12,10,8,0.12) 100%)',
    accent: '#f59e0b',
    badgeBg: 'rgba(245, 158, 11, 0.22)',
    badgeBorder: 'rgba(251, 191, 36, 0.78)',
    badgeText: '#fef3c7',
    subColor: '#fcd34d',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  'meditation-zen': {
    filter: 'brightness(0.88) contrast(1.12) saturate(1.16)',
    overlay:
      'linear-gradient(94deg, rgba(18,12,28,0.90) 0%, rgba(24,16,38,0.62) 48%, rgba(10,8,16,0.14) 100%), radial-gradient(circle at 75% 40%, rgba(251,191,36,0.12), transparent 52%)',
    accent: '#fbbf24',
    badgeBg: 'rgba(251, 191, 36, 0.20)',
    badgeBorder: 'rgba(252, 211, 77, 0.72)',
    badgeText: '#fef9c3',
    subColor: '#fde68a',
    fontFamily: "Georgia, 'Times New Roman', serif",
  },
  'winter-cozy': {
    filter: 'brightness(0.92) contrast(1.14) saturate(1.14)',
    overlay:
      'linear-gradient(95deg, rgba(10,20,38,0.90) 0%, rgba(16,30,52,0.64) 45%, rgba(10,18,34,0.12) 100%)',
    accent: '#93c5fd',
    badgeBg: 'rgba(59, 130, 246, 0.28)',
    badgeBorder: 'rgba(147, 197, 253, 0.78)',
    badgeText: '#eff6ff',
    subColor: '#bfdbfe',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  'ocean-serenity': {
    filter: 'brightness(0.92) contrast(1.15) saturate(1.22)',
    overlay:
      'linear-gradient(95deg, rgba(4,24,36,0.90) 0%, rgba(6,36,52,0.64) 46%, rgba(4,20,32,0.12) 100%)',
    accent: '#2dd4bf',
    badgeBg: 'rgba(20, 184, 166, 0.26)',
    badgeBorder: 'rgba(94, 234, 212, 0.78)',
    badgeText: '#ccfbf1',
    subColor: '#99f6e4',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  'yoga-sunrise': {
    filter: 'brightness(0.96) contrast(1.14) saturate(1.24)',
    overlay:
      'linear-gradient(95deg, rgba(32,14,10,0.88) 0%, rgba(48,22,12,0.58) 46%, rgba(16,8,6,0.10) 100%), radial-gradient(circle at 78% 28%, rgba(251,191,36,0.18), transparent 55%)',
    accent: '#fbbf24',
    badgeBg: 'rgba(245, 158, 11, 0.28)',
    badgeBorder: 'rgba(253, 224, 71, 0.82)',
    badgeText: '#fef3c7',
    subColor: '#fde68a',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  'healing-aurora': {
    filter: 'brightness(0.92) contrast(1.15) saturate(1.22)',
    overlay:
      'linear-gradient(95deg, rgba(6,18,28,0.90) 0%, rgba(10,28,40,0.62) 46%, rgba(4,12,20,0.12) 100%), radial-gradient(circle at 76% 30%, rgba(52,211,153,0.18), transparent 55%)',
    accent: '#34d399',
    badgeBg: 'rgba(16, 185, 129, 0.24)',
    badgeBorder: 'rgba(110, 231, 183, 0.80)',
    badgeText: '#d1fae5',
    subColor: '#a7f3d0',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
};

const ALL_22_SPECS = [
  { id: 'Y2JsmJBje-M', theme: 'nature-4k', hook: 'HEALING NATURE', sub: 'PURE 4K CALM', badge: '8 MIN 4K MIX' },
  { id: 'PVKWwF-c-kc', theme: 'sleep-glow', hook: 'FALL ASLEEP FAST', sub: 'STRESS MELTS AWAY', badge: '16 MIN SLEEP' },
  { id: 'YBKDxS8e0iA', theme: 'study-focus', hook: 'MORNING RESET', sub: 'PEACEFUL START', badge: 'CALM WALK MIX' },
  { id: 'W_sQDa4P3nQ', theme: 'winter-cozy', hook: 'WINTER PEACE', sub: 'SOFT SNOWFALL PIANO', badge: 'STUDY & SLEEP' },
  { id: 'DiFatc4QRXs', theme: 'nature-4k', hook: 'STOP & BREATHE', sub: 'PURE NATURE SOUNDS', badge: 'ULTRA 4K HD' },
  { id: 'fTS7_A8zsF4', theme: 'nature-4k', hook: 'EXOTIC BIRDS', sub: 'RELAXING WILDLIFE', badge: '4K ULTRA HD' },
  { id: 'HhYh3aOJQ9E', theme: 'sleep-glow', hook: 'QUIET YOUR MIND', sub: 'DEEP SLEEP MEDITATION', badge: 'NIGHT CALM' },
  { id: '4YbYWNQFCgo', theme: 'meditation-zen', hook: 'BE PRESENT', sub: 'MINDFULNESS RESET', badge: '10 MIN CALM' },
  { id: '7m1o-_DmWQE', theme: 'meditation-zen', hook: 'BREATHE & FLOW', sub: 'PEACEFUL YOGA MUSIC', badge: 'STRESS RELIEF' },
  { id: 'kJOBWX4TPnw', theme: 'study-focus', hook: 'SOOTHING CALM', sub: 'PURE INSTRUMENTAL', badge: '10 MIN RELAX' },
  { id: 'Ra6A_qf0GWY', theme: 'nature-4k', hook: 'WILD BEAUTY', sub: 'BIRDS & NATURE', badge: '4K RELAXATION' },
  { id: 'GhdRoDS-i1Q', theme: 'nature-4k', hook: 'SCENIC WILDLIFE', sub: 'CALM INSTRUMENTAL', badge: 'HD NATURE' },
  { id: 'DgHyeVfdcuA', theme: 'meditation-zen', hook: 'INNER PEACE', sub: 'RELAX MIND & BODY', badge: '5 MIN RESET' },
  { id: 'r8ttewRx4Rc', theme: 'nature-4k', hook: 'INSTANT CALM', sub: 'SATISFYING NATURE', badge: 'STRESS RELIEF' },
  { id: 'VwDKCHABP4s', theme: 'study-focus', hook: 'DEEP FOCUS', sub: 'STUDY & CONCENTRATE', badge: 'NO LYRICS' },
  { id: 'Wawkdxm6cwY', theme: 'meditation-zen', hook: 'AUTUMN ESCAPE', sub: 'SOOTHING MEDITATION', badge: '13 MIN CALM' },
  { id: '66IcEmHl0ak', theme: 'ocean-serenity', hook: 'OCEAN SLEEP', sub: 'WAVES & SOFT PIANO', badge: 'STRESS RELIEF' },
  { id: 'ee3bJI8jdp8', theme: 'sleep-glow', hook: 'SLEEP DEEPLY', sub: 'CALM NIGHT SOUNDS', badge: 'PEACEFUL REST' },
  { id: 'PKJOCemW96M', theme: 'meditation-zen', hook: 'NATURE CALM', sub: 'WILDLIFE MEDITATION', badge: '7 MIN PEACE' },
  { id: 'EQvWIy_S6ZQ', theme: 'nature-4k', hook: 'SCENIC 4K FILM', sub: 'PEACEFUL LANDSCAPES', badge: '12 MIN 4K' },
  { id: '2ckZT-uQKr4', theme: 'nature-4k', hook: 'BIRDS IN 4K', sub: 'FOCUS & RELAXATION', badge: 'ULTRA HD' },
  { id: 'XmHyjEVBLDk', theme: 'sleep-glow', hook: 'PURE STILLNESS', sub: 'CALM NATURE SLEEP', badge: '5 MIN CALM' },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (fsSync.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge binary for headless rendering.');
}

async function loadBackgroundDataUri(spec) {
  if (spec.bg) {
    if (/^https?:\/\//i.test(spec.bg)) {
      const res = await fetch(spec.bg);
      if (!res.ok) throw new Error(`Failed fetching --bg URL: HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const mime = res.headers.get('content-type') || 'image/jpeg';
      return { dataUri: `data:${mime};base64,${buf.toString('base64')}`, needsLetterboxCrop: false, source: spec.bg };
    }
    const buf = await fs.readFile(path.resolve(spec.bg));
    const ext = path.extname(spec.bg).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    return { dataUri: `data:${mime};base64,${buf.toString('base64')}`, needsLetterboxCrop: false, source: spec.bg };
  }

  const variants = [
    { name: 'maxres2.jpg', needsCrop: false },
    { name: 'maxres3.jpg', needsCrop: false },
    { name: 'maxres1.jpg', needsCrop: false },
    { name: 'sd2.jpg', needsCrop: true },
    { name: 'sd3.jpg', needsCrop: true },
    { name: 'hq2.jpg', needsCrop: true },
    { name: 'hq3.jpg', needsCrop: true },
  ];

  for (const v of variants) {
    const url = `https://i.ytimg.com/vi/${encodeURIComponent(spec.id)}/${v.name}`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2500) continue;
    return {
      dataUri: `data:image/jpeg;base64,${buf.toString('base64')}`,
      needsLetterboxCrop: v.needsCrop,
      source: v.name,
    };
  }
  throw new Error(`Could not fetch any YouTube frame for video ${spec.id}`);
}

function buildHtml({ spec, bgInfo }) {
  const theme = THEMES[spec.theme] || THEMES['nature-4k'];
  const words = spec.hook.trim().split(/\s+/);
  let hookHtml;
  if (words.length >= 3) {
    const splitAt = Math.ceil(words.length / 2);
    hookHtml = `${escapeHtml(words.slice(0, splitAt).join(' '))}<br><span class="accent">${escapeHtml(
      words.slice(splitAt).join(' ')
    )}</span>`;
  } else if (words.length === 2) {
    hookHtml = `${escapeHtml(words[0])}<br><span class="accent">${escapeHtml(words[1])}</span>`;
  } else {
    hookHtml = `<span class="accent">${escapeHtml(spec.hook)}</span>`;
  }

  const imgTransform = spec.bg ? 'scale(1.03)' : 'scale(1.42)';

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px;
    height: 720px;
    overflow: hidden;
    background: #060911;
    font-family: ${theme.fontFamily};
  }
  .canvas {
    position: relative;
    width: 1280px;
    height: 720px;
    overflow: hidden;
  }
  .bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center center;
    transform: ${imgTransform};
    filter: ${theme.filter};
  }
  .overlay {
    position: absolute;
    inset: 0;
    background: ${theme.overlay};
  }
  .frame-border {
    position: absolute;
    inset: 18px;
    border: 1px solid rgba(255,255,255,0.14);
    border-radius: 16px;
    pointer-events: none;
  }
  .content {
    position: relative;
    z-index: 2;
    height: 100%;
    width: 780px;
    padding: 64px 56px 64px 68px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 10px 22px;
    border-radius: 999px;
    background: ${theme.badgeBg};
    border: 2px solid ${theme.badgeBorder};
    color: ${theme.badgeText};
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 24px;
    font-weight: 800;
    letter-spacing: 2.4px;
    text-transform: uppercase;
    margin-bottom: 26px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  }
  .hook {
    color: #ffffff;
    font-size: 98px;
    font-weight: 900;
    line-height: 0.96;
    letter-spacing: -1.5px;
    text-transform: uppercase;
    text-shadow: 0 8px 28px rgba(0,0,0,0.85), 0 2px 6px rgba(0,0,0,0.9);
    margin-bottom: 22px;
  }
  .hook .accent {
    color: ${theme.accent};
  }
  .rule {
    width: 112px;
    height: 6px;
    border-radius: 999px;
    background: ${theme.accent};
    margin-bottom: 20px;
    box-shadow: 0 4px 16px rgba(0,0,0,0.5);
  }
  .sub {
    color: ${theme.subColor};
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 32px;
    font-weight: 700;
    letter-spacing: 3.2px;
    text-transform: uppercase;
    text-shadow: 0 4px 16px rgba(0,0,0,0.9);
  }
  .brand {
    position: absolute;
    left: 68px;
    bottom: 42px;
    z-index: 2;
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: rgba(255,255,255,0.72);
    text-shadow: 0 2px 8px rgba(0,0,0,0.85);
  }
</style>
</head>
<body>
  <div class="canvas">
    <img class="bg" src="${bgInfo.dataUri}" alt="" />
    <div class="overlay"></div>
    <div class="frame-border"></div>
    <div class="content">
      <div class="badge">${escapeHtml(spec.badge)}</div>
      <h1 class="hook">${hookHtml}</h1>
      <div class="rule"></div>
      <div class="sub">${escapeHtml(spec.sub)}</div>
    </div>
    <div class="brand">RANDOM STARS • 4K RELAXATION</div>
  </div>
</body>
</html>`;
}

async function convertPngsToJpeg(pairs) {
  if (!pairs.length) return;
  const manifestJson = JSON.stringify(pairs);
  const psScript = `
Add-Type -AssemblyName System.Drawing
$pairs = '${manifestJson.replace(/'/g, "''")}' | ConvertFrom-Json
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$encParam = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]92)
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = $encParam

foreach ($p in $pairs) {
  $img = [System.Drawing.Image]::FromFile($p.png)
  try {
    $bmp = New-Object System.Drawing.Bitmap(1280, 720)
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.DrawImage($img, 0, 0, 1280, 720)
      } finally {
        $g.Dispose()
      }
      $bmp.Save($p.jpg, $jpegCodec, $encParams)
    } finally {
      $bmp.Dispose()
    }
  } finally {
    $img.Dispose()
  }
}
`;
  const tmpPs = path.join(os.tmpdir(), `convert-thumbs-${Date.now()}.ps1`);
  await fs.writeFile(tmpPs, psScript, 'utf8');
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs]);
  } finally {
    await fs.rm(tmpPs, { force: true });
  }
}

function parseArgs(argv) {
  const args = { all: false, single: false, overwrite: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') args.all = true;
    else if (a === '--single') args.single = true;
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--id') args.id = argv[++i];
    else if (a === '--hook') args.hook = argv[++i];
    else if (a === '--sub') args.sub = argv[++i];
    else if (a === '--badge') args.badge = argv[++i];
    else if (a === '--theme') args.theme = argv[++i];
    else if (a === '--bg') args.bg = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.all && !args.single) {
    console.error(
      'Usage:\n  node generate-thumbnails.mjs --all [--overwrite]\n  node generate-thumbnails.mjs --single --id <videoId> --hook "<text>" --sub "<text>" --badge "<text>" --theme <theme> [--bg <pathOrUrl>]'
    );
    process.exit(1);
  }

  let specs = [];
  if (args.single) {
    if (!args.id || !args.hook) {
      throw new Error('--single requires --id and --hook');
    }
    specs = [
      {
        id: args.id,
        hook: args.hook,
        sub: args.sub || 'RELAX & UNWIND',
        badge: args.badge || '4K RELAXATION',
        theme: args.theme || 'nature-4k',
        bg: args.bg || null,
      },
    ];
  } else {
    specs = ALL_22_SPECS;
  }

  const browserPath = findBrowser();
  await fs.mkdir(THUMB_DIR, { recursive: true });

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-thumbs-'));
  const profileDir = path.join(workDir, 'profile');
  const conversionPairs = [];

  try {
    for (const spec of specs) {
      const outJpg = path.join(THUMB_DIR, `${spec.id}.jpg`);
      if (args.all && !args.overwrite && fsSync.existsSync(outJpg)) {
        console.log(`SKIP ${spec.id}.jpg (already exists)`);
        continue;
      }

      const bgInfo = await loadBackgroundDataUri(spec);
      const html = buildHtml({ spec, bgInfo });
      const htmlPath = path.join(workDir, `${spec.id}.html`);
      const pngPath = path.join(workDir, `${spec.id}.png`);
      await fs.writeFile(htmlPath, html, 'utf8');

      await execFileAsync(browserPath, [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${profileDir}`,
        '--window-size=1280,720',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--screenshot=${pngPath}`,
        pathToFileURL(htmlPath).href,
      ]);

      conversionPairs.push({ png: pngPath, jpg: outJpg, id: spec.id, source: bgInfo.source, theme: spec.theme });
    }

    await convertPngsToJpeg(conversionPairs);

    for (const item of conversionPairs) {
      const stat = await fs.stat(item.jpg);
      const kb = (stat.size / 1024).toFixed(1);
      console.log(`GENERATED ${item.id}.jpg (${kb} KB, theme=${item.theme}, bg=${item.source})`);
    }
    console.log(`Done. Generated ${conversionPairs.length} thumbnail(s) in ${THUMB_DIR}`);
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`Thumbnail generation failed: ${err.message}`);
  process.exit(1);
});
