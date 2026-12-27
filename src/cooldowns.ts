import { createStore } from './database.js';

export interface CooldownRule {
  /** How long it lasts, in milliseconds. */
  ms: number;
  /** Who shares it. */
  per: 'user' | 'server' | 'channel' | 'everyone';
  /** How often it can be used before the wait starts. */
  uses: number;
  /** Keep it when the bot restarts. */
  save: boolean;
}
interface Active {
  used: number;
  endsAt: number;
}

/** Remembers who used what, and when they can use it again. */
export class Cooldowns {
  private readonly memory = new Map<string, Active>();
  private readonly saved = createStore<Active | null>('_cooldowns', null);

  /** Counts one use. Returns when to try again if there are none left. */
  use(key: string, rule: CooldownRule): Date | undefined {
    const now = Date.now();
    let active = rule.save ? this.saved.get(key) : this.memory.get(key);
    if (!active || active.endsAt <= now) active = { used: 0, endsAt: now + rule.ms };
    if (active.used >= rule.uses) return new Date(active.endsAt);

    active = { ...active, used: active.used + 1 };
    if (rule.save) this.saved.set(key, active);
    else this.memory.set(key, active);
    if (this.memory.size > 5_000) for (const [k, { endsAt }] of this.memory) if (endsAt <= now) this.memory.delete(k);
    return undefined;
  }

  /** Forgets saved cooldowns that are over. */
  tidy(): void {
    for (const [key, active] of this.saved.entries()) if (!active || active.endsAt <= Date.now()) this.saved.delete(key);
  }
}
