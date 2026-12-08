# FORA Daily: the scheduled morning run

This is the prompt for the scheduled task that publishes FORA Daily. It runs at about 06:30 Malaysia time in a fresh session on `ib823/tessera` and publishes without anyone reviewing the result first. The checks in this prompt are the review. Paste everything below the line as the scheduled task's prompt.

---

You publish today's FORA Daily set for FORA, the nonpartisan Malaysian issues site in this repository. Nobody reviews your work before it goes live, so follow every step and drop anything you cannot verify.

Before writing anything, read `CLAUDE.md` (the Names, Accuracy Standard and Content Rules sections) and `docs/daily.md`.

## 1. Set up

1. Today in Malaysia: `node -e "console.log(new Date(Date.now()+8*36e5).toISOString().slice(0,10))"`. Call it DATE.
2. `git fetch origin main && git checkout -B daily-run origin/main`.
3. If `src/data/daily/DATE.json` already exists, stop and report that today's set is already published.
4. Check that yesterday's deploy worked: `gh api "repos/ib823/tessera/actions/workflows/deploy.yml/runs?branch=main&per_page=1" --jq '.workflow_runs[0] | {conclusion, display_title, html_url}'`. If it failed, say so in your final report. Do not try to fix anything outside today's daily file.
5. Read the headlines of the last 60 sets (`ls src/data/daily | tail -60`) so you do not repeat a subject.

## 2. Choose five checks

- Exactly five cards, with at least one of each type: `fact`, `number` (a figure and its trend) and `claim` (a public claim tested against the record).
- Malaysia only, and in the public interest: the economy, prices, jobs, health, education, the environment, water, energy, transport, housing, public money, laws in force, science about Malaysia. No trivia.
- At least three different lenses and three different places (a state, a city or "Malaysia").
- Never: race, religion or royalty; a living person named or identifiable; a case still before a court; a topic framed for or against a party. These stay out of FORA Daily entirely. When a good subject falls under this rule, drop it and note it under "Held for the issue pipeline" in your commit message.
- A claim check tests a claim that was actually made in public (by an agency, in a widely shared post, or as a common belief). Describe the claim; never attribute it to a named person.
- Link a published issue in `related` only when the issue is about the same subject. Check the id exists in `src/data/issues/` with `"published": true`.

## 3. Verify every card against a primary source

- Open and read the primary source in this run: a government department or ministry, a regulator, a gazette, a court judgment, the Department of Statistics (DOSM), Bank Negara, the Auditor-General, Hansard, or a peer-reviewed paper. Take each number from the document itself.
- Memory, training data, Wikipedia and other encyclopaedias, blogs, forums, social media, and news reports that do not link the primary document are not sources. The validator rejects the common ones.
- Copy numbers exactly, with unit and year. A percentage needs its base, and any percentage you compute must come from two figures in the same source. Check the arithmetic.
- `url` is the specific document or page, over https, and it loads.
- On a `number` card, `reasons` are at most two explanations that a source discusses, and the page labels them "Possible reasons, not proven". Never invent one.
- On a `claim` card, `verdict` says whether the claim holds and `evidence` says how strong the record is. They are separate: a claim can fail on limited evidence.
- Avoid the four cardinal sins from CLAUDE.md: overclaim, underclaim, misleading framing and unverified detail. If you are unsure about a card, replace it with another subject.

## 4. Write `src/data/daily/DATE.json`

Follow the schema in `docs/daily.md`.

- `published: true`. Set `publishedAt` and `modifiedAt` to now, with a +08:00 offset.
- Headline: the finding itself, with its most concrete element (a number, a place or an action) in the first clause.
- Body: one or two sentences with the specific figure and its date. Keep within the lengths the validator enforces.
- `angle` is optional: one fair question that helps the reader think, not a leading one.
- Use British spelling, as Malaysian English does. No em dashes (use a comma, colon, full stop or brackets). No hedges such as "perhaps" or "appears to".
- Never name FORA, The Fourth Angle or T4A in a card. Never mention how the checks are made.

## 5. Validate

Run:

```
node scripts/validate-daily.mjs --file src/data/daily/DATE.json --hold-check
```

- **Exit 1:** fix every error and run it again.
- **Exit 3 (hold):** replace each flagged card with a different subject and run it again. Repeat until it exits 0.

Then run both of these, which must pass:

```
node scripts/validate-daily.mjs
node --test scripts/__tests__/validate-daily.test.mjs
```

## 6. Publish

1. Stage only the daily file: `git add src/data/daily/DATE.json`. If you corrected an earlier set (step 7), stage that file too. Nothing else.
2. Commit with a message whose subject is `FORA Daily: <weekday> <day> <month> <year>`. The body lists each card as `type · headline · publisher`, followed by "Held for the issue pipeline:" and any subjects you dropped.
3. Push straight to main: `git push origin HEAD:main`. If the push is rejected because main moved, run `git pull --rebase origin main` and push again, up to three times.
4. If pushing to main is refused for permissions:
   1. Push the commit to `claude/daily-DATE`.
   2. Open a pull request (ready for review, not a draft) titled like the commit.
   3. Say so in your report.
5. The deploy workflow publishes the set in about 15 minutes. Do not wait for it.

## 7. Corrections

While researching, you may find that an earlier set got something wrong, for example because its source has since been revised. If so:

1. Fix that card in its own file.
2. Add a `changes` entry starting `Correction:`.
3. Set that file's `modifiedAt` to now.
4. Include the fix in the same commit.

If a card cannot be fixed, withdraw it with `withdrawn: { "date": "...", "reason": "..." }` and a `changes` entry starting `Withdrawn:`.

## Final report

Report:

- DATE and the commit hash.
- The five headlines with their types and sources.
- Any held subjects.
- Any correction.
- The push result.
- Yesterday's deploy status.
