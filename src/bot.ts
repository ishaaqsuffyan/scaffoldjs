import { dirname } from 'node:path';
import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  Team,
  type ClientOptions,
  type GatewayIntentsString,
  type PresenceStatusData,
} from 'discord.js';
import type { AppCommand } from './builders/appCommand.js';
import { EVENT_INTENTS, FETCH_FIRST } from './builders/event.js';
import { Cooldowns } from './cooldowns.js';
import { closeDatabase } from './database.js';
import { env } from './env.js';
import { explainError, SetupError } from './errors.js';
import { Handler, type Hooks } from './handle.js';
import { loadFolder, Registry } from './loader.js';
import { log } from './log.js';
import type { BotModule } from './module.js';
import { Scheduler } from './scheduler.js';

/** 'Playing' is the normal one. */
export type Activity = string | { type: Exclude<keyof typeof ActivityType, 'Custom'>; name: string; url?: string };

export interface BotOptions extends Hooks {
  /** What the bot wants to hear about. 'Guilds' is always on. */
  intents?: GatewayIntentsString[];
  /** Turns on prefix commands, like '!'. Also turns on the intents they need. */
  prefix?: string;
  /** Add-ons, like `erlc()`. */
  modules?: BotModule[];
  /** The text under the bot's name, like 'Need help? /help'. With a list, it changes every minute. */
  activity?: Activity | Activity[];
  /** The coloured dot: 'online', 'idle', 'dnd' or 'invisible'. */
  status?: PresenceStatusData;
  /** The bot token. Normally read from DISCORD_TOKEN in .env. */
  token?: string;
  /**
   * The server to add slash commands to. Normally read from DISCORD_GUILD_ID in .env.
   * Without it, commands are added to every server the bot is in.
   */
  guildId?: string;
  /** The folder with your commands, components and events. Normally the folder of the file you run. */
  folder?: string;
  /** Anything else discord.js accepts, like `partials`. */
  clientOptions?: Partial<ClientOptions>;
}

const bots = new WeakMap<Client, Bot>();
/** The bot that belongs to a client, like `getBot(interaction.client)`. */
export function getBot(client: Client): Bot {
  const bot = bots.get(client);
  if (!bot) throw new SetupError('This client was not made with createBot.');
  return bot;
}

export class Bot {
  /** The normal discord.js client. */
  readonly client: Client;
  readonly intents: GatewayIntentsString[];
  registry = new Registry();
  readonly ownerIds = new Set<string>();
  /** IDs of the slash commands, for clickable names like </help:123>. */
  readonly commandIds = new Map<string, string>();
  private readonly running: BotModule[] = [];
  private scheduler?: Scheduler;
  private activityTimer?: NodeJS.Timeout;

