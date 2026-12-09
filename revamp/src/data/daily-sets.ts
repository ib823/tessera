/**
 * FORA Daily: published daily sets from src/data/daily/YYYY-MM-DD.json.
 *
 * Imported only by Astro pages (build time). Client components receive the
 * small DailySummary from the page instead, so a year of daily sets never
 * reaches the reader's JavaScript. Rules: scripts/lib/daily.mjs. Workflow:
 * docs/daily.md.
 */
export type DailyType = 'fact' | 'number' | 'claim';
export type DailyVerdict = 'holds' | 'partly holds' | 'does not hold' | 'unproven';
export type DailyEvidence = 'strong' | 'moderate' | 'limited';

export interface DailySource {
  title: string;
  publisher: string;
  url: string;
  date?: string;
  primary: boolean;
}

export interface DailyCard {
  type: DailyType;
  lens: string;
  place: string;
  headline: string;
  body: string;
  figure?: string;
  trend?: string;
  reasons?: string[];
  verdict?: DailyVerdict;
  evidence?: DailyEvidence;
  counterpoint?: string;
  angle?: string;
  related?: string[];
  sources: DailySource[];
  withdrawn?: { date: string; reason: string };
}

export interface DailySet {
  date: string;
  published: boolean;
  publishedAt: string;
  modifiedAt: string;
  cards: DailyCard[];
  changes?: Array<{ date: string; summary: string }>;
}

/**
 * What the homepage deck needs: the newest set's live cards, complete, so they
 * read in place (about 5 KB). `index` counts live cards only, as the reading
 * progress does; `anchor` keeps the card's slot on the set's own page.
 */
export interface DailyItem {
  index: number;
  anchor: string;
  type: DailyType;
  label: string;
  lens: string;
  place: string;
  headline: string;
  body: string;
  figure?: string;
  trend?: string;
  reasons?: string[];
  verdict?: DailyVerdict;
  evidence?: DailyEvidence;
  counterpoint?: string;
  angle?: string;
  related?: string[];
  sources: DailySource[];
}

export interface DailySummary {
  date: string;
  href: string;
  publishedAt: string;
  items: DailyItem[];
}

export const DAILY_TYPE_LABEL: Record<DailyType, string> = {
  fact: 'Fact',
  number: 'The number',
  claim: 'Claim check',
};

export const VERDICT_LABEL: Record<DailyVerdict, string> = {
  holds: 'Holds',
  'partly holds': 'Partly holds',
  'does not hold': "Doesn't hold",
  unproven: 'Unproven',
};

const files = import.meta.glob<DailySet>('./daily/*.json', { eager: true, import: 'default' });

/** Published sets, newest first. */
export const DAILY_SETS: DailySet[] = Object.values(files)
  .filter((set) => set.published === true)
  .sort((a, b) => b.date.localeCompare(a.date));

export function dailyHref(date: string): string {
  return `/daily/${date}`;
}

export function cardAnchor(index: number): string {
  return `c${index + 1}`;
}

/** Cards a reader can read: withdrawn cards keep their slot on the page only. */
export function liveCards(set: DailySet): DailyCard[] {
  return set.cards.filter((card) => !card.withdrawn);
}

export function dailySummary(set: DailySet | undefined): DailySummary | null {
  if (!set) return null;
  const items: DailyItem[] = [];
  set.cards.forEach((card, slot) => {
    if (card.withdrawn) return;
    const { withdrawn: _withdrawn, ...content } = card;
    items.push({ ...content, index: items.length, anchor: cardAnchor(slot), label: DAILY_TYPE_LABEL[card.type] });
  });
  return items.length > 0 ? { date: set.date, href: dailyHref(set.date), publishedAt: set.publishedAt, items } : null;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parts(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "Tuesday 8 December 2026" */
export function longDailyDate(date: string): string {
  const { y, m, d, weekday } = parts(date);
  return `${WEEKDAYS[weekday]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Tue 8 Dec" */
export function shortDailyDate(date: string): string {
  const { m, d, weekday } = parts(date);
  return `${WEEKDAYS[weekday].slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/** Malaysia time of a timestamp: "6:52am". */
export function malaysiaTime(iso: string): string {
  const t = new Date(Date.parse(iso) + 8 * 3_600_000);
  const h = t.getUTCHours();
  const min = String(t.getUTCMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${min}${h < 12 ? 'am' : 'pm'}`;
}

/** About 18 seconds a card, rounded to a friendly figure. */
export function readingTime(count: number): string {
  const seconds = count * 18;
  return seconds < 60 ? `about ${seconds} seconds` : `about ${Math.round(seconds / 15) * 15} seconds`;
}
