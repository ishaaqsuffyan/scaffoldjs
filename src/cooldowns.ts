/** Remembers who used what, and when they can use it again. Resets when the bot restarts. */
export class Cooldowns {
  private readonly readyAt = new Map<string, number>();

  /** Starts the cooldown and returns undefined, or returns when it ends if one is already running. */
  use(key: string, ms: number): Date | undefined {
    const now = Date.now();
    const readyAt = this.readyAt.get(key);
    if (readyAt && readyAt > now) return new Date(readyAt);

    // Forget finished cooldowns now and then so the map doesn't grow forever.
    if (this.readyAt.size > 5_000) for (const [k, at] of this.readyAt) if (at <= now) this.readyAt.delete(k);
    this.readyAt.set(key, now + ms);
    return undefined;
  }
}
