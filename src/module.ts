import type { Client } from 'discord.js';
import type { Definition } from './builders/definition.js';

/**
 * An optional add-on, like the ER:LC module. Turn one on with `createBot({ modules: [erlc()] })`.
 */
export interface BotModule {
  name: string;
  /** Kinds of files this module handles, like 'erlc event'. They are passed to `start`. */
  kinds?: string[];
  /** Runs once the bot is online. */
  start(client: Client<true>, definitions: Definition[]): unknown;
  /** Runs when the bot shuts down. Close connections here. */
  stop?(): unknown;
}
