import type { PermissionsString } from 'discord.js';
import type { CooldownRule } from '../cooldowns.js';
import { durationOrThrow } from '../duration.js';
import { SetupError } from '../errors.js';

/** Anything the file loader can pick up: a command, a button, an event... */
export abstract class Definition {
  /** What it is, like 'command' or 'button'. */
  abstract readonly kind: string;
  abstract readonly name: string;
  /** What to run. Set by `setExecute`. */
  execute?: (...args: any[]) => unknown;

  /** Called once the file is loaded. Throws a SetupError if something is missing. */
  validate(): void {
    if (!this.execute) throw new SetupError(`${this.kind} "${this.name}" does nothing yet. Add .setExecute(async () => { ... }).`);
  }
}

export interface CooldownOptions {
  /** Who shares the cooldown. Normally each 'user' has their own. */
  per?: CooldownRule['per'];
  /** How often it can be used before the wait starts. Normally 1. */
  uses?: number;
  /** Keep it when the bot restarts. Good for long ones, like a daily reward. */
  save?: boolean;
}

/** Rules about who can use something. Shared by commands, buttons, menus and forms. */
export abstract class UsableDefinition extends Definition {
  readonly userPermissions: PermissionsString[] = [];
  readonly botPermissions: PermissionsString[] = [];
  readonly requiredRoles: string[] = [];
  ownerOnly = false;
  allowDMs = false;
  premium?: string;
  cooldown?: CooldownRule;

  /** The user needs all of these permissions, like 'BanMembers'. */
  setUserPermissions(...permissions: PermissionsString[]): this {
    this.userPermissions.push(...permissions);
    return this;
  }

  /** The bot needs all of these permissions. The user gets a clear message if it doesn't have them. */
  setBotPermissions(...permissions: PermissionsString[]): this {
    this.botPermissions.push(...permissions);
    return this;
  }

  /** The user needs at least one of these role IDs. */
  setRequiredRoles(...roleIds: string[]): this {
    this.requiredRoles.push(...roleIds);
    return this;
  }

  /** Only the owner of the bot (or its developer team) can use this. */
  setOwnerOnly(): this {
    this.ownerOnly = true;
    return this;
  }

  /** Only for people or servers that bought this. Takes the SKU ID from the developer portal. */
  setPremium(skuId: string): this {
    this.premium = skuId;
    return this;
  }

  /** How long to wait before using this again, like '5s' or '1h'. */
  setCooldown(duration: string, options: CooldownOptions = {}): this {
    const uses = options.uses ?? 1;
    if (!Number.isInteger(uses) || uses < 1) throw new SetupError(`${this.kind} "${this.name}": cooldown uses must be 1 or more.`);
    this.cooldown = { ms: durationOrThrow(duration, `${this.kind} "${this.name}" cooldown`), per: options.per ?? 'user', uses, save: options.save ?? false };
    return this;
  }

  override validate(): void {
    super.validate();
    this.checkDMs();
  }

  /** Permissions and roles only exist in servers. */
  protected checkDMs(): void {
    if (this.allowDMs && (this.userPermissions.length || this.botPermissions.length || this.requiredRoles.length)) {
      throw new SetupError(`${this.kind} "${this.name}" works in DMs, where permissions and roles don't exist. Remove those rules or setAllowDMs().`);
    }
  }
}

/** Turns `A & { b: string } & { c: number }` into one tidy object, so editor popups are readable. */
export type Tidy<T> = { [K in keyof T]: T[K] };
