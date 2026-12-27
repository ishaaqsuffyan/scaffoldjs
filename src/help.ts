import { EmbedBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { checkAccess } from './access.js';
import { getBot, type Bot } from './bot.js';
import { createCommand, type Command } from './builders/command.js';
import type { Param } from './builders/params.js';
import { UserError } from './errors.js';
import { chunk, paginate } from './replies.js';

interface Entry {
  /** What people type, like '/ticket close'. */
  name: string;
  /** Clickable in Discord. */
  shown: string;
  description: string;
  category: string;
  params: Param[];
}

/**
 * Makes a /help command that lists all your commands by itself.
 * People only see what they can use.
 */
export function createHelpCommand(options: { name?: string; description?: string; category?: string } = {}) {
  return createCommand(options.name ?? 'help')
    .setDescription(options.description ?? 'Shows what I can do')
    .setCategory(options.category ?? 'General')
    .addParam('command', 'string', { description: 'Learn more about one command' })
    .setAutocomplete('command', (typed, interaction) =>
      listCommands(getBot(interaction.client), interaction as never).map((entry) => entry.name).filter((name) => name.includes(typed.toLowerCase())),
    )
    .setExecute(async (interaction, { command }) => {
      const entries = listCommands(getBot(interaction.client), interaction);
      if (command) {
        const entry = entries.find(({ name }) => name === command || name.slice(1) === command);
        if (!entry) throw new UserError(`There is no command called \`${command}\`.`);
        await paginate(interaction, [details(entry)], { private: true });
        return;
      }
      const categories = [...new Set(entries.map((entry) => entry.category))].sort();
      const pages = categories.flatMap((category) =>
        chunk(entries.filter((entry) => entry.category === category), 10).map((some) =>
          new EmbedBuilder().setTitle(category).setColor('Blurple').setDescription(some.map((e) => `${e.shown}\n${e.description}`).join('\n\n')),
        ),
      );
      await paginate(interaction, pages, { private: true });
    });
}

function details(entry: Entry): EmbedBuilder {
  const params = entry.params.map((p) => `\`${p.name}\`${p.required ? '' : ' (optional)'}${p.description ? `: ${p.description}` : ''}`);
  const embed = new EmbedBuilder().setTitle(entry.name).setColor('Blurple').setDescription(`${entry.description}\n\n${entry.shown}`);
  return params.length ? embed.addFields({ name: 'What to fill in', value: params.join('\n').slice(0, 1024) }) : embed;
}

function listCommands(bot: Bot, interaction: ChatInputCommandInteraction<'cached'>): Entry[] {
  const { registry, commandIds, options } = bot;
  const canUse = (command: Command<any, any>) => {
    try {
      checkAccess(command, {
        userId: interaction.user.id,
        member: interaction.member,
        permissions: interaction.memberPermissions,
        // Things the bot can't do right now, or that must be bought, should still be listed.
        botPermissions: interaction.guild.members.me?.permissions.add(command.botPermissions) ?? interaction.appPermissions,
        bought: command.premium ? [command.premium] : [],
      }, bot.ownerIds);
      return !command.servers?.length || command.servers.includes(interaction.guildId);
    } catch {
      return false;
    }
  };

  const entries: Entry[] = [];
  for (const command of registry.commands.values()) {
    if (!canUse(command)) continue;
    const id = commandIds.get(command.name);
    const subcommands = command.allSubcommands();
    for (const [name, one] of subcommands.length ? subcommands : ([['', command]] as [string, Command<any, any>][])) {
      if (one !== command && !canUse(one)) continue;
      const full = [command.name, name].filter(Boolean).join(' ');
      entries.push({ name: `/${full}`, shown: id ? `</${full}:${id}>` : `**/${full}**`, description: one.description, category: command.category ?? 'General', params: one.params });
    }
  }
  if (options.prefix) {
    for (const command of new Set(registry.prefixCommands.values())) {
      if (!canUse(command as unknown as Command<any, any>)) continue;
      const usage = command.usage(options.prefix);
      entries.push({ name: options.prefix + command.name, shown: `\`${usage}\``, description: command.description || 'No description', category: command.category ?? 'General', params: command.params });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}
