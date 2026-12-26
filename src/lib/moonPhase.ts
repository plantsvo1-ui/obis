import type {SpeciesId} from '../types/ocean';

/**
 * Lunar phase, illumination and tide-type calculator.
 *
 * Purely astronomical (mean synodic month), no network call needed. Accurate to within about
 * +/- half a day of the true phase, which is more than enough for a fishing-planning note: the
 * synodic month varies by a few hours around its mean due to the Moon's elliptical orbit, but
 * this is not tracked here on purpose, to keep the function a simple, auditable formula rather
 * than a full ephemeris.
 *
 * IMPORTANT, honestly stated: the fishing notes below describe well-known folk and documented
 * practice (dark nights favour light-attraction gear; spring tides mean stronger currents), not
 * a calibrated effect on catch. They are informational only and are NOT mixed into the PFZ
 * score, consistent with this app's "no additive bonuses" scoring philosophy (see pfzEngine.ts).
 */

export const SYNODIC_MONTH_DAYS = 29.530588853;

/** A known-accurate reference new moon (2000-01-06 18:14 UTC), used by many simple phase formulas. */
const REFERENCE_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

export type MoonPhaseKey =
  | 'new'
  | 'waxing_crescent'
  | 'first_quarter'
  | 'waxing_gibbous'
  | 'full'
  | 'waning_gibbous'
  | 'last_quarter'
  | 'waning_crescent';

export type TideType = 'spring' | 'neap';

export interface MoonPhaseInfo {
  /** Days since the most recent new moon, 0 (new moon) to just under SYNODIC_MONTH_DAYS. */
  ageDays: number;
  /** 0 (new moon) to 1 (full moon) to 0 (next new moon), i.e. ageDays / SYNODIC_MONTH_DAYS. */
  cyclePosition: number;
  /** Fraction of the Moon's disc illuminated, 0 (new) to 1 (full). */
  illumination: number;
  phaseKey: MoonPhaseKey;
  phaseLabelVi: string;
  /** Emoji matching phaseKey, for compact display. */
  icon: string;
  tideType: TideType;
  tideLabelVi: string;
}

const PHASE_LABELS_VI: Record<MoonPhaseKey, string> = {
  new: 'Trăng non (không trăng)',
  waxing_crescent: 'Trăng lưỡi liềm đầu tháng',
  first_quarter: 'Trăng bán nguyệt đầu tháng',
  waxing_gibbous: 'Trăng khuyết tròn dần',
  full: 'Trăng tròn (rằm)',
  waning_gibbous: 'Trăng khuyết tròn (hạ tuần)',
  last_quarter: 'Trăng bán nguyệt cuối tháng',
  waning_crescent: 'Trăng lưỡi liềm cuối tháng',
};

const PHASE_ICONS: Record<MoonPhaseKey, string> = {
  new: '🌑',
  waxing_crescent: '🌒',
  first_quarter: '🌓',
  waxing_gibbous: '🌔',
  full: '🌕',
  waning_gibbous: '🌖',
  last_quarter: '🌗',
  waning_crescent: '🌘',
};

const PHASE_ORDER: MoonPhaseKey[] = [
  'new',
  'waxing_crescent',
  'first_quarter',
  'waxing_gibbous',
  'full',
  'waning_gibbous',
  'last_quarter',
  'waning_crescent',
];

/** Positive modulo (JS `%` can return negative for negative inputs). */
function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/**
 * Computes the current moon phase, illumination and tide type for a given date/time.
 * `date` may be any valid Date; an invalid Date throws, since the caller almost certainly
 * passed a bad timestamp and silently returning a default phase would hide that bug.
 */
export function getMoonPhaseInfo(date: Date): MoonPhaseInfo {
  if (Number.isNaN(date.getTime())) {
    throw new Error('getMoonPhaseInfo: invalid Date');
  }

  const daysSinceReference = (date.getTime() - REFERENCE_NEW_MOON_MS) / 86_400_000;
  const ageDays = mod(daysSinceReference, SYNODIC_MONTH_DAYS);
  const cyclePosition = ageDays / SYNODIC_MONTH_DAYS;

  // Standard approximation: illumination follows (1 - cos(2*pi*cyclePosition)) / 2 — 0 at new
  // moon, 1 at full moon, smooth in between. This assumes a circular orbit viewed edge-on to
  // the Sun-Earth-Moon angle, which is accurate to a few percent for this purpose.
  const illumination = (1 - Math.cos(2 * Math.PI * cyclePosition)) / 2;

  // 8 equal bins of the cycle, each named after its centre (bin 0 centred on age 0 = new moon).
  const binWidth = SYNODIC_MONTH_DAYS / 8;
  const binIndex = Math.round(ageDays / binWidth) % 8;
  const phaseKey = PHASE_ORDER[binIndex];

  // Spring tides occur at new and full moon (Sun+Moon aligned); neap tides at the quarters
  // (Sun+Moon at right angles). Classify by which quarter-point of the cycle is nearest:
  // quarter index 0 (new) or 2 (full) -> spring; 1 (first quarter) or 3 (last quarter) -> neap.
  const quarterWidth = SYNODIC_MONTH_DAYS / 4;
  const nearestQuarterIndex = Math.round(ageDays / quarterWidth) % 4;
  const tideType: TideType = nearestQuarterIndex % 2 === 0 ? 'spring' : 'neap';
  const tideLabelVi =
    tideType === 'spring' ? 'Triều cường (dòng chảy mạnh hơn)' : 'Triều kém (dòng chảy yếu hơn)';

  return {
    ageDays,
    cyclePosition,
    illumination,
    phaseKey,
    phaseLabelVi: PHASE_LABELS_VI[phaseKey],
    icon: PHASE_ICONS[phaseKey],
    tideType,
    tideLabelVi,
  };
}

/** Species groups whose catch method in this region is typically light-attraction gear at night. */
const LIGHT_FISHING_SENSITIVE_SPECIES: ReadonlySet<SpeciesId> = new Set(['anchovy', 'scad', 'mackerel']);

/**
 * A short, honestly-hedged advisory line in Vietnamese. This is folk/documented practice, not a
 * calibrated prediction, and is displayed separately from the PFZ score for that reason.
 */
export function getMoonFishingNoteVi(info: MoonPhaseInfo, species: SpeciesId): string {
  const lightSensitive = LIGHT_FISHING_SENSITIVE_SPECIES.has(species);
  const isDark = info.illumination < 0.25;
  const isBright = info.illumination > 0.75;

  if (isDark) {
    return lightSensitive
      ? 'Đêm tối, ít trăng — thường thuận lợi cho nghề lưới vây ánh sáng (cá cơm, cá nục, cá thu tập trung quanh ánh đèn).'
      : 'Đêm tối, ít trăng — tốt cho nghề cần ánh sáng nhân tạo; ít ảnh hưởng tới nghề câu/lưới rê ban ngày.';
  }
  if (isBright) {
    return lightSensitive
      ? 'Trăng sáng — cá thường tản ra khỏi vùng ánh đèn, nghề lưới vây ánh sáng ban đêm có thể kém hiệu quả hơn. ' +
          info.tideLabelVi + ', lưu ý dòng chảy khi neo đậu.'
      : 'Trăng sáng, ' + info.tideLabelVi.toLowerCase() + ' — có thể ảnh hưởng dòng chảy khi thả lưới, neo đậu.';
  }
  return `${info.tideLabelVi} quanh pha trăng hiện tại; ảnh hưởng ánh sáng đêm ở mức trung bình.`;
}
