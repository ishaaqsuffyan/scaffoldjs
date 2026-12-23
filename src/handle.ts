import {
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type Message,
  type ModalSubmitInteraction,
  type RepliableInteraction,
} from 'discord.js';
import { checkAccess, type Person } from './access.js';
import type { Command } from './builders/command.js';
import type { ComponentDefinition } from './builders/component.js';
import type { UsableDefinition } from './builders/definition.js';
import type { Field } from './builders/modal.js';
import type { Param } from './builders/params.js';
import { Cooldowns } from './cooldowns.js';
import { customIdName, readCustomId } from './customId.js';
import { explainError, UserError } from './errors.js';
import type { Registry } from './loader.js';
import { log } from './log.js';
import { readPrefixArgs } from './prefixArgs.js';

export interface HandlerOptions {
  registry: Registry;
  ownerIds: ReadonlySet<string>;
  prefix?: string;
  onError?: (error: unknown, where: string) => unknown;
}

type CachedRepliable = RepliableInteraction<'cached'>;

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
    if (!interaction.inCachedGuild()) {
      if (interaction.isRepliable()) await tell(interaction, 'I only work in servers.');
      return;
    }
    const { registry } = this.options;
    if (interaction.isAutocomplete()) return this.autocomplete(interaction);

    if (interaction.isChatInputCommand()) {
      const command = registry.commands.get(interaction.commandName);
      if (!command) return this.unknown(interaction, `/${interaction.commandName}`);
      const sub = findSubcommand(command, interaction);
      const label = sub ? `/${command.name} ${sub.name}` : `/${command.name}`;
      const target = sub ?? command;
      // The rules of the command itself also count for its subcommands.
      return this.run(sub ? [command, sub] : [command], label, interaction, () => [readSlashArgs(interaction, target.params)]);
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
    const text = message.content.slice(prefix.length);
    const name = text.match(/^\S+/)?.[0].toLowerCase();
    const command = name && registry.prefixCommands.get(name);
    if (!command) return; // probably just someone chatting

    const label = prefix + command.name;
    try {
      const member = message.member ?? (await message.guild.members.fetch(message.author.id));
      const me = message.guild.members.me ?? (await message.guild.members.fetchMe());
      checkAccess(
        command,
        { member, permissions: message.channel.permissionsFor(member), botPermissions: message.channel.permissionsFor(me) },
        this.options.ownerIds,
      );
      const args = await readPrefixArgs(message, text.slice(name.length).trim(), command.params, command.usage(prefix));
      this.checkCooldown([command], label, member.id);
      await command.execute?.(message, args);
    } catch (error) {
      const reply = await this.failed(error, label);
      await message.reply(reply).catch(() => {});
    }
  }

  private async component<T extends ComponentDefinition>(
    map: Map<string, T>,
    interaction: Extract<CachedRepliable, { customId: string }>,
    readInput: (definition: T) => Record<string, unknown>,
  ): Promise<void> {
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

  /** The shared steps. The last of `definitions` is the one that runs. */
  private async run(definitions: UsableDefinition[], label: string, interaction: CachedRepliable, readArgs: () => unknown[]): Promise<void> {
    try {
      const person: Person = {
        member: interaction.member,
        permissions: interaction.memberPermissions,
        botPermissions: interaction.appPermissions,
      };
      for (const definition of definitions) checkAccess(definition, person, this.options.ownerIds);
      const args = readArgs();
      this.checkCooldown(definitions, label, interaction.user.id);

      await definitions.at(-1)!.execute?.(interaction, ...args);
      if (!interaction.replied && !interaction.deferred) {
        log.warn(`${label} finished without replying, so the user sees "interaction failed". Reply to it, and check for a missing "await".`);
      }
    } catch (error) {
      await tell(interaction, await this.failed(error, label));
    }
  }

  private checkCooldown(definitions: UsableDefinition[], label: string, userId: string): void {
    const cooldown = definitions.findLast((definition) => definition.cooldown)?.cooldown;
    const readyAt = cooldown && this.cooldowns.use(`${label}:${userId}`, cooldown);
    if (readyAt) throw new UserError(`Slow down! Try again <t:${Math.ceil(readyAt.getTime() / 1000)}:R>.`);
  }

  private async autocomplete(interaction: AutocompleteInteraction<'cached'>): Promise<void> {
    const command = this.options.registry.commands.get(interaction.commandName);
    const focused = interaction.options.getFocused(true);
    const suggest = command && (findSubcommand(command, interaction) ?? command).autocomplete.get(focused.name);
    if (!suggest) return;
    try {
      const suggestions = await suggest(String(focused.value), interaction);
      await interaction.respond(suggestions.slice(0, 25).map((s) => (typeof s === 'string' ? { name: s.slice(0, 100), value: s } : s)));
    } catch (error) {
      await this.failed(error, `Autocomplete for /${interaction.commandName} ${focused.name}`);
    }
  }

  private async unknown(interaction: CachedRepliable, label: string): Promise<void> {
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
async function tell(interaction: RepliableInteraction, content: string): Promise<void> {
  const message = { content, flags: MessageFlags.Ephemeral } as const;
  try {
    // After a public deferReply(), Discord would show our message to everyone. Remove the "thinking..." first.
    if (interaction.deferred && !interaction.replied && interaction.ephemeral === false) await interaction.deleteReply();
    if (interaction.replied || interaction.deferred) await interaction.followUp(message);
    else await interaction.reply(message);
  } catch (error) {
    if (!explainError(error)) log.error('Could not reply:', error);
  }
}

function findSubcommand(command: Command<any>, interaction: ChatInputCommandInteraction | AutocompleteInteraction): Command<any> | undefined {
  if (!command.subcommands.length) return undefined;
  const name = interaction.options.getSubcommand(false);
  return command.subcommands.find((sub) => sub.name === name);
}

function readSlashArgs({ options }: ChatInputCommandInteraction<'cached'>, params: Param[]): Record<string, unknown> {
  const readers: Record<Param['type'], (name: string) => unknown> = {
    string: (name) => options.getString(name),
    integer: (name) => options.getInteger(name),
    number: (name) => options.getNumber(name),
    boolean: (name) => options.getBoolean(name),
    user: (name) => options.getUser(name),
    member: (name) => options.getMember(name),
    role: (name) => options.getRole(name),
    channel: (name) => options.getChannel(name),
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

function readFields({ fields: input }: ModalSubmitInteraction<'cached'>, fields: Field[]): Record<string, unknown> {
  const list = (collection: { values(): Iterable<unknown> } | null) => (collection ? [...collection.values()] : []);
  const readers: Record<Field['type'], (name: string) => unknown> = {
    text: (name) => input.getTextInputValue(name),
    paragraph: (name) => input.getTextInputValue(name),
    select: (name) => [...input.getStringSelectValues(name)],
    radio: (name) => input.getRadioGroup(name) ?? undefined,
    checkbox: (name) => input.getCheckbox(name),
    file: (name) => list(input.getUploadedFiles(name)),
    user: (name) => list(input.getSelectedUsers(name)),
    role: (name) => list(input.getSelectedRoles(name)),
    channel: (name) => list(input.getSelectedChannels(name)),
  };
  return Object.fromEntries(fields.map((field) => [field.name, readers[field.type](field.name)]));
}