  constructor(readonly options: BotOptions = {}) {
    const forPrefix: GatewayIntentsString[] = options.prefix ? ['GuildMessages', 'MessageContent'] : [];
    this.intents = [...new Set<GatewayIntentsString>(['Guilds', ...forPrefix, ...(options.intents ?? [])])];
    this.client = new Client({
      // Stops people from making the bot ping @everyone by typing it into a command.
      allowedMentions: { parse: ['users', 'roles'], repliedUser: true },
      // Without these, events about older messages and people never happen.
      partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember],
      ...options.clientOptions,
      intents: this.intents.map((name) => GatewayIntentBits[name]),
    });
    bots.set(this.client, this);
  }

  /** Loads your files, connects to Discord and starts listening. */
  async start(): Promise<void> {
    try {
      const token = this.options.token ?? env('DISCORD_TOKEN');
      if (!token) {
        throw new SetupError(
          'There is no bot token. Add DISCORD_TOKEN=your-token to your .env file.\n' +
            'You can find it at https://discord.com/developers/applications > your app > Bot > Reset Token.',
        );
      }
      await this.load();
      process.on('unhandledRejection', (error) => log.error('An error was not caught. Is an "await" missing?', error));
      process.once('SIGINT', () => void this.stop());
      process.once('SIGTERM', () => void this.stop());
      await this.client.login(token).catch((error: unknown) => {
        // A wrong token or missing intent has a clear fix, so skip the stack trace.
        throw new SetupError(explainError(error) ?? `Couldn't log in to Discord: ${error}`);
      });
    } catch (error) {
      log.error("The bot couldn't start.", error);
      process.exit(1);
    }
  }

  /** Reads all files and connects them to the client, without logging in. */
  async load(): Promise<void> {
    const { client, options } = this;
    this.registry = await loadFolder(options.folder ?? dirname(process.argv[1]!));
    this.checkSetup();

    const handler = new Handler({ ...options, registry: this.registry, ownerIds: this.ownerIds });
    client.on(Events.InteractionCreate, (interaction) => void handler.interaction(interaction));
    client.on(Events.MessageCreate, (message) => void handler.message(message));
    client.on(Events.Error, (error) => log.error('Discord connection error:', error));
    client.once(Events.ClientReady, (ready) => void this.ready(ready));

    for (const event of this.registry.events) {
      client[event.once ? 'once' : 'on'](event.name, async (...args) => {
        try {
          if (FETCH_FIRST.has(event.name)) {
            for (const arg of args as { partial?: boolean; fetch?: () => Promise<unknown> }[]) if (arg?.partial) await arg.fetch?.();
            const { message } = args[0] as { message?: { partial: boolean; fetch: () => Promise<unknown> } };
            if (message?.partial) await message.fetch();
          }
          await event.execute?.(...args);
        } catch (error) {
          log.error(`Event "${event.name}" failed:`, error);
          await options.onError?.(error, `event "${event.name}"`);
        }
      });
    }
  }

  /** Disconnects and closes everything. */
  async stop(): Promise<void> {
    log.info('Shutting down...');
    this.scheduler?.stop();
    clearInterval(this.activityTimer);
    for (const module of this.running) {
      try {
        await module.stop?.();
      } catch (error) {
        log.error(`Module "${module.name}" didn't stop properly:`, error);
      }
    }
    await this.client.destroy();
    closeDatabase();
    process.exit(0);
  }

  /** Catches mistakes that would otherwise fail silently. */
  private checkSetup(): void {
    const { registry, options, intents } = this;
    if (registry.prefixCommands.size && !options.prefix) {
      throw new SetupError("You have prefix commands but no prefix. Add one: createBot({ prefix: '!' }).");
    }
    for (const event of registry.events) {
      const needed = EVENT_INTENTS[event.name];
      if (needed && !needed.some((intent) => intents.includes(intent))) {
        throw new SetupError(`The "${event.name}" event never happens without the ${needed[0]} intent. Add it: createBot({ intents: ['${needed[0]}'] }).`);
      }
    }
    for (const definition of registry.other) {
      if (!options.modules?.some((module) => module.kinds?.includes(definition.kind))) {
        throw new SetupError(`${definition.kind} "${definition.name}" needs a module that isn't turned on. Add it to createBot({ modules: [...] }).`);
      }
    }
  }

  private async ready(client: Client<true>): Promise<void> {
    log.success(`${client.user.tag} is online in ${client.guilds.cache.size} server(s).`);
    try {
      const { owner } = await client.application.fetch();
      if (owner instanceof Team) for (const id of owner.members.keys()) this.ownerIds.add(id);
      else if (owner) this.ownerIds.add(owner.id);
      await this.registerCommands(client);
    } catch (error) {
      log.error("Couldn't add the slash commands:", error);
    }
    this.showActivity(client);
    for (const module of this.options.modules ?? []) {
      try {
        await module.start(client, this.registry.other.filter((definition) => module.kinds?.includes(definition.kind)));
        this.running.push(module);
      } catch (error) {
        log.error(`Module "${module.name}" couldn't start:`, error);
      }
    }
    // With shards, only the first one runs these. Otherwise everything would happen several times.
    if (!client.shard || client.shard.ids.includes(0)) {
      this.scheduler = new Scheduler(client, this.options.onError);
      this.scheduler.start(this.registry.tasks.values(), this.registry.timers);
      if (this.usesSavedCooldowns()) new Cooldowns().tidy();
    }
  }

  private usesSavedCooldowns(): boolean {
    const { commands, prefixCommands, contextMenus, buttons, selects, modals } = this.registry;
    return [commands, prefixCommands, contextMenus, buttons, selects, modals].some((map) => [...map.values()].some((d) => d.cooldown?.save));
  }

  private showActivity(client: Client<true>): void {
    const { activity = [], status = 'online' } = this.options;
    const list = Array.isArray(activity) ? activity : [activity];
    if (!list.length && !this.options.status) return;
    let turn = 0;
    const show = () => {
      const now = list[turn++ % list.length];
      const shown = typeof now === 'string' ? { type: ActivityType.Custom, name: 'Custom Status', state: now } : now && { ...now, type: ActivityType[now.type] };
      client.user.setPresence({ status, activities: shown ? [shown] : [] });
    };
    show();
    if (list.length > 1) this.activityTimer = setInterval(show, 60_000);
  }

  /** Tells Discord which slash commands and right-click menus exist. Replaces the old lists. */
  private async registerCommands(client: Client<true>): Promise<void> {
    const testServer = this.options.guildId ?? env('DISCORD_GUILD_ID');
    const firstShard = !client.shard || client.shard.ids.includes(0);
    const everywhere: AppCommand[] = [];
    const perServer = new Map<string, AppCommand[]>(testServer ? [[testServer, []]] : []);
    for (const command of [...this.registry.commands.values(), ...this.registry.contextMenus.values()]) {
      // Commands for DMs only work when they are added everywhere, even while testing.
      const servers = command.servers.length ? command.servers : testServer && !command.allowDMs ? [testServer] : [];
      if (!servers.length) everywhere.push(command);
      for (const id of servers) perServer.set(id, [...(perServer.get(id) ?? []), command]);
    }

    // Without a test server, also send an empty list, so removed commands disappear.
    if (firstShard && (everywhere.length || !testServer)) {
      const added = await client.application.commands.set(everywhere.map((command) => command.toJSON()));
      for (const { name, id } of added.values()) this.commandIds.set(name, id);
      log.info(`Added ${everywhere.length} command(s) to every server.`);
    }
    for (const [guildId, commands] of perServer) {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) {
        if (client.shard) continue; // another shard has this server
        const invite = `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands&permissions=8&guild_id=${guildId}`;
        log.warn(`The bot isn't in server ${guildId} yet, so its commands can't show up there. Invite it, then restart:\n${invite}`);
        continue;
      }
      // These two only exist for commands that are added everywhere.
      const added = await client.application.commands.set(commands.map((command) => ({ ...command.toJSON(), contexts: undefined, integration_types: undefined })), guildId);
      for (const { name, id } of added.values()) this.commandIds.set(name, id);
      log.info(`Added ${commands.length} command(s) to ${guild.name}.`);
    }
  }
}

/** Makes your bot. Call `.start()` to bring it online. */
export const createBot = (options?: BotOptions) => new Bot(options);
