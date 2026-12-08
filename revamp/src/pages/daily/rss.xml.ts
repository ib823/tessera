/**
 * /daily/rss.xml: RSS 2.0 feed of FORA Daily, one item per set, newest 30.
 */
import type { APIRoute } from 'astro';
import { escapeXml } from '../../lib/rss';
import { DAILY_SETS, DAILY_TYPE_LABEL, dailyHref, liveCards, longDailyDate } from '../../data/daily-sets';

export const GET: APIRoute = ({ site }) => {
  const siteUrl = site?.origin ?? 'https://thefourthangle.pages.dev';
  const items = DAILY_SETS.slice(0, 30).map((set) => {
    const url = `${siteUrl}${dailyHref(set.date)}`;
    const lines = liveCards(set).map((card) => `${DAILY_TYPE_LABEL[card.type]}: ${card.type === 'claim' ? `“${card.headline}”` : card.headline}`);
    return `    <item>
      <title>${escapeXml(`FORA Daily, ${longDailyDate(set.date)}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(set.publishedAt).toUTCString()}</pubDate>
      <description>${escapeXml(lines.join(' · '))}</description>
    </item>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>FORA Daily</title>
    <link>${siteUrl}/daily</link>
    <atom:link href="${siteUrl}/daily/rss.xml" rel="self" type="application/rss+xml" />
    <description>Short checks on Malaysia every morning, each traced to a primary source.</description>
    <language>en-my</language>
${items.join('\n')}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
