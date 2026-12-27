import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MessageFlags,
  resolveColor,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type ColorResolvable,
} from 'discord.js';

/*
 * Discord's newer way to build messages (they call it Components V2). You stack parts on top of
 * each other, and can put buttons and pictures between text. These messages can't have normal
 * content or embeds.
 *
 *   await interaction.reply(layout(
 *     box({ color: 'Blurple' }, text('# Hello'), line(), section('Click it', button)),
 *   ));
 */
type BoxPart = TextDisplayBuilder | SectionBuilder | SeparatorBuilder | MediaGalleryBuilder | FileBuilder | ActionRowBuilder<any>;
export type LayoutPart = BoxPart | ContainerBuilder;
const toPart = <T>(part: T | string) => (typeof part === 'string' ? text(part) : part);

/** Makes a message out of parts. A plain string is short for `text(...)`. */
export const layout = (...parts: (LayoutPart | string)[]) => ({ components: parts.map(toPart) as LayoutPart[], flags: MessageFlags.IsComponentsV2 as const });

/** The same, but only the user sees it. */
export const privateLayout = (...parts: (LayoutPart | string)[]) => ({
  components: parts.map(toPart) as LayoutPart[],
  flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const,
});

/** A box around other parts, with an optional coloured edge. `spoiler` hides it until clicked. */
export function box(options: { color?: ColorResolvable; spoiler?: boolean }, ...parts: (BoxPart | string)[]): ContainerBuilder {
  const container = new ContainerBuilder().setSpoiler(options.spoiler ?? false);
  if (options.color !== undefined) container.setAccentColor(resolveColor(options.color));
  container.components.push(...(parts.map(toPart) as ContainerBuilder['components']));
  return container;
}

/** Text. Markdown works: '# Title', '**bold**', '-# small'. */
export const text = (content: string) => new TextDisplayBuilder().setContent(content);

/** Text with a button, or a small picture (a link), next to it. */
export function section(content: string, side: ButtonBuilder | string): SectionBuilder {
  const part = new SectionBuilder().addTextDisplayComponents(text(content));
  return typeof side === 'string' ? part.setThumbnailAccessory(new ThumbnailBuilder().setURL(side)) : part.setButtonAccessory(side);
}

/** Up to 10 pictures or videos. */
export const gallery = (...urls: string[]) => new MediaGalleryBuilder().addItems(urls.map((url) => ({ media: { url } })));

/** A line between parts. */
export const line = (options: { visible?: boolean; big?: boolean } = {}) =>
  new SeparatorBuilder().setDivider(options.visible ?? true).setSpacing(options.big ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

/** A file you also send in `files`, by name: `file('report.txt')`. */
export const file = (name: string) => new FileBuilder().setURL(`attachment://${name}`);

/** A button that opens a website. It needs no file in components. */
export const linkButton = (label: string, url: string) => new ButtonBuilder().setLabel(label).setURL(url).setStyle(ButtonStyle.Link);
