import type { GuildMember, PermissionsBitField } from 'discord.js';
import type { UsableDefinition } from './builders/definition.js';
import { UserError } from './errors.js';

export interface Person {
  userId: string;
  /** Missing in DMs. */
  member?: GuildMember;
  /** What the user can do in this channel. */
  permissions?: Readonly<PermissionsBitField> | null;
  /** What the bot can do in this channel. */
  botPermissions?: Readonly<PermissionsBitField> | null;
  /** Things this user or server bought. */
  bought?: string[];
}

/** Thrown when something must be bought first. The user gets a button to buy it. */
export class PremiumError extends UserError {
  constructor(readonly skuId: string) {
    super('This is a premium feature.');
  }
}

/** 'BanMembers' -> 'Ban Members' */
const readable = (permissions: string[]) => permissions.map((p) => `**${p.replace(/(?<=[a-z])(?=[A-Z])/g, ' ')}**`).join(', ');

/** Throws a UserError if this person can't use it, or the bot can't do its job. */
export function checkAccess(rules: UsableDefinition, person: Person, ownerIds: ReadonlySet<string>): void {
  if (rules.ownerOnly && !ownerIds.has(person.userId)) throw new UserError('Only the owner of this bot can use this.');
  if (rules.premium && !person.bought?.includes(rules.premium)) throw new PremiumError(rules.premium);

  const { member, permissions, botPermissions } = person;
  if (!member || !permissions || !botPermissions) {
    if (rules.allowDMs) return;
    throw new UserError('This only works in servers.');
  }
  const userMissing = permissions.missing(rules.userPermissions);
  if (userMissing.length) throw new UserError(`You need this permission: ${readable(userMissing)}.`);

  if (rules.requiredRoles.length && !rules.requiredRoles.some((id) => member.roles.cache.has(id))) {
    throw new UserError(`You need one of these roles: ${rules.requiredRoles.map((id) => `<@&${id}>`).join(', ')}.`);
  }
  const botMissing = botPermissions.missing(rules.botPermissions);
  if (botMissing.length) throw new UserError(`I need this permission: ${readable(botMissing)}.`);
}
