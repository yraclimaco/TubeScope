/**
 * The banner's particles as a compact string: four base-36 characters per video (two for the
 * chart day, one for lane and outcome, one for days on the chart). Ten thousand points take about
 * 40 KB instead of 600 KB of JSON in the page.
 */
export interface HeroPoint {
  day: number;
  lane: number; // index into lanes
  days: number;
  stayed: boolean;
}

const MAX_DAY = 36 * 36 - 1;

export function encodeHero(points: HeroPoint[]): string {
  return points
    .map((p) =>
      Math.min(p.day, MAX_DAY).toString(36).padStart(2, "0") +
      (p.lane * 2 + (p.stayed ? 1 : 0)).toString(36) +
      Math.min(p.days, 35).toString(36))
    .join("");
}

export function decodeHero(text: string): HeroPoint[] {
  const points: HeroPoint[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const flags = parseInt(text[i + 2]!, 36);
    points.push({
      day: parseInt(text.slice(i, i + 2), 36),
      lane: flags >> 1,
      days: parseInt(text[i + 3]!, 36),
      stayed: (flags & 1) === 1,
    });
  }
  return points;
}
