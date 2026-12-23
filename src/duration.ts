import { SetupError } from './errors.js';

const UNITS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

/** Turns '30s', '5m', '1h30m' or '7d' into milliseconds. Returns undefined if it can't be read. */
export function parseDuration(text: string): number | undefined {
  const clean = text.trim().toLowerCase();
  if (!/^(\d+[smhdw])+$/.test(clean)) return undefined;
  let total = 0;
  for (const [, amount, unit] of clean.matchAll(/(\d+)([smhdw])/g)) total += Number(amount) * UNITS[unit!]!;
  return total;
}

/** Same, but for durations written in the bot's code, where a typo should stop the bot. */
export function durationOrThrow(text: string, where: string): number {
  const ms = parseDuration(text);
  if (!ms) throw new SetupError(`${where}: "${text}" is not a duration. Write it like '30s', '5m', '1h' or '7d'.`);
  return ms;
}
