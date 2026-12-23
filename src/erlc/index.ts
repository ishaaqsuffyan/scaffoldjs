import '../env.js'; // reads .env first
import { Client as ErlcClient, ERLCEvents, type ClientEvents, type Player, type Server } from '@erlcjs/core';
import type { Client, MessageCreateOptions } from 'discord.js';
import { Definition } from '../builders/definition.js';
import { env } from '../env.js';
import { SetupError, UserError } from '../errors.js';
import { log } from '../log.js';
import type { BotModule } from '../module.js';

/*
 * The ER:LC module: connects your bot to Emergency Response: Liberty County servers,
 * using erlc.js (https://erlcjs.xyz).
 */

export interface ErlcOptions {
  /** Your server keys. Normally read from ERLC_SERVER_KEY in .env. Separate several with commas. */
  serverKeys?: string[];
  /** Only for large bots that have one from PRC. Normally read from ERLC_GLOBAL_KEY. */
  globalKey?: string;
  /** How often to check the server, in milliseconds. */
  pollingRateMs?: number;
  /** Receives in-game ;commands and emergency calls. Your bot must be reachable from the internet on this port. */
  webhook?: { port: number; path?: string };
  /** Runs once, before anything happens. The place for presets and in-game commands. */
  setup?: (erlc: ErlcClient, discord: Client<true>) => unknown;
}

let current: ErlcClient | undefined;
let discordClient: Client<true> | undefined;

/** Turns on ER:LC: `createBot({ modules: [erlc()] })`. */
export function erlc(options: ErlcOptions = {}): BotModule {
  return {
    name: 'ER:LC',
    kinds: ['erlc event'],

    async start(discord, definitions) {
      const servers = options.serverKeys ?? (env('ERLC_SERVER_KEY') ?? '').split(',').map((key) => key.trim()).filter(Boolean);
      if (servers.length === 0) {
        log.warn('ER:LC is off. Add ERLC_SERVER_KEY=your-key to .env. You can find it in your ER:LC server settings, under API.');
        return;
      }
      const client = new ErlcClient({
        servers,
        globalKey: options.globalKey ?? env('ERLC_GLOBAL_KEY'),
        // Started below, once everything is listening.
        polling: { enabled: true, pollingRateMs: options.pollingRateMs ?? 5_000, autoStartPolling: false },
        webhook: options.webhook && { enabled: true, ...options.webhook },
      });
      current = client;
      discordClient = discord;

      client.on('error', (error) => log.error('ER:LC error:', error));
      client.on(ERLCEvents.serverReady, (server) => log.success(`Connected to the ER:LC server "${server.info?.name ?? server.id}".`));
      for (const event of definitions as ErlcEvent[]) {
        client.on(ERLCEvents[event.name], async (...args: unknown[]) => {
          try {
            await event.execute?.(...args);
          } catch (error) {
            log.error(`ER:LC event "${event.name}" failed:`, error);
          }
        });
      }
      await options.setup?.(client, discord);
      client.startPolling(options.pollingRateMs ?? 5_000);
    },

    stop() {
      current?.destroy();
      current = undefined;
    },
  };
}

/**
 * Your ER:LC server. With several servers, pass the server ID.
 * If ER:LC isn't connected, the user gets a message saying so.
 */
export function getErlcServer(id?: string): Server {
  const server = id ? current?.servers.get(id) : current?.servers.first();
  if (!server) throw new UserError("ER:LC isn't set up on this bot yet.");
  if (server.offline) throw new UserError('The ER:LC server is offline right now.');
  return server;
}

/** Someone who is in the ER:LC server right now. If they aren't, the user gets a message saying so. */
export function getErlcPlayer(username: string, serverId?: string): Player {
  const name = username.trim().toLowerCase();
  const player = getErlcServer(serverId).players.cache.find((p) => p.username.toLowerCase() === name);
  if (!player) throw new UserError(`**${username}** isn't in the ER:LC server right now.`);
  return player;
}

/** Sends a message to the channel in ERLC_LOG_CHANNEL_ID. Does nothing if you didn't set one. */
export async function sendErlcLog(message: string | MessageCreateOptions): Promise<void> {
  const id = env('ERLC_LOG_CHANNEL_ID');
  if (!id || !discordClient) return;
  const channel = await discordClient.channels.fetch(id);
  if (!channel?.isSendable()) throw new SetupError('ERLC_LOG_CHANNEL_ID in .env is not a channel I can send messages in.');
  await channel.send(message);
}

/** Usernames of everyone online that contain the text. Made for `setAutocomplete`. */
export function suggestErlcPlayers(query: string): string[] {
  if (!current) return [];
  const names = [...current.servers.values()].flatMap((server) => [...server.players.cache.values()].map((p) => p.username));
  return names.filter((name) => name.toLowerCase().includes(query.toLowerCase())).sort();
}

export type ErlcEventName = keyof typeof ERLCEvents;
type EventArgs<Name extends ErlcEventName> = ClientEvents[(typeof ERLCEvents)[Name]];

export class ErlcEvent<Name extends ErlcEventName = ErlcEventName> extends Definition {
  readonly kind = 'erlc event';

  constructor(readonly name: Name) {
    super();
    if (!(name in ERLCEvents)) throw new SetupError(`ER:LC has no event called "${name}". Pick one of: ${Object.keys(ERLCEvents).join(', ')}.`);
  }

  /** What to do when it happens. */
  setExecute(run: (...args: EventArgs<Name>) => unknown): this {
    this.execute = run;
    return this;
  }
}

/** Runs code when something happens in your ER:LC server, like 'playerJoin' or 'modCall'. */
export const createErlcEvent = <Name extends ErlcEventName>(name: Name) => new ErlcEvent(name);
