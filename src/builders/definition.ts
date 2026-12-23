import type { PermissionsString } from 'discord.js';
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

/** Rules about who can use something. Shared by commands, buttons, menus and forms. */
export abstract class UsableDefinition extends Definition {
  readonly userPermissions: PermissionsString[] = [];
  readonly botPermissions: PermissionsString[] = [];
  readonly requiredRoles: string[] = [];
  ownerOnly = false;
  cooldown = 0;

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

  /** How long each user waits before using this again, like '5s' or '1h'. */
  setCooldown(duration: string): this {
    this.cooldown = durationOrThrow(duration, `${this.kind} "${this.name}" cooldown`);
    return this;
  }
}

/** Turns `A & { b: string } & { c: number }` into one tidy object, so editor popups are readable. */
export type Tidy<T> = { [K in keyof T]: T[K] };
