import {
  ChannelSelectMenuBuilder,
  ChannelType,
  MentionableSelectMenuBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  type CacheType,
  type ChannelSelectMenuInteraction,
  type ComponentEmojiResolvable,
  type GuildBasedChannel,
  type MentionableSelectMenuInteraction,
  type Role,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
  type User,
  type UserSelectMenuInteraction,
} from 'discord.js';
import type { ComponentLimits, ComponentParamType } from '../customId.js';
import { SetupError } from '../errors.js';
import { ComponentDefinition, type ComponentParamValues, type CreateArgs } from './component.js';
import type { Tidy } from './definition.js';

/** For each type of menu: what the user picks, the interaction you get, and the menu you send. */
export interface SelectTypes<Where extends CacheType = 'cached'> {
  string: { value: string; interaction: StringSelectMenuInteraction<Where>; menu: StringSelectMenuBuilder };
  user: { value: User; interaction: UserSelectMenuInteraction<Where>; menu: UserSelectMenuBuilder };
  role: { value: Role; interaction: RoleSelectMenuInteraction<Where>; menu: RoleSelectMenuBuilder };
  /** Users and roles together. */
  mentionable: { value: User | Role; interaction: MentionableSelectMenuInteraction<Where>; menu: MentionableSelectMenuBuilder };
  channel: { value: GuildBasedChannel; interaction: ChannelSelectMenuInteraction<Where>; menu: ChannelSelectMenuBuilder };
}
export type SelectType = keyof SelectTypes;

export interface Choice {
  label: string;
  value: string;
  description?: string;
  emoji?: ComponentEmojiResolvable;
  /** Already picked when the menu opens. */
  default?: boolean;
}
/** 'Red' is short for { label: 'Red', value: 'Red' }. */
export const toChoice = (choice: string | Choice): Choice => (typeof choice === 'string' ? { label: choice, value: choice } : choice);

export interface SelectOptions extends ComponentLimits {
  placeholder?: string;
  options?: readonly (string | Choice)[];
  disabled?: boolean;
}

export class Select<Type extends SelectType = 'string', Params = {}, Where extends CacheType = 'cached'> extends ComponentDefinition {
  readonly kind = 'select menu';
  private readonly look: SelectOptions = {};
  private min = 1;
  private max = 1;
  private channelTypes: (keyof typeof ChannelType)[] = [];

  constructor(name: string, readonly type: Type) {
    super(name);
  }

  /** The text shown before anything is picked. */
  setPlaceholder(text: string): this {
    this.look.placeholder = text;
    return this;
  }

  /** What people can pick, for 'string' menus. */
  setOptions(...options: (string | Choice)[]): this {
    this.look.options = options;
    return this;
  }

  /** How many things people must pick at least, and can pick at most. */
  setAmount(min: number, max: number): this {
    this.min = min;
    this.max = max;
    return this;
  }

  /** Which channels to show, for 'channel' menus. */
  setChannelTypes(...types: (keyof typeof ChannelType)[]): this {
    this.channelTypes = types;
    return this;
  }

  /** Something the menu remembers, like a user ID. Give its value in `create`. */
  addParam<const K extends string, T extends ComponentParamType = 'string'>(
    name: K,
    type?: T,
  ): Select<Type, Tidy<Params & { [P in K]: ComponentParamValues[T] }>, Where> {
    if (name === 'values') throw new SetupError(`Select menu "${this.name}": "values" is already what the user picked. Use another name.`);
    this.pushParam(name, type ?? 'string');
    return this as any;
  }

  /** Also works in DMs. `interaction.guild` and `interaction.member` can be missing there. */
  setAllowDMs(): Select<Type, Params, CacheType> {
    this.allowDMs = true;
    return this as any;
  }

  /** What to do when someone picks something. `args.values` is the list of what they picked. */
  setExecute(run: (interaction: SelectTypes<Where>[Type]['interaction'], args: Tidy<{ values: SelectTypes[Type]['value'][] } & Params>) => unknown): this {
    this.execute = run;
    return this;
  }

  /** Makes a real menu you can send. Put it in a `row(...)`. */
  create(...args: CreateArgs<Params, SelectOptions>): SelectTypes[Type]['menu'] {
    const { params, options } = this.readCreateArgs<SelectOptions>(args);
    const look = { ...this.look, ...options };
    const menu = this.newMenu(look)
      .setCustomId(this.customId(params, options))
      .setMinValues(this.min)
      .setMaxValues(this.max)
      .setDisabled(look.disabled ?? false);
    if (look.placeholder) menu.setPlaceholder(look.placeholder);
    return menu;
  }

  private newMenu(look: SelectOptions) {
    if (this.type === 'user') return new UserSelectMenuBuilder();
    if (this.type === 'mentionable') return new MentionableSelectMenuBuilder();
    if (this.type === 'role') return new RoleSelectMenuBuilder();
    if (this.type === 'channel') return new ChannelSelectMenuBuilder().setChannelTypes(this.channelTypes.map((t) => ChannelType[t] as ChannelType));
    if (!look.options?.length) throw new SetupError(`Select menu "${this.name}" has nothing to pick from. Add .setOptions('One', 'Two').`);
    return new StringSelectMenuBuilder().setOptions(look.options.map(toChoice));
  }
}

/** Makes a dropdown menu. The type is what people pick: 'string' (your own options), 'user', 'role', 'mentionable' (users and roles) or 'channel'. */
export function createSelect(name: string): Select<'string'>;
export function createSelect<T extends SelectType>(name: string, type: T): Select<T>;
export function createSelect(name: string, type: SelectType = 'string'): Select<any> {
  return new Select(name, type);
}
