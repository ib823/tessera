#!/usr/bin/env node
/**
 * Validate FORA Daily sets in src/data/daily/ (rules: scripts/lib/daily.mjs).
 *
 *   node scripts/validate-daily.mjs                     every set; exit 1 on any error
 *   node scripts/validate-daily.mjs --file <path>       one set, in the context of the others
 *   node scripts/validate-daily.mjs --file <path> --hold-check
 *        as above, then exit 3 if the set touches race, religion or royalty, or
 *        names a person by title: the scheduled run must leave it for the editor.
 *
 * Runs in the build before any page is generated. See docs/daily.md.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIssues } from './lib/load-issues.mjs';
import { holdReasons, malaysiaToday, validateDailySet } from './lib/daily.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dailyDir = join(root, 'src', 'data', 'daily');
const args = process.argv.slice(2);
const fileArg = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;
const holdCheck = args.includes('--hold-check');
if (args.includes('--file') && !fileArg) {
  console.error('Usage: node scripts/validate-daily.mjs [--file <path>] [--hold-check]');
  process.exit(2);
}

const names = existsSync(dailyDir) ? readdirSync(dailyDir).filter((name) => name.endsWith('.json')).sort() : [];
const stray = existsSync(dailyDir) ? readdirSync(dailyDir).filter((name) => !name.endsWith('.json') && name !== '.gitkeep') : [];
const sets = new Map();
let errors = 0;
for (const name of names) {
  try {
    sets.set(name, JSON.parse(readFileSync(join(dailyDir, name), 'utf8')));
  } catch (error) {
    console.error(`  ✗ ${name}: not valid JSON (${error.message})`);
    errors += 1;
  }
}
for (const name of stray) {
  console.error(`  ✗ ${name}: only YYYY-MM-DD.json sets belong in src/data/daily/`);
  errors += 1;
}

const publishedIssueIds = new Set(loadIssues().filter((issue) => issue.published === true).map((issue) => issue.id));
const today = malaysiaToday();

let targets;
if (fileArg) {
  const path = resolve(fileArg);
  const name = basename(path);
  let set;
  try {
    set = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`  ✗ ${fileArg}: ${error.message}`);
    process.exit(1);
  }
  sets.set(name, set);
  targets = [name];
} else {
  targets = [...sets.keys()];
}

function earlierHeadlines(name) {
  const map = new Map();
  for (const [other, set] of sets) {
    if (other >= name || !Array.isArray(set?.cards)) continue;
    for (const card of set.cards) if (typeof card?.headline === 'string') map.set(card.headline.toLowerCase(), other.replace(/\.json$/, ''));
  }
  return map;
}

let warnings = 0;
for (const name of targets) {
  const result = validateDailySet(sets.get(name), { fileName: name, publishedIssueIds, earlierHeadlines: earlierHeadlines(name), today });
  for (const message of result.errors) console.error(`  ✗ ${name} ${message}`);
  for (const message of result.warnings) console.warn(`  ⚠ ${name} ${message}`);
  errors += result.errors.length;
  warnings += result.warnings.length;
}

if (errors > 0) {
  console.error(`\nFORA Daily: ${errors} error(s) in ${targets.length} set(s). Fix them before publishing.`);
  process.exit(1);
}
console.log(`✓ FORA Daily: ${targets.length} set(s) valid${warnings ? `, ${warnings} warning(s)` : ''}.`);

if (holdCheck) {
  const reasons = targets.flatMap((name) => holdReasons(sets.get(name)).map((reason) => `${name}: ${reason}`));
  if (reasons.length > 0) {
    console.log(`HOLD: the editor approves this set before it publishes.\n  ${reasons.join('\n  ')}`);
    process.exit(3);
  }
  console.log('No hold: nothing touches race, religion or royalty, and no one is named by title.');
}
