import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { env } from './env.js';
import { SetupError } from './errors.js';

let database: DatabaseSync | undefined;

/**
 * The bot's database: one file, data/bot.db. Use this if you know SQL, or `createStore` if you don't.
 * Set DATABASE_FILE in .env to keep it somewhere else.
 */
export function getDatabase(): DatabaseSync {
  if (database) return database;
  const file = env('DATABASE_FILE') ?? 'data/bot.db';
  if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true });

  database = new (loadSqlite().DatabaseSync)(file);
  // Wait instead of failing when two parts of the bot save at the same moment.
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS _stores (store TEXT, key TEXT, value TEXT NOT NULL, PRIMARY KEY (store, key));
    CREATE TABLE IF NOT EXISTS _timers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, due INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS _timers_due ON _timers (due);
  `);
  return database;
}

export function closeDatabase(): void {
  database?.close();
  database = undefined;
}

/** Node prints "SQLite is an experimental feature" on some versions. That only confuses people, so hide it. */
function loadSqlite() {
  const original = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (!String(warning).includes('SQLite')) (original as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return process.getBuiltinModule('node:sqlite');
  } finally {
    process.emitWarning = original;
  }
}

/** Saves values by key, like a Map that survives restarts. */
export class Store<T> {
  constructor(readonly name: string, private readonly fallback: T) {
    if (!name) throw new SetupError('A store needs a name: createStore(\'coins\', 0).');
  }

  /** The saved value, or the starting value if nothing is saved. */
  get(key: string): T {
    const found = getDatabase().prepare('SELECT value FROM _stores WHERE store = ? AND key = ?').get(this.name, key);
    // A copy, so changing it doesn't change the starting value.
    return found ? JSON.parse(found.value as string) : structuredClone(this.fallback);
  }

  set(key: string, value: T): T {
    const json = JSON.stringify(value);
    if (json === undefined) throw new SetupError(`Store "${this.name}" can't save ${String(value)}. Use delete('${key}') to remove a value.`);
    getDatabase().prepare('INSERT INTO _stores VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value').run(this.name, key, json);
    return value;
  }

  /** Changes the value: `store.update(id, (coins) => coins * 2)`. Returns the new one. */
  update(key: string, change: (value: T) => T): T {
    return this.set(key, change(this.get(key)));
  }

  /** Adds to a number, and returns the new total. Use a negative number to take away. */
  add(this: Store<number>, key: string, amount: number): number {
    return this.update(key, (value) => value + amount);
  }

  has(key: string): boolean {
    return getDatabase().prepare('SELECT 1 FROM _stores WHERE store = ? AND key = ?').get(this.name, key) !== undefined;
  }

  /** Returns false if there was nothing to delete. */
  delete(key: string): boolean {
    return getDatabase().prepare('DELETE FROM _stores WHERE store = ? AND key = ?').run(this.name, key).changes > 0;
  }

  /** Everything that is saved, as [key, value]. */
  entries(): [key: string, value: T][] {
    return getDatabase()
      .prepare('SELECT key, value FROM _stores WHERE store = ? ORDER BY rowid')
      .all(this.name)
      .map((found) => [found.key as string, JSON.parse(found.value as string)]);
  }

  /** The highest numbers first, for leaderboards. */
  top(this: Store<number>, amount = 10): [key: string, value: number][] {
    return this.entries().sort((a, b) => b[1] - a[1]).slice(0, amount);
  }
}

type Widen<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean : T;

/** Makes a place to save things: `const coins = createStore('coins', 0)`. The second value is what everyone starts with. */
export const createStore = <T>(name: string, startsAs: T): Store<Widen<T>> => new Store(name, startsAs as Widen<T>);
