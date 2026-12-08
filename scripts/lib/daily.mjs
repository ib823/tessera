/**
 * FORA Daily: the rules for one day's set of checks, src/data/daily/YYYY-MM-DD.json.
 *
 * One module so the validator (scripts/validate-daily.mjs), its tests and the
 * scheduled run's own pre-flight all apply the same rules. Field reference and
 * workflow: docs/daily.md. The scheduled prompt: engine/templates/daily-prompt.md.
 *
 * Daily checks publish without the four-stage issue review, so the rules that
 * are warnings for issues (em dashes, length) are errors here: a set that
 * fails does not merge, and the run fixes it before opening its pull request.
 */
import { STEALTH_TERMS } from './stealth-terms.mjs';

export const DAILY_TYPES = ['fact', 'number', 'claim'];
export const VERDICTS = ['holds', 'partly holds', 'does not hold', 'unproven'];
export const EVIDENCE = ['strong', 'moderate', 'limited'];
// Same list as scripts/validate-issues.mjs, so daily checks share issue topics.
export const VALID_LENSES = [
  'Legal', 'Rights', 'Economic', 'Governance', 'Technology',
  'Social', 'Political', 'Health', 'Environmental', 'Regional',
  'Historical', 'Critical', 'Theological', 'Security',
];

export const MIN_CARDS = 3;
export const TARGET_CARDS = 5;
export const MAX_CARDS = 5;

// Characters. Reading budget: five cards in about 90 seconds on a phone.
export const LIMITS = {
  place: [2, 40],
  headline: [10, 110],
  body: [20, 360],
  figure: [1, 32],
  trend: [5, 90],
  reason: [10, 160],
  counterpoint: [10, 240],
  angle: [10, 160],
  cardText: [0, 520],
  sourceTitle: [3, 200],
  publisher: [2, 120],
};

// Not primary sources, and not citable on FORA (CLAUDE.md, Accuracy Standard).
// github.com is also a stealth term in the built site.
export const BANNED_SOURCE_HOSTS = [
  'wikipedia.org', 'wikimedia.org', 'wikidata.org', 'wikiwand.com', 'fandom.com',
  'reddit.com', 'quora.com', 'medium.com', 'substack.com', 'blogspot.com', 'wordpress.com', 'tumblr.com',
  'facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'threads.net', 'youtube.com', 'youtu.be',
  'github.com', 'chatgpt.com', 'openai.com', 'perplexity.ai', 'claude.ai', 'gemini.google.com',
];

