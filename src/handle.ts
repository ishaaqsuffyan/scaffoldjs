import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type Message,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from 'discord.js';
import { checkAccess, PremiumError, type Person } from './access.js';
import type { Command } from './builders/command.js';
import type { ComponentDefinition } from './builders/component.js';
import type { UsableDefinition } from './builders/definition.js';
import type { Field } from './builders/modal.js';
import type { Param } from './builders/params.js';
import type { PrefixCommand } from './builders/prefixCommand.js';
import { Cooldowns } from './cooldowns.js';
import { customIdName, readCustomId } from './customId.js';
import { explainError, UserError } from './errors.js';
import type { Registry } from './loader.js';
import { log } from './log.js';
import { readPrefixArgs } from './prefixArgs.js';
import { OWN_BUTTON } from './replies.js';

/** What is being used, for the `before` and `after` hooks. */
export interface UseInfo {
  /** Like '/ban', '!ping' or 'button "confirm_ban"'. */
  name: string;
  kind: string;
}
export interface UseResult extends UseInfo {
  /** False if it failed or was refused. */
  ok: boolean;
  /** How long it took, in milliseconds. */
  ms: number;
}
export interface Hooks {
  /** Runs before every command, button, menu and form. Return false to stop it, or throw a UserError to say why. */
  before?: (used: RepliableInteraction | Message<true>, info: UseInfo) => unknown;
  /** Runs after it. Good for statistics and logs. */
  after?: (used: RepliableInteraction | Message<true>, info: UseResult) => unknown;
  /** Runs when your code throws an error, after it is logged. */
  onError?: (error: unknown, where: string) => unknown;
}
export interface HandlerOptions extends Hooks {
  registry: Registry;
  ownerIds: ReadonlySet<string>;
  prefix?: string;
}

/**
 * Runs the right code when someone uses the bot. Everything takes the same steps:
 *
 *   1. find it   2. may they use it?   3. read their input   4. cooldown   5. run your code
 *
 * If a step fails, the user gets a private message saying why.
 */
export class Handler {
  private readonly cooldowns = new Cooldowns();
  private readonly alreadyWarned = new Set<string>();

  constructor(private readonly options: HandlerOptions) {}

  /** Slash commands, right-click menus, buttons, menus and forms. */
  async interaction(interaction: Interaction): Promise<void> {
    const { registry } = this.options;
    if (interaction.isAutocomplete()) return this.autocomplete(interaction);

    if (interaction.isChatInputCommand()) {
      const command = registry.commands.get(interaction.commandName);
      if (!command) return this.unknown(interaction, `/${interaction.commandName}`);
      const sub = findSubcommand(command, interaction);
      const label = `/${[command.name, sub?.[0]].filter(Boolean).join(' ')}`;
      const target = sub?.[1] ?? command;
      // The rules of the command itself also count for its subcommands.
      return this.run(sub ? [command, target] : [command], label, interaction, () => [readSlashArgs(interaction, target.params)]);
    }
    if (interaction.isUserContextMenuCommand() || interaction.isMessageContextMenuCommand()) {
      const menu = registry.contextMenus.get(interaction.commandName);
      if (!menu) return this.unknown(interaction, `"${interaction.commandName}"`);
      const target = interaction.isUserContextMenuCommand() ? interaction.targetUser : interaction.targetMessage;
      return this.run([menu], `context menu "${menu.name}"`, interaction, () => [target]);
    }

    if (interaction.isButton()) {
      return this.component(registry.buttons, interaction, () => ({}));
    }
    if (interaction.isAnySelectMenu()) {
      return this.component(registry.selects, interaction, () => {
        if (interaction.isUserSelectMenu()) return { values: [...interaction.users.values()] };
        if (interaction.isRoleSelectMenu()) return { values: [...interaction.roles.values()] };
        if (interaction.isMentionableSelectMenu()) return { values: [...interaction.users.values(), ...interaction.roles.values()] };
        if (interaction.isChannelSelectMenu()) return { values: [...interaction.channels.values()] };
        return { values: interaction.values };
      });
    }
    if (interaction.isModalSubmit()) {
      return this.component(registry.modals, interaction, (modal) => readFields(interaction, modal.fields));
    }
  }

