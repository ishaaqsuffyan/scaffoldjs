import type { Client } from 'discord.js';
import { durationOrThrow } from '../duration.js';
import { SetupError } from '../errors.js';
import { Definition } from './definition.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type Day = (typeof DAYS)[number];
type Schedule = { every: number } | { time: string; timeZone?: string; day?: Day };

/** Code that runs by itself, every so often or at a set time. */
export class Task extends Definition {
  readonly kind = 'task';
  private schedule?: Schedule;
  runOnStart = false;

  constructor(readonly name: string) {
    super();
  }

  /** Runs again and again, like every '10m'. Starts counting when the bot starts. */
  setEvery(duration: string): this {
    this.schedule = { every: durationOrThrow(duration, `Task "${this.name}"`) };
    return this;
  }

  /** Runs every day at a time like '18:30'. Add a time zone like 'Europe/London', or it uses the computer's. */
  setDaily(time: string, timeZone?: string): this {
    this.schedule = this.checkTime(time, timeZone);
    return this;
  }

  /** Runs every week, like ('Monday', '09:00'). */
  setWeekly(day: Day, time: string, timeZone?: string): this {
    if (!DAYS.includes(day)) throw new SetupError(`Task "${this.name}": "${day}" is not a day. Use one of: ${DAYS.join(', ')}.`);
    this.schedule = { ...this.checkTime(time, timeZone), day };
    return this;
  }

  /** Also runs once when the bot starts. */
  setRunOnStart(): this {
    this.runOnStart = true;
    return this;
  }

  setExecute(run: (client: Client<true>) => unknown): this {
    this.execute = run;
    return this;
  }

  override validate(): void {
    super.validate();
    if (!this.schedule) throw new SetupError(`Task "${this.name}" has no time. Add .setEvery('10m'), .setDaily('18:00') or .setWeekly('Monday', '18:00').`);
  }

  /** When it should run next, in milliseconds since 1970. */
  next(now = Date.now()): number {
    const schedule = this.schedule!;
    if ('every' in schedule) return now + schedule.every;
    const [hour, minute] = schedule.time.split(':').map(Number) as [number, number];
    const today = localTime(now, schedule.timeZone);
    // Try today first, then the days after it.
    for (let days = 0; ; days++) {
      const wanted = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days, hour, minute);
      if (schedule.day && DAYS[new Date(wanted).getUTCDay()] !== schedule.day) continue;
      const at = fromLocalTime(wanted, schedule.timeZone);
      if (at > now) return at;
    }
  }

  private checkTime(time: string, timeZone?: string) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new SetupError(`Task "${this.name}": "${time}" is not a time. Write it like '09:00' or '18:30'.`);
    try {
      new Intl.DateTimeFormat('en', { timeZone });
    } catch {
      throw new SetupError(`Task "${this.name}": "${timeZone}" is not a time zone. Write it like 'Europe/London' or 'America/New_York'.`);
    }
    return { time, timeZone };
  }
}

/** The clock on the wall in a time zone, stored as if it were UTC so it's easy to calculate with. */
function localTime(ms: number, timeZone?: string): Date {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
}

/** The other way around. Done twice, because the clocks may change in between. */
function fromLocalTime(wanted: number, timeZone?: string): number {
  let guess = wanted;
  for (let i = 0; i < 2; i++) guess += wanted - localTime(guess, timeZone).getTime();
  return guess;
}

/** Makes something that runs by itself. */
export const createTask = (name: string) => new Task(name);
