import { dirname } from 'node:path';
import { Client, Events, GatewayIntentBits, Team, type ClientOptions, type GatewayIntentsString } from 'discord.js';
import { EVENT_INTENTS } from './builders/event.js';
import { env } from './env.js';
import { explainError, SetupError } from './errors.js';
import { Handler } from './handle.js';
import { loadFolder, Registry } from './loader.js';
import { log } from './log.js';
import type { BotModule } from './module.js';

export interface BotOptions {
  /** What the bot wants to hear about. 'Guilds' is always on. */
  intents?: GatewayIntentsString[];
  /** Turns on prefix commands, like '!'. Also turns on the intents they need. */
  prefix?: string;
  /** Add-ons, like `erlc()`. */
  modules?: BotModule[];
  /** Runs when your code throws an error, after it is logged. */
  onError?: (error: unknown, where: string) => unknown;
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

export class Bot {
  /** The normal discord.js client. */
  readonly client: Client;
  readonly intents: GatewayIntentsString[];
  registry = new Registry();
  private readonly ownerIds = new Set<string>();
  private readonly running: BotModule[] = [];

  constructor(readonly options: BotOptions = {}) {
    const forPrefix: GatewayIntentsString[] = options.prefix ? ['GuildMessages', 'MessageContent'] : [];
    this.intents = [...new Set<GatewayIntentsString>(['Guilds', ...forPrefix, ...(options.intents ?? [])])];
    this.client = new Client({
      // Stops people from making the bot ping @everyone by typing it into a command.
      allowedMentions: { parse: ['users', 'roles'], repliedUser: true },
      ...options.clientOptions,
      intents: this.intents.map((name) => GatewayIntentBits[name]),
    });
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

    const handler = new Handler({ registry: this.registry, ownerIds: this.ownerIds, prefix: options.prefix, onError: options.onError });
    client.on(Events.InteractionCreate, (interaction) => void handler.interaction(interaction));
    client.on(Events.MessageCreate, (message) => void handler.message(message));
    client.on(Events.Error, (error) => log.error('Discord connection error:', error));
    client.once(Events.ClientReady, (ready) => void this.ready(ready));

    for (const event of this.registry.events) {
      client[event.once ? 'once' : 'on'](event.name, async (...args) => {
        try {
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
    for (const module of this.running) {
      try {
        await module.stop?.();
      } catch (error) {
        log.error(`Module "${module.name}" didn't stop properly:`, error);
      }
    }
    await this.client.destroy();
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
    for (const module of this.options.modules ?? []) {
      try {
        await module.start(client, this.registry.other.filter((definition) => module.kinds?.includes(definition.kind)));
        this.running.push(module);
      } catch (error) {
        log.error(`Module "${module.name}" couldn't start:`, error);
      }
    }
  }

  /** Tells Discord which slash commands and right-click menus exist. Replaces the old list. */
  private async registerCommands(client: Client<true>): Promise<void> {
    const commands = [...this.registry.commands.values(), ...this.registry.contextMenus.values()].map((command) => command.toJSON());
    const guildId = this.options.guildId ?? env('DISCORD_GUILD_ID');
    if (guildId && !client.guilds.cache.has(guildId)) {
      const invite = `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands&permissions=8&guild_id=${guildId}`;
      log.warn(`The bot isn't in server ${guildId} yet, so its commands can't show up there. Invite it, then restart:\n${invite}`);
      return;
    }
    if (guildId) await client.application.commands.set(commands, guildId);
    else await client.application.commands.set(commands);
    log.info(`Added ${commands.length} command(s) to ${guildId ? client.guilds.cache.get(guildId)!.name : 'every server'}.`);
  }
}

/** Makes your bot. Call `.start()` to bring it online. */
export const createBot = (options?: BotOptions) => new Bot(options);
