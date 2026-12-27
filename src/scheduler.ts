import type { Client } from 'discord.js';
import type { Task } from './builders/task.js';
import type { Timer } from './builders/timer.js';
import { getDatabase } from './database.js';
import { log } from './log.js';

/** setTimeout can't wait longer than this (about 24 days). */
const LONGEST_WAIT = 2 ** 31 - 1;

/** Runs tasks and timers when it's their time. */
export class Scheduler {
  private readonly waiting = new Set<NodeJS.Timeout>();
  private readonly unknown = new Set<string>();

  constructor(private readonly client: Client<true>, private readonly onError?: (error: unknown, where: string) => unknown) {}

  start(tasks: Iterable<Task>, timers: ReadonlyMap<string, Timer<any>>): void {
    for (const task of tasks) {
      if (task.runOnStart) void this.run(task, `Task "${task.name}"`);
      this.plan(task, task.next());
    }
    if (timers.size) this.checkTimers(timers);
  }

  stop(): void {
    for (const timeout of this.waiting) clearTimeout(timeout);
    this.waiting.clear();
  }

  private plan(task: Task, at: number): void {
    const wait = at - Date.now();
    if (wait > LONGEST_WAIT) return this.later(LONGEST_WAIT, () => this.plan(task, at));
    this.later(wait, async () => {
      // Wait for it to finish, so a slow task never runs twice at the same time.
      await this.run(task, `Task "${task.name}"`);
      this.plan(task, task.next());
    });
  }

  /** Looks every second for timers that are done. They live in the database, so restarts don't matter. */
  private checkTimers(timers: ReadonlyMap<string, Timer<any>>): void {
    try {
      const due = getDatabase().prepare('SELECT id, name, data FROM _timers WHERE due <= ? ORDER BY due').all(Date.now());
      for (const { id, name, data } of due as { id: number; name: string; data: string }[]) {
        const timer = timers.get(name);
        if (!timer) {
          if (!this.unknown.has(name)) log.warn(`A timer called "${name}" is done, but no file has a timer with that name.`);
          this.unknown.add(name);
          continue;
        }
        // Delete it first, so it can never run twice.
        if (timer.cancel(id)) void this.run(timer, `Timer "${name}"`, JSON.parse(data));
      }
    } catch (error) {
      log.error('Could not check the timers:', error);
    }
    this.later(1_000, () => this.checkTimers(timers));
  }

  private later(ms: number, run: () => unknown): void {
    const timeout = setTimeout(() => {
      this.waiting.delete(timeout);
      void run();
    }, Math.max(ms, 0));
    this.waiting.add(timeout);
  }

  private async run(definition: Task | Timer<any>, label: string, ...args: unknown[]): Promise<void> {
    try {
      await definition.execute?.(this.client, ...args);
    } catch (error) {
      log.error(`${label} failed:`, error);
      try {
        await this.onError?.(error, label);
      } catch (second) {
        log.error('Your onError failed too:', second);
      }
    }
  }
}