  /** Prefix commands, like `!ping`. */
  async message(message: Message): Promise<void> {
    const { prefix, registry } = this.options;
    if (!prefix || message.author.bot || !message.inGuild() || !message.content.startsWith(prefix)) return;
    let text = message.content.slice(prefix.length);
    const name = text.match(/^\S+/)?.[0].toLowerCase();
    let command = name ? registry.prefixCommands.get(name) : undefined;
    if (!command || !name) return; // probably just someone chatting

    let label = prefix + command.name;
    text = text.slice(name.length).trim();
    const chain = [command];
    const problem = await this.steps(message, { name: label, kind: command.kind }, async () => {
      while (command!.subcommands.length) {
        const word = text.match(/^\S+/)?.[0].toLowerCase();
        const sub: PrefixCommand<any> | undefined = command!.subcommands.find((s) => word && (s.name === word || s.aliases.includes(word)));
        if (!sub) {
          if (command!.execute) break;
          throw new UserError(`Use it like this: \`${command!.usage(prefix)}\``);
        }
        command = sub;
        chain.push(sub);
        label += ` ${sub.name}`;
        text = text.slice(word!.length).trim();
      }
      const member = message.member ?? (await message.guild.members.fetch(message.author.id));
      const me = message.guild.members.me ?? (await message.guild.members.fetchMe());
      const person: Person = { userId: member.id, member, permissions: message.channel.permissionsFor(member), botPermissions: message.channel.permissionsFor(me) };
      for (const definition of chain) checkAccess(definition, person, this.options.ownerIds);

      const usage = command!.usage(label.slice(0, label.length - command!.name.length));
      const args = await readPrefixArgs(message, text, command!.params, usage);
      return () => {
        this.checkCooldown(chain, label, message.author.id, message.guildId, message.channelId);
        return command!.execute?.(message, args);
      };
    });
    if (problem) await message.reply(problem.message).catch(() => {});
  }

  private async component<T extends ComponentDefinition>(
    map: Map<string, T>,
    interaction: Extract<RepliableInteraction, { customId: string }>,
    readInput: (definition: T) => Record<string, unknown>,
  ): Promise<void> {
    if (interaction.customId.startsWith(OWN_BUTTON)) return; // paginate and confirm take care of these
    const name = customIdName(interaction.customId);
    const definition = map.get(name);
    if (!definition) {
      // Not always a mistake: discord.js collectors handle their own buttons.
      if (!this.alreadyWarned.has(name)) log.warn(`Someone used "${name}", but no file has a component with that name. (Fine if you use a collector for it.)`);
      this.alreadyWarned.add(name);
      return;
    }
    return this.run([definition], `${definition.kind} "${name}"`, interaction, () => {
      const read = readCustomId(interaction.customId, definition.params, interaction.user.id);
      if (!read.ok) throw new UserError(read.reason);
      return [{ ...read.values, ...readInput(definition) }];
    });
  }

  /** The steps for interactions. The last of `definitions` is the one that runs. */
  private async run(definitions: UsableDefinition[], label: string, interaction: RepliableInteraction, readArgs: () => unknown[]): Promise<void> {
    const problem = await this.steps(interaction, { name: label, kind: definitions[0]!.kind }, () => {
      const person: Person = {
        userId: interaction.user.id,
        member: interaction.inCachedGuild() ? interaction.member : undefined,
        permissions: interaction.memberPermissions,
        botPermissions: interaction.appPermissions,
        bought: interaction.entitlements.filter((entitlement) => entitlement.isActive()).map((entitlement) => entitlement.skuId),
      };
      for (const definition of definitions) checkAccess(definition, person, this.options.ownerIds);
      const args = readArgs();
      return async () => {
        this.checkCooldown(definitions, label, interaction.user.id, interaction.guildId, interaction.channelId);
        await definitions.at(-1)!.execute?.(interaction, ...args);
        if (!interaction.replied && !interaction.deferred) {
          log.warn(`${label} finished without replying, so the user sees "interaction failed". Reply to it, and check for a missing "await".`);
        }
      };
    });
    if (problem) await tell(interaction, problem.message, problem.skuId);
  }

  /** Prepares, asks the `before` hook, runs, and tells the `after` hook. Returns what to tell the user if it went wrong. */
  private async steps(
    used: RepliableInteraction | Message<true>,
    info: UseInfo,
    prepare: () => (() => unknown) | Promise<() => unknown>,
  ): Promise<{ message: string; skuId?: string } | undefined> {
    const started = Date.now();
    let problem: { message: string; skuId?: string } | undefined;
    try {
      const go = await prepare();
      if ((await this.options.before?.(used, info)) === false) throw new UserError("You can't use this right now.");
      await go();
    } catch (error) {
      problem = { message: await this.failed(error, info.name), skuId: error instanceof PremiumError ? error.skuId : undefined };
    }
    try {
      await this.options.after?.(used, { ...info, ok: !problem, ms: Date.now() - started });
    } catch (error) {
      log.error('Your after hook failed:', error);
    }
    return problem;
  }

