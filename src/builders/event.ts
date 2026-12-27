import type { ClientEvents, GatewayIntentsString } from 'discord.js';
import { Definition } from './definition.js';

/** Discord sends only IDs for old messages people react to. These events get the whole thing first. */
export const FETCH_FIRST: ReadonlySet<string> = new Set(['messageReactionAdd', 'messageReactionRemove']);

export class BotEvent<Name extends keyof ClientEvents = keyof ClientEvents> extends Definition {
  readonly kind = 'event';
  once = false;

  constructor(readonly name: Name) {
    super();
  }

  /** Only run the first time it happens. */
  setOnce(): this {
    this.once = true;
    return this;
  }

  /** What to do when it happens. You get the same arguments as `client.on(...)` in discord.js. */
  setExecute(run: (...args: ClientEvents[Name]) => unknown): this {
    this.execute = run;
    return this;
  }
}

/** Runs code when something happens on Discord, like 'guildMemberAdd' when someone joins. */
export const createEvent = <Name extends keyof ClientEvents>(name: Name) => new BotEvent(name);

/**
 * Discord only sends an event if the bot asked for its intent. Forgetting one gives no error at
 * all, the event just never happens, so we check the common ones ourselves.
 */
export const EVENT_INTENTS: Partial<Record<keyof ClientEvents, GatewayIntentsString[]>> = {
  guildMemberAdd: ['GuildMembers'],
  guildMemberRemove: ['GuildMembers'],
  guildMemberUpdate: ['GuildMembers'],
  messageCreate: ['GuildMessages', 'DirectMessages'],
  messageUpdate: ['GuildMessages', 'DirectMessages'],
  messageDelete: ['GuildMessages', 'DirectMessages'],
  messageDeleteBulk: ['GuildMessages'],
  messageReactionAdd: ['GuildMessageReactions', 'DirectMessageReactions'],
  messageReactionRemove: ['GuildMessageReactions', 'DirectMessageReactions'],
  voiceStateUpdate: ['GuildVoiceStates'],
  presenceUpdate: ['GuildPresences'],
  guildBanAdd: ['GuildModeration'],
  guildBanRemove: ['GuildModeration'],
  guildAuditLogEntryCreate: ['GuildModeration'],
  inviteCreate: ['GuildInvites'],
  inviteDelete: ['GuildInvites'],
  typingStart: ['GuildMessageTyping', 'DirectMessageTyping'],
};
