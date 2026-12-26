import test from 'node:test';
import assert from 'node:assert/strict';
import {getMoonFishingNoteVi, getMoonPhaseInfo, SYNODIC_MONTH_DAYS} from './moonPhase';

// Known real astronomical events (UTC), independent source: public almanac new/full moon tables.
const KNOWN_NEW_MOON = new Date('2026-01-18T19:52:00Z');
const KNOWN_FULL_MOON = new Date('2026-01-03T10:03:00Z');

test('reference new moon date (2000-01-06T18:14Z) is classified as a new moon with near-zero illumination', () => {
  const info = getMoonPhaseInfo(new Date('2000-01-06T18:14:00Z'));
  assert.equal(info.phaseKey, 'new');
  assert.ok(info.illumination < 0.05, `illumination was ${info.illumination}`);
  assert.ok(info.ageDays < 0.1 || info.ageDays > SYNODIC_MONTH_DAYS - 0.1);
});

test('a known real new moon date is classified as new moon with low illumination', () => {
  const info = getMoonPhaseInfo(KNOWN_NEW_MOON);
  assert.equal(info.phaseKey, 'new');
  assert.ok(info.illumination < 0.1, `illumination was ${info.illumination}`);
  assert.equal(info.tideType, 'spring');
});

test('a known real full moon date is classified as full moon with high illumination', () => {
  const info = getMoonPhaseInfo(KNOWN_FULL_MOON);
  assert.equal(info.phaseKey, 'full');
  assert.ok(info.illumination > 0.9, `illumination was ${info.illumination}`);
  assert.equal(info.tideType, 'spring');
});

test('exactly one quarter-cycle after a new moon is a first-quarter moon with ~50% illumination and neap tide', () => {
  const quarterLaterMs = KNOWN_NEW_MOON.getTime() + (SYNODIC_MONTH_DAYS / 4) * 86_400_000;
  const info = getMoonPhaseInfo(new Date(quarterLaterMs));
  assert.equal(info.phaseKey, 'first_quarter');
  assert.ok(Math.abs(info.illumination - 0.5) < 0.1, `illumination was ${info.illumination}`);
  assert.equal(info.tideType, 'neap');
});

test('three quarter-cycles after a new moon is a last-quarter moon with neap tide', () => {
  const threeQuartersLaterMs = KNOWN_NEW_MOON.getTime() + (3 * SYNODIC_MONTH_DAYS / 4) * 86_400_000;
  const info = getMoonPhaseInfo(new Date(threeQuartersLaterMs));
  assert.equal(info.phaseKey, 'last_quarter');
  assert.equal(info.tideType, 'neap');
});

test('illumination is continuous and monotonic from new to full moon across the whole cycle', () => {
  const samples = Array.from({length: 30}, (_, i) =>
    getMoonPhaseInfo(new Date(KNOWN_NEW_MOON.getTime() + i * 86_400_000)),
  );
  // Rises from new moon (~day 0) to full moon (~day 14.77) ...
  const risingPart = samples.slice(0, 15);
  for (let i = 1; i < risingPart.length; i++) {
    assert.ok(
      risingPart[i].illumination >= risingPart[i - 1].illumination - 0.01,
      `illumination dipped at day ${i}`,
    );
  }
  // ... then falls back towards the next new moon.
  assert.ok(samples[29].illumination < samples[15].illumination);
});

test('cyclePosition stays within [0, 1) and ageDays within [0, SYNODIC_MONTH_DAYS) for arbitrary dates', () => {
  const dates = [
    new Date('1970-01-01T00:00:00Z'),
    new Date('2099-12-31T23:59:00Z'),
    new Date('1950-06-15T12:00:00Z'),
  ];
  for (const d of dates) {
    const info = getMoonPhaseInfo(d);
    assert.ok(info.cyclePosition >= 0 && info.cyclePosition < 1);
    assert.ok(info.ageDays >= 0 && info.ageDays < SYNODIC_MONTH_DAYS);
  }
});

test('getMoonPhaseInfo throws on an invalid Date instead of silently returning a default', () => {
  assert.throws(() => getMoonPhaseInfo(new Date('not a date')));
});

test('fishing note mentions light-attraction gear for light-sensitive species on a dark night, and is species-aware', () => {
  const darkNight = getMoonPhaseInfo(KNOWN_NEW_MOON);
  const anchovyNote = getMoonFishingNoteVi(darkNight, 'anchovy');
  const tunaNote = getMoonFishingNoteVi(darkNight, 'tuna');
  assert.match(anchovyNote, /lưới vây ánh sáng/);
  assert.notEqual(anchovyNote, tunaNote);
});

test('fishing note reflects reduced light-gear effectiveness on a bright full-moon night', () => {
  const brightNight = getMoonPhaseInfo(KNOWN_FULL_MOON);
  const note = getMoonFishingNoteVi(brightNight, 'scad');
  assert.match(note, /tản ra|kém hiệu quả/);
});
