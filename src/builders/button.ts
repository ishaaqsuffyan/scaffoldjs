import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ButtonInteraction, type CacheType, type ComponentEmojiResolvable, type MessageActionRowComponentBuilder } from 'discord.js';
import type { ComponentLimits, ComponentParamType } from '../customId.js';
import { ComponentDefinition, type ComponentParamValues, type CreateArgs } from './component.js';
import type { Tidy } from './definition.js';

export type ButtonColor = 'Primary' | 'Secondary' | 'Success' | 'Danger';
export interface ButtonOptions extends ComponentLimits {
  label?: string;
  style?: ButtonColor;
  emoji?: ComponentEmojiResolvable;
  disabled?: boolean;
}

export class Button<Params = {}, Where extends CacheType = 'cached'> extends ComponentDefinition {
  readonly kind = 'button';
  private readonly look: ButtonOptions = {};

  setLabel(label: string): this {
    this.look.label = label;
    return this;
  }

  /** 'Primary' is blurple, 'Secondary' grey, 'Success' green and 'Danger' red. */
  setStyle(style: ButtonColor): this {
    this.look.style = style;
    return this;
  }

  setEmoji(emoji: ComponentEmojiResolvable): this {
    this.look.emoji = emoji;
    return this;
  }

  /** Something the button remembers, like a user ID. Give its value in `create`. */
  addParam<const K extends string, T extends ComponentParamType = 'string'>(
    name: K,
    type?: T,
  ): Button<Tidy<Params & { [P in K]: ComponentParamValues[T] }>, Where> {
    this.pushParam(name, type ?? 'string');
    return this as any;
  }

  /** Also works in DMs. `interaction.guild` and `interaction.member` can be missing there. */
  setAllowDMs(): Button<Params, CacheType> {
    this.allowDMs = true;
    return this as any;
  }

  /** What to do when someone clicks the button. */
  setExecute(run: (interaction: ButtonInteraction<Where>, args: Params) => unknown): this {
    this.execute = run;
    return this;
  }

  /** Makes a real button you can send. Put it in a `row(...)`. */
  create(...args: CreateArgs<Params, ButtonOptions>): ButtonBuilder {
    const { params, options } = this.readCreateArgs<ButtonOptions>(args);
    const look = { ...this.look, ...options };
    const button = new ButtonBuilder()
      .setCustomId(this.customId(params, options))
      .setStyle(ButtonStyle[look.style ?? 'Primary'])
      .setDisabled(look.disabled ?? false);
    if (look.emoji) button.setEmoji(look.emoji);
    if (look.label || !look.emoji) button.setLabel(look.label ?? this.name);
    return button;
  }
}

/** Makes a button. The name must be different from your other buttons. */
export const createButton = (name: string) => new Button(name);

/** Puts up to 5 buttons, or 1 menu, on one line: `components: [row(yes, no)]`. */
export function row<T extends MessageActionRowComponentBuilder>(...components: T[]): ActionRowBuilder<T> {
  return new ActionRowBuilder<T>().addComponents(...components);
}
