import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICT, formatRange, formatDayHeading } from '../public/i18n.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

test('FI and EN i18n dictionaries have 100% parity and valid non-empty outputs', () => {
  const fiKeys = Object.keys(DICT.fi).sort();
  const enKeys = Object.keys(DICT.en).sort();
  assert.deepEqual(fiKeys, enKeys, 'FI and EN dictionaries must have identical keys');

  for (const key of fiKeys) {
    const fiVal = DICT.fi[key];
    const enVal = DICT.en[key];
    assert.equal(typeof fiVal, typeof enVal, `Type mismatch for i18n key "${key}"`);

    if (typeof fiVal === 'string') {
      assert.ok(fiVal.trim().length > 0, `Empty FI string for "${key}"`);
      assert.ok(enVal.trim().length > 0, `Empty EN string for "${key}"`);
    } else if (typeof fiVal === 'function') {
      const fiOut = fiVal('26', 'D7', '12:00–16:00', 'https://example.test/r/1');
      const enOut = enVal('26', 'D7', '12:00–16:00', 'https://example.test/r/1');
      assert.equal(typeof fiOut, 'string');
      assert.equal(typeof enOut, 'string');
      assert.ok(fiOut.trim().length > 0 && !fiOut.includes('undefined'), `Invalid FI output for "${key}": ${fiOut}`);
      assert.ok(enOut.trim().length > 0 && !enOut.includes('undefined'), `Invalid EN output for "${key}": ${enOut}`);
    }
  }

  const now = Date.now();
  assert.ok(formatRange(now, now + 3600000, 'fi').length > 0);
  assert.ok(formatRange(now, now + 3600000, 'en').length > 0);
  assert.ok(formatDayHeading(now, 'fi').includes('Tänään'));
  assert.ok(formatDayHeading(now, 'en').includes('Today'));
});

test('Public assets contain zero external CDNs, fonts, or tracking scripts and all static DOM IDs match', () => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(PUBLIC_DIR, 'styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(PUBLIC_DIR, 'app.js'), 'utf8');

  const stripSvgNs = (str) => str.replace(/http:\/\/www\.w3\.org\/2000\/svg/gi, '');
  assert.doesNotMatch(stripSvgNs(html), /https?:\/\//i, 'index.html must not load external URLs');
  assert.doesNotMatch(stripSvgNs(css), /https?:\/\//i, 'styles.css must not load external URLs');
  assert.doesNotMatch(css, /@import\s+/i, 'styles.css must not use @import');

  // Collect all IDs defined in index.html or generated dynamically in app.js
  const definedIds = new Set();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) definedIds.add(m[1]);
  for (const m of appJs.matchAll(/\bid="([^"]+)"/g)) definedIds.add(m[1]);

  // Verify every getElementById(...) call targets a defined ID
  const missing = [];
  for (const m of appJs.matchAll(/getElementById\('([^']+)'\)/g)) {
    if (!definedIds.has(m[1])) missing.push(m[1]);
  }
  assert.deepEqual(missing, [], `Missing DOM IDs referenced in app.js: ${missing.join(', ')}`);
});

test('Overnight/multi-day forms place End date row directly below Start date and above the overnight checkbox', () => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(PUBLIC_DIR, 'app.js'), 'utf8');

  const cases = [
    { name: 'Tab 1 filter card', src: html, startId: 'filterInputs', endWrapId: 'filterEndDateWrap', checkboxId: 'filterOvernight' },
    { name: 'Request modal', src: appJs, startId: 'reqStartGroup', endWrapId: 'reqEndDateWrap', checkboxId: 'reqMultiDay' },
    { name: 'Availability modal', src: appJs, startId: 'availStartGroup', endWrapId: 'availEndDateWrap', checkboxId: 'availMultiDay' },
    { name: 'Reserve modal', src: appJs, startId: 'resStartGroup', endWrapId: 'resEndDateWrap', checkboxId: 'resMultiDay' },
  ];

  for (const c of cases) {
    const startIdx = c.src.indexOf(`id="${c.startId}"`);
    const endWrapIdx = c.src.indexOf(`id="${c.endWrapId}"`);
    const checkboxIdx = c.src.indexOf(`id="${c.checkboxId}"`);
    assert.ok(startIdx !== -1, `${c.name}: missing id="${c.startId}"`);
    assert.ok(endWrapIdx !== -1, `${c.name}: missing id="${c.endWrapId}"`);
    assert.ok(checkboxIdx !== -1, `${c.name}: missing id="${c.checkboxId}"`);
    assert.ok(
      startIdx < endWrapIdx && endWrapIdx < checkboxIdx,
      `${c.name}: expected ${c.endWrapId} to appear after ${c.startId} and before ${c.checkboxId}`
    );
  }
});
