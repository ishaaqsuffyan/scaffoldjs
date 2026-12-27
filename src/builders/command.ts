import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ChannelType,
  type APIApplicationCommandOption,
  type AutocompleteInteraction,
  type CacheType,
  type ChatInputCommandInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
} from 'discord.js';
import { SetupError } from '../errors.js';
import { AppCommand } from './appCommand.js';
import { Definition, type Tidy } from './definition.js';
import { addParamTo, checkName, choiceName, choiceValue, type Param, type ParamArg, type ParamOptions, type ParamType } from './params.js';

export type Suggestion = string | { name: string; value: string | number };
type AutocompleteFn<Where extends CacheType = 'cached'> = (
  query: string,
  interaction: AutocompleteInteraction<Where>,
) => readonly Suggestion[] | Promise<readonly Suggestion[]>;

const OPTION_TYPES = {
  string: ApplicationCommandOptionType.String,
  integer: ApplicationCommandOptionType.Integer,
  number: ApplicationCommandOptionType.Number,
  boolean: ApplicationCommandOptionType.Boolean,
  user: ApplicationCommandOptionType.User,
  member: ApplicationCommandOptionType.User,
  role: ApplicationCommandOptionType.Role,
  channel: ApplicationCommandOptionType.Channel,
  mentionable: ApplicationCommandOptionType.Mentionable,
  attachment: ApplicationCommandOptionType.Attachment,
} satisfies Record<ParamType, ApplicationCommandOptionType>;

/** A slash command, or one of its subcommands. `Args` is what `setExecute` receives, and grows with every `addParam`. */
export class Command<Args = {}, Where extends CacheType = 'cached'> extends AppCommand {
  readonly kind = 'command';
  description = '';
  readonly params: Param[] = [];
  readonly subcommands: Command<any, any>[] = [];
  readonly autocomplete = new Map<string, AutocompleteFn<any>>();
  readonly groups: SubcommandGroup[] = [];
  /** Shown as a heading in the help list. Normally the name of the folder. */
  category?: string;
  /** Whether this subcommand was added to a command. */
  used = false;

  constructor(readonly name: string, readonly isSubcommand = false) {
    super();
    checkName(name, 'Command');
  }

  /** Shown in Discord's command list. */
  setDescription(text: string): this {
    this.description = text;
    return this;
  }

  /** The heading this goes under in the help list. */
  setCategory(category: string): this {
    this.category = category;
    return this;
  }

  /** Adds something the user fills in. It arrives in the second argument of `setExecute`. */
  addParam<const K extends string, T extends ParamType, const O extends ParamOptions = {}>(
    name: K,
    type: T,
    options?: O,
  ): Command<Tidy<Args & { [P in K]: ParamArg<T, O> }>, Where> {
    addParamTo(this.params, { ...options, name, type }, `Command "${this.name}"`);
    return this as any;
  }

  /** Suggests values while the user types. Only the first 25 are shown. */
  setAutocomplete(param: keyof Args & string, suggest: AutocompleteFn<Where>): this {
    const found = this.params.find((p) => p.name === param);
    if (!found) throw new SetupError(`Command "${this.name}": add the param "${param}" before its autocomplete.`);
    if (!['string', 'integer', 'number'].includes(found.type) || found.choices) {
      throw new SetupError(`Command "${this.name}": "${param}" can't have autocomplete. It only works on text and numbers without choices.`);
    }
    this.autocomplete.set(param, suggest);
    return this;
  }

  /** Splits the command up, like `/ticket open` and `/ticket close`. Make them with `createSubcommand`. */
  addSubcommand(subcommand: Command<any, any>): this {
    if (!subcommand.isSubcommand) throw new SetupError(`Command "${this.name}": make subcommands with createSubcommand('${subcommand.name}').`);
    if (this.isSubcommand) throw new SetupError(`Subcommand "${this.name}" can't have subcommands of its own.`);
    subcommand.used = true;
    this.subcommands.push(subcommand);
    return this;
  }

  /** Adds subcommands under one more word, like `/config roles add`. Make it with `createSubcommandGroup`. */
  addSubcommandGroup(group: SubcommandGroup): this {
    if (this.isSubcommand) throw new SetupError(`Subcommand "${this.name}" can't have groups.`);
    group.used = true;
    this.groups.push(group);
    return this;
  }

  /** Every subcommand, with its full name: 'close', or 'roles add' when it's in a group. */
  allSubcommands(): [name: string, subcommand: Command<any, any>][] {
    return [
      ...this.subcommands.map((sub): [string, Command<any, any>] => [sub.name, sub]),
      ...this.groups.flatMap((group) => group.subcommands.map((sub): [string, Command<any, any>] => [`${group.name} ${sub.name}`, sub])),
    ];
  }