  private checkCooldown(definitions: UsableDefinition[], label: string, userId: string, guildId: string | null, channelId: string | null): void {
    const rule = definitions.findLast((definition) => definition.cooldown)?.cooldown;
    if (!rule) return;
    const who = { user: userId, server: guildId ?? userId, channel: channelId ?? userId, everyone: '' }[rule.per];
    const readyAt = this.cooldowns.use(`${label}:${rule.per}:${who}`, rule);
    if (readyAt) throw new UserError(`Slow down! Try again <t:${Math.ceil(readyAt.getTime() / 1000)}:R>.`);
  }

  private async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const command = this.options.registry.commands.get(interaction.commandName);
    const focused = interaction.options.getFocused(true);
    const suggest = command && (findSubcommand(command, interaction)?.[1] ?? command).autocomplete.get(focused.name);
    if (!suggest) return;
    try {
      const suggestions = await suggest(String(focused.value), interaction);
      await interaction.respond(suggestions.slice(0, 25).map((s) => (typeof s === 'string' ? { name: s.slice(0, 100), value: s } : s)));
    } catch (error) {
      await this.failed(error, `Autocomplete for /${interaction.commandName} ${focused.name}`);
    }
  }

  private async unknown(interaction: RepliableInteraction, label: string): Promise<void> {
    log.warn(`Someone used ${label}, but this bot has no file for it. It may be left over from an older version.`);
    await tell(interaction, 'This command no longer exists.');
  }

  /** Logs real errors, and returns what to tell the user. */
  private async failed(error: unknown, where: string): Promise<string> {
    if (error instanceof UserError) return error.message;
    log.error(`${where} failed:`, error);
    try {
      await this.options.onError?.(error, where);
    } catch (second) {
      log.error('Your onError failed too:', second);
    }
    return 'Something went wrong. Please try again later.';
  }
}

/** Sends a message only this user can see, whether or not we already replied. */
async function tell(interaction: RepliableInteraction, content: string, skuId?: string): Promise<void> {
  const buy = skuId && new ButtonBuilder().setStyle(ButtonStyle.Premium).setSKUId(skuId);
  const components = buy ? [new ActionRowBuilder<ButtonBuilder>().addComponents(buy)] : [];
  const message = { content, components, flags: MessageFlags.Ephemeral } as const;
  try {
    // After a public deferReply(), Discord would show our message to everyone. Remove the "thinking..." first.
    if (interaction.deferred && !interaction.replied && interaction.ephemeral === false) await interaction.deleteReply();
    if (interaction.replied || interaction.deferred) await interaction.followUp(message);
    else await interaction.reply(message);
  } catch (error) {
    if (!explainError(error)) log.error('Could not reply:', error);
  }
}

function findSubcommand(command: Command<any, any>, interaction: ChatInputCommandInteraction | AutocompleteInteraction) {
  const sub = interaction.options.getSubcommand(false);
  if (!sub) return undefined;
  const name = [interaction.options.getSubcommandGroup(false), sub].filter(Boolean).join(' ');
  return command.allSubcommands().find(([full]) => full === name);
}

function readSlashArgs({ options }: ChatInputCommandInteraction, params: Param[]): Record<string, unknown> {
  const readers: Record<Param['type'], (name: string) => unknown> = {
    string: (name) => options.getString(name),
    integer: (name) => options.getInteger(name),
    number: (name) => options.getNumber(name),
    boolean: (name) => options.getBoolean(name),
    user: (name) => options.getUser(name),
    member: (name) => options.getMember(name),
    role: (name) => options.getRole(name),
    channel: (name) => options.getChannel(name),
    mentionable: (name) => options.getMentionable(name),
    attachment: (name) => options.getAttachment(name),
  };
  return Object.fromEntries(
    params.map((param) => {
      const value = readers[param.type](param.name) ?? undefined;
      // Discord lets you pick people who already left the server.
      if (param.type === 'member' && !value && options.getUser(param.name)) throw new UserError("That user isn't in this server.");
      return [param.name, value];
    }),
  );
}

function readFields({ fields: input }: ModalSubmitInteraction, fields: Field[]): Record<string, unknown> {
  const list = (collection: { values(): Iterable<unknown> } | null) => (collection ? [...collection.values()] : []);
  const readers: Record<Field['type'], (name: string) => unknown> = {
    text: (name) => input.getTextInputValue(name),
    paragraph: (name) => input.getTextInputValue(name),
    select: (name) => [...input.getStringSelectValues(name)],
    radio: (name) => input.getRadioGroup(name) ?? undefined,
    checkbox: (name) => input.getCheckbox(name),
    checkboxes: (name) => [...input.getCheckboxGroup(name)],
    file: (name) => list(input.getUploadedFiles(name)),
    user: (name) => list(input.getSelectedUsers(name)),
    role: (name) => list(input.getSelectedRoles(name)),
    channel: (name) => list(input.getSelectedChannels(name)),
  };
  return Object.fromEntries(fields.map((field) => [field.name, readers[field.type](field.name)]));
}