// Hold rule: a set touching race, religion or royalty, or naming a living
// person by title, never merges on its own. The scheduled run sees exit code 3
// from `validate-daily.mjs --hold-check` and leaves the pull request for the
// editor. Deliberately broad: a false hold costs one tap, a missed one costs trust.
export const HOLD_PATTERNS = [
  { reason: 'religion', regex: /\b(Islam\w*|Muslims?|Christian\w*|Hindu\w*|Buddhis\w*|Sikh\w*|Tao\w*|church\w*|mosques?|masjid|surau|temples?|gurdwara|JAKIM|JAIS|syariah|shariah|sharia|fatwas?|halal|haram|zakat|Tabung Haji|religio\w*|apostas\w*|murtad|kafir)\b/i },
  { reason: 'race', regex: /\b(Bumiputera|bumiputra|Malays|Malay(?!sia)\w*|Chinese|Indians?|Orang Asli|Kadazan\w*|Dusun|Iban|Bidayuh|Murut|Bajau|ethnic\w*|race|races|racial\w*|racis\w*|kaum)\b/i },
  { reason: 'royalty', regex: /\b(Sultans?|Sultanah|Agong|Yang di-Pertuan|Yang Dipertuan|Raja|Tengku|Tunku|royal\w*|monarch\w*|Istana|daulat|Conference of Rulers|Majlis Raja-Raja|regent)\b/i },
  { reason: 'named person', regex: /\b(Datuk|Dato'?|Datin|Tan Sri|Puan Sri|Toh Puan|Tun|YB|YAB|Yang Berhormat)\b/ },
];

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const isoDateTime = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;

/** Today's date in Malaysia (UTC+8), as YYYY-MM-DD. */
export function malaysiaToday(now = new Date()) {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

function validDay(value) {
  if (typeof value !== 'string' || !isoDate.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** The day a timestamp falls on in Malaysia. */
export function malaysiaDay(value) {
  if (isoDate.test(value)) return value;
  return malaysiaToday(new Date(value));
}

/** Reader-facing text of a card, for the language and hold checks. */
export function cardText(card) {
  return [card.place, card.headline, card.body, card.figure, card.trend, ...(Array.isArray(card.reasons) ? card.reasons : []), card.counterpoint, card.angle]
    .filter((value) => typeof value === 'string')
    .join('\n');
}

export function setText(set) {
  return (Array.isArray(set.cards) ? set.cards : []).map(cardText).join('\n');
}

/** Reasons this set must wait for the editor; empty when it may merge on its own. */
export function holdReasons(set) {
  const text = [setText(set), ...(Array.isArray(set.cards) ? set.cards : []).flatMap((card) => (card.sources ?? []).map((source) => source.title ?? ''))].join('\n');
  const reasons = [];
  for (const { reason, regex } of HOLD_PATTERNS) {
    const match = text.match(regex);
    if (match) reasons.push(`${reason} ("${match[0]}")`);
  }
  return reasons;
}

function hostOf(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Validate one set. `context` carries what a single file cannot know:
 * the file name, the published issue ids, earlier headlines and today's date.
 * Returns { errors, warnings } as arrays of strings.
 */
export function validateDailySet(set, context = {}) {
  const errors = [];
  const warnings = [];
  const { fileName, publishedIssueIds = new Set(), earlierHeadlines = new Map(), today = malaysiaToday() } = context;
  const err = (where, message) => errors.push(`${where}: ${message}`);
  const warn = (where, message) => warnings.push(`${where}: ${message}`);
  const text = (where, value, [min, max], required = true) => {
    if (value === undefined || value === null || value === '') {
      if (required) err(where, 'required');
      return;
    }
    if (typeof value !== 'string') return err(where, 'must be text');
    if (value !== value.trim()) err(where, 'leading or trailing space');
    if (value.length < min || value.length > max) err(where, `${value.length} characters; allowed ${min} to ${max}`);
  };

  if (!set || typeof set !== 'object' || Array.isArray(set)) return { errors: ['file: not a JSON object'], warnings };

  const allowedTop = new Set(['date', 'published', 'publishedAt', 'modifiedAt', 'cards', 'changes']);
  for (const key of Object.keys(set)) if (!allowedTop.has(key)) err(key, 'unknown field');

  if (!validDay(set.date)) err('date', 'must be a real YYYY-MM-DD date');
  else {
    if (fileName && fileName !== `${set.date}.json`) err('date', `does not match the file name ${fileName}`);
    if (set.date > today) err('date', `is after today in Malaysia (${today}); sets are never published ahead`);
  }
  if (typeof set.published !== 'boolean') err('published', 'must be true or false');
  for (const field of ['publishedAt', 'modifiedAt']) {
    if (typeof set[field] !== 'string' || !isoDateTime.test(set[field]) || Number.isNaN(Date.parse(set[field]))) {
      err(field, 'must be an ISO date-time with offset, e.g. 2026-12-08T06:40:00+08:00');
    }
  }
  if (validDay(set.date) && typeof set.publishedAt === 'string' && !Number.isNaN(Date.parse(set.publishedAt)) && malaysiaDay(set.publishedAt) < set.date) {
    err('publishedAt', 'is before the set\'s own date');
  }
  if (typeof set.publishedAt === 'string' && typeof set.modifiedAt === 'string' && Date.parse(set.modifiedAt) < Date.parse(set.publishedAt)) {
    err('modifiedAt', 'is before publishedAt');
  }

  if (set.changes !== undefined) {
    if (!Array.isArray(set.changes)) err('changes', 'must be a list');
    else set.changes.forEach((change, index) => {
      const where = `changes[${index}]`;
      if (!validDay(change?.date)) err(`${where}.date`, 'must be YYYY-MM-DD');
      text(`${where}.summary`, change?.summary, [10, 240]);
      if (typeof change?.summary === 'string' && !/^(Correction|Update|Withdrawn):/.test(change.summary)) {
        err(`${where}.summary`, 'starts with "Correction:", "Update:" or "Withdrawn:"');
      }
    });
  }

  if (!Array.isArray(set.cards)) {
    err('cards', 'must be a list');
    return { errors, warnings };
  }
  if (set.cards.length < MIN_CARDS || set.cards.length > MAX_CARDS) err('cards', `${set.cards.length} cards; allowed ${MIN_CARDS} to ${MAX_CARDS}`);
  else if (set.cards.length < TARGET_CARDS) warn('cards', `${set.cards.length} cards; the target is ${TARGET_CARDS}`);

  const allowedCard = new Set(['type', 'lens', 'place', 'headline', 'body', 'figure', 'trend', 'reasons', 'verdict', 'evidence', 'counterpoint', 'angle', 'related', 'sources', 'withdrawn']);
  const headlines = new Set();
  set.cards.forEach((card, index) => {
    const where = `cards[${index}]`;
    if (!card || typeof card !== 'object' || Array.isArray(card)) return err(where, 'must be an object');
    for (const key of Object.keys(card)) if (!allowedCard.has(key)) err(`${where}.${key}`, 'unknown field');

    if (!DAILY_TYPES.includes(card.type)) err(`${where}.type`, `must be one of ${DAILY_TYPES.join(', ')}`);
    if (!VALID_LENSES.includes(card.lens)) err(`${where}.lens`, `must be one of ${VALID_LENSES.join(', ')}`);
    text(`${where}.place`, card.place, LIMITS.place);
    text(`${where}.headline`, card.headline, LIMITS.headline);
    text(`${where}.body`, card.body, LIMITS.body);
    text(`${where}.angle`, card.angle, LIMITS.angle, false);

    if (card.type === 'number') {
      text(`${where}.figure`, card.figure, LIMITS.figure);
      text(`${where}.trend`, card.trend, LIMITS.trend);
      if (card.reasons !== undefined) {
        if (!Array.isArray(card.reasons) || card.reasons.length > 2) err(`${where}.reasons`, 'a list of at most two possible reasons');
        else card.reasons.forEach((reason, r) => text(`${where}.reasons[${r}]`, reason, LIMITS.reason));
      }
    } else {
      for (const key of ['figure', 'trend', 'reasons']) if (card[key] !== undefined) err(`${where}.${key}`, 'only on number cards');
    }
    if (card.type === 'claim') {
      if (!VERDICTS.includes(card.verdict)) err(`${where}.verdict`, `must be one of ${VERDICTS.join(', ')}`);
      if (!EVIDENCE.includes(card.evidence)) err(`${where}.evidence`, `must be one of ${EVIDENCE.join(', ')}`);
      text(`${where}.counterpoint`, card.counterpoint, LIMITS.counterpoint);
      if (typeof card.headline === 'string' && /^["“'‘]|["”'’]$/.test(card.headline)) err(`${where}.headline`, 'the page adds the quotation marks; leave them out');
    } else {
      for (const key of ['verdict', 'evidence', 'counterpoint']) if (card[key] !== undefined) err(`${where}.${key}`, 'only on claim cards');
    }
    const length = cardText(card).length;
    if (length > LIMITS.cardText[1]) err(where, `${length} characters of text; the card budget is ${LIMITS.cardText[1]}`);

    if (card.related !== undefined) {
      if (!Array.isArray(card.related) || card.related.length > 2) err(`${where}.related`, 'a list of at most two issue ids');
      else card.related.forEach((id) => {
        if (!publishedIssueIds.has(id)) err(`${where}.related`, `"${id}" is not a published issue`);
      });
    }

    if (!Array.isArray(card.sources) || card.sources.length < 1 || card.sources.length > 3) {
      err(`${where}.sources`, 'one to three sources');
    } else {
      let primary = 0;
      card.sources.forEach((source, s) => {
        const at = `${where}.sources[${s}]`;
        if (!source || typeof source !== 'object') return err(at, 'must be an object');
        for (const key of Object.keys(source)) if (!['title', 'publisher', 'url', 'date', 'primary'].includes(key)) err(`${at}.${key}`, 'unknown field');
        text(`${at}.title`, source.title, LIMITS.sourceTitle);
        text(`${at}.publisher`, source.publisher, LIMITS.publisher);
        if (source.date !== undefined && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(source.date)) err(`${at}.date`, 'YYYY, YYYY-MM or YYYY-MM-DD');
        if (typeof source.primary !== 'boolean') err(`${at}.primary`, 'must be true or false');
        else if (source.primary) primary += 1;
        const host = hostOf(source.url);
        if (!host) err(`${at}.url`, 'must be an https URL');
        else if (BANNED_SOURCE_HOSTS.some((banned) => host === banned || host.endsWith(`.${banned}`))) {
          err(`${at}.url`, `${host} is not an acceptable source (CLAUDE.md, Accuracy Standard)`);
        }
      });
      if (primary === 0) err(`${where}.sources`, 'at least one source must be primary (government, regulator, court, statistics office or peer-reviewed)');
    }

    if (card.withdrawn !== undefined) {
      if (!validDay(card.withdrawn?.date)) err(`${where}.withdrawn.date`, 'must be YYYY-MM-DD');
      text(`${where}.withdrawn.reason`, card.withdrawn?.reason, [10, 240]);
    }

    if (typeof card.headline === 'string') {
      const key = card.headline.toLowerCase();
      if (headlines.has(key)) err(`${where}.headline`, 'repeats another card in this set');
      headlines.add(key);
      const earlier = earlierHeadlines.get(key);
      if (earlier) err(`${where}.headline`, `repeats the ${earlier} set`);
    }
  });

  // Language and naming: errors here, because nobody edits a set before it merges.
  const body = setText(set);
  if (body.includes('—')) err('text', 'contains an em dash; use a comma, colon, full stop or brackets');
  if (/\bT4A\b|The Fourth Angle/.test(body)) err('text', 'names us; daily cards never mention FORA, T4A or The Fourth Angle');
  for (const { term, regex } of STEALTH_TERMS) {
    regex.lastIndex = 0;
    if (regex.test(body)) err('text', `contains "${term}"`);
    regex.lastIndex = 0;
  }
  if (/\b(AI|artificial intelligence|chatbots?)\b/i.test(body)) {
    warn('text', 'mentions AI: fine as a policy or industry topic, never about how the checks are made');
  }

  return { errors, warnings };
}
