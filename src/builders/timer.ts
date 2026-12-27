import type { Client } from 'discord.js';
import type { ComponentParam, ComponentParamType } from '../customId.js';
import { getDatabase } from '../database.js';
import { durationOrThrow } from '../duration.js';
import { SetupError } from '../errors.js';
import type { ComponentParamValues, CreateArgs } from './component.js';
import { Definition, type Tidy } from './definition.js';

/** Runs once, later. Saved in the database, so it still happens if the bot restarts in between. */
export class Timer<Params = {}> extends Definition {
  readonly kind = 'timer';
  readonly params: ComponentParam[] = [];

  constructor(readonly name: string) {
    super();
  }

  /** Something the timer remembers, like a user ID. Give its value in `start`. */
  addParam<const K extends string, T extends ComponentParamType = 'string'>(
    name: K,
    type?: T,
  ): Timer<Tidy<Params & { [P in K]: ComponentParamValues[T] }>> {
    this.params.push({ name, type: type ?? 'string' });
    return this as any;
  }

  /** What to do when the time is up. */
  setExecute(run: (client: Client<true>, args: Params) => unknown): this {
    this.execute = run;
    return this;
  }

  /** Starts it: `reminder.start('10m', { userId })`. Returns an ID you can give to `cancel`. */
  start(when: string | number | Date, ...[values]: CreateArgs<Params, never> extends [params: Params, ...unknown[]] ? [values: Params] : []): number {
    const given = (values ?? {}) as Record<string, unknown>;
    for (const { name, type } of this.params) {
      if (typeof given[name] !== type) throw new SetupError(`Timer "${this.name}" needs a ${type} for "${name}".`);
    }
    const due = when instanceof Date ? when.getTime() : Date.now() + (typeof when === 'number' ? when : durationOrThrow(when, `Timer "${this.name}"`));
    if (!Number.isFinite(due)) throw new SetupError(`Timer "${this.name}" can't start: that is not a valid time.`);
    const { lastInsertRowid } = getDatabase().prepare('INSERT INTO _timers (name, due, data) VALUES (?, ?, ?)').run(this.name, Math.round(due), JSON.stringify(given));
    return Number(lastInsertRowid);
  }

  /** Stops a timer that hasn't finished. Returns false if it already did. */
  cancel(id: number): boolean {
    return getDatabase().prepare('DELETE FROM _timers WHERE id = ? AND name = ?').run(id, this.name).changes > 0;
  }
}

/** Makes something that happens later, like a reminder or the end of a giveaway. */
export const createTimer = (name: string) => new Timer(name);
