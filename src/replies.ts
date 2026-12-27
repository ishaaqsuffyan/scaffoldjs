import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Message,
  MessageFlags,
  type BaseMessageOptions,
  type ButtonInteraction,
  type RepliableInteraction,
  type SendableChannels,
} from 'discord.js';
import { durationOrThrow } from './duration.js';
import { SetupError } from './errors.js';

/** Buttons that start with this are handled right here, not by a file in components. */
export const OWN_BUTTON = '~';
const button = (id: string, label: string, style: ButtonStyle, disabled = false) =>
  new ButtonBuilder().setCustomId(OWN_BUTTON + id).setLabel(label).setStyle(style).setDisabled(disabled);
const buttons = (...all: ButtonBuilder[]) => [new ActionRowBuilder<ButtonBuilder>().addComponents(all)];

type Target = RepliableInteraction | Message;
const userOf = (target: Target) => (target instanceof Message ? target.author : target.user);

/** Answers an interaction or a message, whatever state it's in, and returns our message and a way to change it. */
async function answer(target: Target, content: BaseMessageOptions, isPrivate: boolean) {
  if (target instanceof Message) {
    const message = await target.reply(content);
    return { message, edit: (change: BaseMessageOptions) => message.edit(change) };
  }
  const edit = (change: BaseMessageOptions) => target.editReply(change);
  if (target.replied || target.deferred) return { message: await edit(content), edit };
  const response = await target.reply({ ...content, flags: isPrivate ? MessageFlags.Ephemeral : undefined, withResponse: true });
  const message = response.resource?.message;
  if (!message) throw new Error('Discord did not send the message back.');
  return { message, edit };
}

async function onlyFor(userId: string, click: ButtonInteraction): Promise<boolean> {
  if (click.user.id === userId) return true;
  await click.reply({ content: "This isn't for you.", flags: MessageFlags.Ephemeral });
  return false;
}

export type Page = string | EmbedBuilder;
export interface PaginateOptions {
  /** Which page to show first. Starts at 1. */
  start?: number;
  /** The buttons go away when nobody clicked for this long. */
  time?: string;
  /** Only the user can see it. */
  private?: boolean;
}

/** Shows a list of pages with Back and Next buttons. Works with an interaction or a message. */
export async function paginate(target: Target, pages: Page[], options: PaginateOptions = {}): Promise<void> {
  if (!pages.length) throw new SetupError('paginate needs at least one page. Check for an empty list first.');
  const idle = durationOrThrow(options.time ?? '2m', 'paginate time');
  let page = Math.min(Math.max((options.start ?? 1) - 1, 0), pages.length - 1);
  const show = (): BaseMessageOptions => {
    const now = pages[page]!;
    const last = pages.length - 1;
    return {
      ...(typeof now === 'string' ? { content: now, embeds: [] } : { content: '', embeds: [now] }),
      components: last === 0 ? [] : buttons(
        button('back', 'Back', ButtonStyle.Secondary, page === 0),
        button('page', `${page + 1} / ${pages.length}`, ButtonStyle.Secondary, true),
        button('next', 'Next', ButtonStyle.Secondary, page === last),
      ),
    };
  };

  const { message, edit } = await answer(target, show(), options.private ?? false);
  if (pages.length === 1) return;
  const collector = message.createMessageComponentCollector({ idle });
  collector.on('collect', async (click) => {
    try {
      if (!click.isButton() || !(await onlyFor(userOf(target).id, click))) return;
      page = Math.min(Math.max(page + (click.customId === `${OWN_BUTTON}next` ? 1 : -1), 0), pages.length - 1);
      await click.update(show());
    } catch {
      // The message was deleted, or Discord was too slow. Clicking again is all anyone can do.
    }
  });
  collector.on('end', () => void edit({ components: [] }).catch(() => {}));
}

export interface ConfirmOptions {
  yes?: string;
  no?: string;
  /** No answer after this long counts as no. */
  time?: string;
  /** Only the user can see it. Normally true. */
  private?: boolean;
}

/**
 * Asks a yes or no question, and waits for the answer.
 *
 *   if (!(await confirm(interaction, 'Delete everything?'))) return;
 *   await interaction.editReply('Deleted!');
 */
export async function confirm(target: Target, question: string, options: ConfirmOptions = {}): Promise<boolean> {
  const time = durationOrThrow(options.time ?? '30s', 'confirm time');
  const { message, edit } = await answer(
    target,
    { content: question, embeds: [], components: buttons(button('yes', options.yes ?? 'Yes', ButtonStyle.Danger), button('no', options.no ?? 'No', ButtonStyle.Secondary)) },
    options.private ?? true,
  );
  return new Promise((resolve) => {
    let result = false;
    const collector = message.createMessageComponentCollector({ time });
    collector.on('collect', async (click) => {
      try {
        if (!click.isButton() || !(await onlyFor(userOf(target).id, click))) return;
        result = click.customId === `${OWN_BUTTON}yes`;
        await click.update({ content: result ? question : 'Cancelled.', components: [] });
      } catch {
        result = false; // we can't show what happens, so better do nothing
      }
      collector.stop('answered');
    });
    collector.on('end', async (_, reason) => {
      if (reason !== 'answered') await edit({ content: 'Cancelled, because there was no answer.', components: [] }).catch(() => {});
      resolve(result);
    });
  });
}

/** Waits until someone sends a message in a channel. Returns undefined if they take too long. Needs the MessageContent intent. */
export async function waitForMessage(channel: SendableChannels, userId: string, time = '1m'): Promise<Message | undefined> {
  const found = await channel.awaitMessages({ filter: (message) => message.author.id === userId, max: 1, time: durationOrThrow(time, 'waitForMessage time') });
  return found.first();
}

/** Cuts a list into smaller lists: `chunk(names, 10)`. Handy for pages. */
export function chunk<T>(list: readonly T[], size: number): T[][] {
  if (!(size >= 1)) throw new SetupError('chunk needs a size of 1 or more.');
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}
