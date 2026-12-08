# FORA Daily

Up to five short checks on Malaysia every morning. Each is a fact, a number with its trend, or a public claim tested against the record, and each is traced to a primary source. A scheduled task writes the day's set and pushes it to `main`, and the deploy workflow publishes it. Nobody approves a set before it goes live, so the rules below are enforced by a validator, not by an editor.

Daily checks are lighter than issues. They get no Opinion Shift and no quality score, no notification, and no four-stage review. The page says so in one line and links to the method at `/daily/archive#how`.

## Files

| Path | What it is |
| --- | --- |
| `src/data/daily/YYYY-MM-DD.json` | One set per day: the content. |
| `scripts/lib/daily.mjs` | The rules: fields, lengths, banned source hosts, the hold rule. |
| `scripts/validate-daily.mjs` | The validator. It runs in the build, before any page is generated. |
| `scripts/__tests__/validate-daily.test.mjs` | Tests for the rules, run in CI. |
| `engine/templates/daily-prompt.md` | The scheduled task's prompt. |
| `revamp/src/data/daily-sets.ts` | Build-time loader. Pages pass the client the newest set's live cards (`dailySummary`), never the archive. |
| `revamp/src/components/DailySetView.astro` | The page for one set. |
| `revamp/src/pages/daily/` | Four routes: `/daily` (the newest set; canonical `/daily/{date}`), `/daily/{date}`, `/daily/archive` (all sets and the method) and `/daily/rss.xml`. |
| `revamp/src/components/DailyDeck.svelte` | The newest set on the homepage, read in place as a deck of cards: swipe, drag, arrow keys or the arrow buttons. Full width above the stories up to 1100px, the right-hand column above "Latest" on wider screens. `TodayView.svelte` places it and hides a set more than two days old. |

## A set

```json
{
  "date": "2026-12-08",
  "published": true,
  "publishedAt": "2026-12-08T06:52:00+08:00",
  "modifiedAt": "2026-12-08T06:52:00+08:00",
  "cards": [
    {
      "type": "number",
      "lens": "Economic",
      "place": "Malaysia",
      "headline": "The farmed cockle harvest fell 76% between 2010 and 2025",
      "figure": "18,694 tonnes",
      "trend": "2025 · down from 78,025 tonnes in 2010",
      "body": "One or two sentences with the specific figure and its date.",
      "reasons": ["At most two explanations a source discusses."],
      "angle": "One fair question for the reader.",
      "related": ["2023"],
      "sources": [
        { "title": "Annual Fisheries Statistics 2025", "publisher": "Department of Fisheries Malaysia", "url": "https://www.dof.gov.my/...", "date": "2025", "primary": true }
      ]
    }
  ],
  "changes": [{ "date": "2026-12-09", "summary": "Correction: ..." }]
}
```

| Field | Rule |
| --- | --- |
| `cards` | 3 to 5 cards. The target is 5, and fewer than 5 is a warning. The scheduled run includes every type; the validator does not require it. |
| `type` | `fact`, `number` or `claim`. |
| `lens` | One of the issue lenses, so daily cards link to the same topic pages. |
| `place` | A state, a city or `Malaysia`; 2 to 40 characters. |
| `headline` | 10 to 110 characters. On a claim card it is the claim itself; the page adds the quotation marks. |
| `body` | 20 to 360 characters. |
| `figure`, `trend`, `reasons` | Number cards only. `reasons` has at most two items, shown as "Possible reasons, not proven". |
| `verdict`, `evidence`, `counterpoint` | Claim cards only. `verdict` is `holds`, `partly holds`, `does not hold` or `unproven`. `evidence` is `strong`, `moderate` or `limited`. `counterpoint` is shown as "But consider". |
| `angle` | Optional; up to 160 characters, shown as "Your angle". |
| `related` | Optional; at most two published issue ids. |
| `sources` | 1 to 3 per card, each an https URL. At least one must be `primary: true`. Wikipedia, forums, social media and similar hosts fail the validator. |
| `withdrawn` | Optional: `{ "date", "reason" }`. The card keeps its slot and anchor but shows only the withdrawal notice. |
| Card text | 520 characters at most, across all of a card's fields. |

The validator also fails a set that:

- has an em dash;
- names FORA, T4A or The Fourth Angle;
- contains a stealth term;
- repeats a headline from an earlier set;
- is dated after today in Malaysia.

For issues, these language rules are only warnings. Here they are errors because no editor reads a daily set before it goes live.

## The hold rule

`node scripts/validate-daily.mjs --file <set> --hold-check` exits with code 3 when a set mentions any of:

- religion;
- race or ethnicity;
- royalty;
- an honorific title that names a person (Datuk, Tan Sri, YB and so on).

The scheduled run never publishes such a set: it replaces the flagged cards and lists the dropped subjects in its commit message, so they can go through the full issue pipeline. The patterns are deliberately broad.

## Corrections and withdrawals

To correct a card:

1. Edit it in its own file.
2. Add a `changes` entry starting `Correction:`.
3. Set `modifiedAt` to now.

To withdraw a card that cannot be fixed:

1. Add `withdrawn` to the card.
2. Add a `changes` entry starting `Withdrawn:`.

To withdraw a whole set, set `published: false`. Its page disappears.

## Deploying

A push or pull request that changes only `src/data/daily/YYYY-MM-DD.json` files takes the deploy workflow's fast path. It skips the Playwright end-to-end suite and the responsive matrix, which are most of an hour. It still runs:

- the validator and unit tests;
- typecheck and lint;
- the build, signatures, stealth and CSP;
- the first-load budget;
- the hosted checks.

A set is live about 15 minutes after the push. Any other changed file runs the full workflow.

## Reading progress

The daily page marks a card as read once most of it has been on screen, and stores that per set in `tfa:v1:daily-read` on the reader's device. It keeps the newest 14 sets. The homepage deck reads and writes the same key, through `getDailyRead` and `markDailyRead` in `src/lib/reading-state.ts`, and resumes at the first unread check. This is reading progress under the privacy notice, and "Clear on this device" removes it with every other `tfa:v1:` key.
