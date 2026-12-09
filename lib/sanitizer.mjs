const AI_CLICHE_REPLACEMENTS = [
  [/\bsanctuary\b/gi, 'place'],
  [/\bcrafted to\b/gi, 'made to'],
  [/\bdesigned to\b/gi, 'made to'],
  [/\bnervous system\b/gi, 'mind and body'],
  [/\bracing thoughts\b/gi, 'busy thoughts'],
  [/\bsoundscapes\b/gi, 'sounds'],
  [/\bsoundscape\b/gi, 'audio mix'],
  [/\bimmerse yourself in\b/gi, 'enjoy'],
  [/\bimmerse yourself\b/gi, 'relax'],
  [/\bserene escape\b/gi, 'quiet break'],
  [/\bunhurried\b/gi, 'steady'],
  [/\beffortless\b/gi, 'easy'],
  [/\bmelt away\b/gi, 'ease'],
  [/\bbreathtaking\b/gi, 'scenic'],
  [/\btranquil\b/gi, 'peaceful'],
  [/\btapestry\b/gi, 'mix'],
];

export const FORBIDDEN_PATTERNS = [
  { name: 'em-dash', re: /\u2014/ },
  { name: 'en-dash', re: /\u2013/ },
  { name: 'unicode-bullet', re: /\u2022/ },
  { name: 'smart-quote', re: /[\u2018\u2019\u201C\u201D]/ },
  {
    name: 'ai-cliche',
    re: /\b(sanctuary|crafted to|designed to|nervous system|racing thoughts|soundscape|soundscapes|immerse yourself|serene escape|unhurried|effortless|melt away|breathtaking|tranquil|tapestry)\b/i,
  },
];

/**
 * Normalize punctuation and remove em-dashes, en-dashes, curly quotes, fancy bullets, and AI cliches.
 */
export function sanitizeText(input) {
  if (!input) return '';
  let text = String(input)
    .replace(/\u2014/g, ' | ')
    .replace(/\u2013/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\|{2,}/g, '|')
    .replace(/\s+\|\s+\|/g, ' | ');

  for (const [re, rep] of AI_CLICHE_REPLACEMENTS) {
    text = text.replace(re, rep);
  }
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Assert zero forbidden punctuation or AI-cliche patterns remain.
 */
export function assertCleanCopy(label, text) {
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(text)) {
      const m = text.match(rule.re);
      throw new Error(`Sanitizer failed on ${label}: matched ${rule.name} ("${m?.[0]}")`);
    }
  }
}

export function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'job'
  );
}