  /** Also works in DMs. `interaction.guild` and `interaction.member` can be missing there. */
  setAllowDMs(): Command<Args, CacheType> {
    this.allowDMs = true;
    return this as any;
  }

  /** Lets people add the bot to their own account and use this anywhere. Turn on "User Install" in the developer portal. */
  setUserInstall(): Command<Args, CacheType> {
    this.userInstall = true;
    return this.setAllowDMs();
  }

  /** What to do when someone uses the command. */
  setExecute(run: (interaction: ChatInputCommandInteraction<Where>, args: Args) => unknown): this {
    this.execute = run;
    return this;
  }

  override validate(): void {
    if (!this.description) throw new SetupError(`Command "${this.name}" needs a description. Add .setDescription('What it does').`);
    const subcommands = this.allSubcommands();
    if (subcommands.length === 0 && !this.groups.length) return super.validate();
    if (this.params.length || this.execute) {
      throw new SetupError(`Command "${this.name}" has subcommands, so put its params and setExecute on those instead.`);
    }
    this.checkDMs();
    this.checkServers();
    if (this.subcommands.length + this.groups.length > 25) throw new SetupError(`Command "${this.name}" has over 25 subcommands. Put some in a group.`);
    for (const group of this.groups) group.validate();
    for (const [name, subcommand] of subcommands) {
      if (subcommands.filter(([other]) => other === name).length > 1) throw new SetupError(`Command "${this.name}" has two subcommands called "${name}".`);
      // The whole command is either in DMs or not.
      subcommand.allowDMs = this.allowDMs;
      subcommand.validate();
    }
  }

  private optionsJSON(): APIApplicationCommandOption[] {
    return this.params.map((param) => {
      const option: Record<string, unknown> = {
        type: OPTION_TYPES[param.type],
        name: param.name,
        description: param.description ?? param.name,
        required: param.required ?? false,
      };
      if (param.choices) option.choices = param.choices.map((choice) => ({ name: choiceName(choice), value: choiceValue(choice) }));
      if (this.autocomplete.has(param.name)) option.autocomplete = true;
      if (param.channelTypes) option.channel_types = param.channelTypes.map((type) => ChannelType[type]);
      const [min, max] = param.type === 'string' ? ['min_length', 'max_length'] : ['min_value', 'max_value'];
      if (param.min !== undefined) option[min!] = param.min;
      if (param.max !== undefined) option[max!] = param.max;
      return option as unknown as APIApplicationCommandOption;
    });
  }

  /** How it looks inside another command. */
  subcommandJSON() {
    return {
      type: ApplicationCommandOptionType.Subcommand as const,
      name: this.name,
      description: this.description,
      ...this.translationsJSON(),
      options: this.optionsJSON() as never,
    };
  }

  /** The command in the shape Discord's API wants. */
  toJSON(): RESTPostAPIApplicationCommandsJSONBody {
    const nested = [...this.groups.map((group) => group.toJSON()), ...this.subcommands.map((sub) => sub.subcommandJSON())];
    return {
      type: ApplicationCommandType.ChatInput,
      name: this.name,
      description: this.description,
      ...this.translationsJSON(),
      options: nested.length ? nested : this.optionsJSON(),
      ...this.sharedJSON(),
    };
  }
}

/** Subcommands that belong together, like the 'roles' in `/config roles add`. */
export class SubcommandGroup extends Definition {
  readonly kind = 'subcommand group';
  description = '';
  used = false;
  readonly subcommands: Command<any, any>[] = [];

  constructor(readonly name: string) {
    super();
    checkName(name, 'Subcommand group');
  }

  setDescription(text: string): this {
    this.description = text;
    return this;
  }

  addSubcommand(subcommand: Command<any, any>): this {
    if (!subcommand.isSubcommand) throw new SetupError(`Group "${this.name}": make subcommands with createSubcommand('${subcommand.name}').`);
    subcommand.used = true;
    this.subcommands.push(subcommand);
    return this;
  }

  override validate(): void {
    if (!this.description) throw new SetupError(`Subcommand group "${this.name}" needs a description.`);
    if (!this.subcommands.length || this.subcommands.length > 25) throw new SetupError(`Subcommand group "${this.name}" needs 1 to 25 subcommands.`);
  }

  toJSON() {
    return {
      type: ApplicationCommandOptionType.SubcommandGroup as const,
      name: this.name,
      description: this.description,
      options: this.subcommands.map((sub) => sub.subcommandJSON()),
    };
  }
}

/** Makes a slash command, like `/ping`. */
export const createCommand = (name: string) => new Command(name);
/** Makes a subcommand. Add it to a command with `.addSubcommand(...)`. */
export const createSubcommand = (name: string) => new Command(name, true);
/** Makes a group of subcommands. Add it to a command with `.addSubcommandGroup(...)`. */
export const createSubcommandGroup = (name: string) => new SubcommandGroup(name);
