import type { GuildMember, PermissionsBitField } from 'discord.js';
import type { UsableDefinition } from './builders/definition.js';
import { UserError } from './errors.js';

export interface Person {
  member: GuildMember;
  /** What the user can do in this channel. */
  permissions: Readonly<PermissionsBitField>;
  /** What the bot can do in this channel. */
  botPermissions: Readonly<PermissionsBitField>;
}

/** 'BanMembers' -> 'Ban Members' */
const readable = (permissions: string[]) => permissions.map((p) => `**${p.replace(/(?<=[a-z])(?=[A-Z])/g, ' ')}**`).join(', ');

/** Throws a UserError if this person can't use it, or the bot can't do its job. */
export function checkAccess(rules: UsableDefinition, person: Person, ownerIds: ReadonlySet<string>): void {
  if (rules.ownerOnly && !ownerIds.has(person.member.id)) throw new UserError('Only the owner of this bot can use this.');

  const userMissing = person.permissions.missing(rules.userPermissions);
  if (userMissing.length) throw new UserError(`You need this permission: ${readable(userMissing)}.`);

  if (rules.requiredRoles.length && !rules.requiredRoles.some((id) => person.member.roles.cache.has(id))) {
    throw new UserError(`You need one of these roles: ${rules.requiredRoles.map((id) => `<@&${id}>`).join(', ')}.`);
  }

  const botMissing = person.botPermissions.missing(rules.botPermissions);
  if (botMissing.length) throw new UserError(`I need this permission: ${readable(botMissing)}.`);
}
