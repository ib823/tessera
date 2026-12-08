import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { holdReasons, malaysiaToday, validateDailySet } from '../lib/daily.mjs';

const fixturePath = fileURLToPath(new URL('./fixtures/daily/2026-12-08.json', import.meta.url));
const fixture = () => JSON.parse(readFileSync(fixturePath, 'utf8'));
const context = { fileName: '2026-12-08.json', publishedIssueIds: new Set(['2023']), today: '2026-12-08' };
const check = (set, extra = {}) => validateDailySet(set, { ...context, ...extra });
const script = fileURLToPath(new URL('../validate-daily.mjs', import.meta.url));

test('the sample set is valid and needs no hold', () => {
  const { errors } = check(fixture());
  assert.deepEqual(errors, []);
  assert.deepEqual(holdReasons(fixture()), []);
});

test('an em dash, a name for us, or a stealth term fails', () => {
  for (const text of ['Johor — not Sabah', 'As T4A found', 'checked by Claude']) {
    const set = fixture();
    set.cards[0].body = `${text}, and more words to pass the minimum.`;
    assert.ok(check(set).errors.some((e) => e.startsWith('text:')), text);
  }
});

test('sources: Wikipedia, plain http and no primary source each fail', () => {
  const wiki = fixture();
  wiki.cards[0].sources[0].url = 'https://en.wikipedia.org/wiki/Coffee';
  assert.ok(check(wiki).errors.some((e) => e.includes('not an acceptable source')));
  const http = fixture();
  http.cards[0].sources[0].url = 'http://www.doa.gov.my/';
  assert.ok(check(http).errors.some((e) => e.includes('https URL')));
  const secondary = fixture();
  secondary.cards[0].sources[0].primary = false;
  assert.ok(check(secondary).errors.some((e) => e.includes('at least one source must be primary')));
});

test('card types carry their own fields only', () => {
  const claim = fixture();
  delete claim.cards[2].verdict;
  assert.ok(check(claim).errors.some((e) => e.startsWith('cards[2].verdict')));
  const fact = fixture();
  fact.cards[0].figure = '12';
  assert.ok(check(fact).errors.some((e) => e.startsWith('cards[0].figure')));
  const quoted = fixture();
  quoted.cards[2].headline = '"Malaysia\'s forests absorb all its emissions."';
  assert.ok(check(quoted).errors.some((e) => e.includes('quotation marks')));
});

test('dates: file name, future sets and publication order', () => {
  assert.ok(check(fixture(), { fileName: '2026-12-09.json' }).errors.some((e) => e.includes('file name')));
  assert.ok(check(fixture(), { today: '2026-12-07' }).errors.some((e) => e.includes('after today')));
  const early = fixture();
  early.publishedAt = '2026-12-07T20:00:00+08:00';
  assert.ok(check(early).errors.some((e) => e.startsWith('publishedAt')));
  assert.equal(malaysiaToday(new Date('2026-12-07T22:34:00Z')), '2026-12-08');
});

test('related issues must be published, and headlines never repeat an earlier set', () => {
  assert.ok(check(fixture(), { publishedIssueIds: new Set() }).errors.some((e) => e.includes('not a published issue')));
  const earlier = new Map([[fixture().cards[1].headline.toLowerCase(), '2026-12-01']]);
  assert.ok(check(fixture(), { earlierHeadlines: earlier }).errors.some((e) => e.includes('repeats the 2026-12-01 set')));
});

test('too few or too many cards fail; four only warns', () => {
  const two = fixture();
  two.cards = two.cards.slice(0, 2);
  assert.ok(check(two).errors.some((e) => e.startsWith('cards:')));
  const four = fixture();
  four.cards = four.cards.slice(0, 4);
  assert.deepEqual(check(four).errors, []);
  assert.ok(check(four).warnings.some((w) => w.startsWith('cards:')));
});

test('hold rule: religion, race, royalty and titled names, but not "Malaysia"', () => {
  const cases = [['a new mosque in Shah Alam', 'religion'], ['Bumiputera equity', 'race'], ['the Sultan of Johor', 'royalty'], ['Datuk Seri said', 'named person']];
  for (const [text, reason] of cases) {
    const set = fixture();
    set.cards[0].body = `Words about ${text}, padded to length.`;
    assert.ok(holdReasons(set).some((r) => r.startsWith(reason)), text);
  }
  const plain = fixture();
  plain.cards[0].body = 'Malaysia and Malaysians, padded to the minimum length.';
  assert.deepEqual(holdReasons(plain), []);
});

test('CLI: --hold-check exits 0 for the sample and 3 for a held set', () => {
  const ok = spawnSync(process.execPath, [script, '--file', fixturePath, '--hold-check'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);
  assert.match(ok.stdout, /No hold/);
  const dir = mkdtempSync(join(tmpdir(), 'fora-daily-'));
  try {
    const held = fixture();
    held.cards[0].body = 'The Sultan of Johor opened the new estate, padded to length.';
    writeFileSync(join(dir, '2026-12-08.json'), JSON.stringify(held));
    const hold = spawnSync(process.execPath, [script, '--file', join(dir, '2026-12-08.json'), '--hold-check'], { encoding: 'utf8' });
    assert.equal(hold.status, 3, hold.stderr + hold.stdout);
    assert.match(hold.stdout, /HOLD: .*\n.*royalty/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
