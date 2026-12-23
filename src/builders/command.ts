import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  PermissionsBitField,
  type APIApplicationCommandOption,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
} from 'discord.js';
import { SetupError } from '../errors.js';
import { UsableDefinition, type Tidy } from './definition.js';
import { addParamTo, checkName, type Param, type ParamArg, type ParamOptions, type ParamType } from './params.js';

export type Suggestion = string | { name: string; value: string | number };
type AutocompleteFn = (
  query: string,
  interaction: AutocompleteInteraction<'cached'>,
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
  attachment: ApplicationCommandOptionType.Attachment,
} satisfies Record<ParamType, ApplicationCommandOptionType>;

/** A slash command, or one of its subcommands. `Args` is what `setExecute` receives, and grows with every `addParam`. */
export class Command<Args = {}> extends UsableDefinition {
  readonly kind = 'command';
  description = '';
  readonly params: Param[] = [];
  readonly subcommands: Command<any>[] = [];
  readonly autocomplete = new Map<string, AutocompleteFn>();
  /** The command this subcommand belongs to. */
  parent?: Command<any>;

  constructor(readonly name: string, readonly isSubcommand = false) {
    super();
    checkName(name, 'Command');
  }

  /** Shown in Discord's command list. */
  setDescription(text: string): this {
    this.description = text;
    return this;
  }

  /** Adds something the user fills in. It arrives in the second argument of `setExecute`. */
  addParam<const K extends string, T extends ParamType, const O extends ParamOptions = {}>(
    name: K,
    type: T,
    options?: O,
  ): Command<Tidy<Args & { [P in K]: ParamArg<T, O> }>> {
    addParamTo(this.params, { ...options, name, type }, `Command "${this.name}"`);
    return this as any;
  }

  /** Suggests values while the user types. Only the first 25 are shown. */
  setAutocomplete(param: keyof Args & string, suggest: AutocompleteFn): this {
    const found = this.params.find((p) => p.name === param);
    if (!found) throw new SetupError(`Command "${this.name}": add the param "${param}" before its autocomplete.`);
    if (!['string', 'integer', 'number'].includes(found.type) || found.choices) {
      throw new SetupError(`Command "${this.name}": "${param}" can't have autocomplete. It only works on text and numbers without choices.`);
    }
    this.autocomplete.set(param, suggest);
    return this;
  }

  /** Splits the command up, like `/ticket open` and `/ticket close`. Make them with `createSubcommand`. */
  addSubcommand(subcommand: Command<any>): this {
    if (!subcommand.isSubcommand) throw new SetupError(`Command "${this.name}": make subcommands with createSubcommand('${subcommand.name}').`);
    if (this.isSubcommand) throw new SetupError(`Subcommand "${this.name}" can't have subcommands of its own.`);
    subcommand.parent = this;
    this.subcommands.push(subcommand);
    return this;
  }

  /** What to do when someone uses the command. */
  setExecute(run: (interaction: ChatInputCommandInteraction<'cached'>, args: Args) => unknown): this {
    this.execute = run;
    return this;
  }

  override validate(): void {
    if (!this.description) throw new SetupError(`Command "${this.name}" needs a description. Add .setDescription('What it does').`);
    if (this.subcommands.length === 0) return super.validate();
    if (this.params.length || this.execute) {
      throw new SetupError(`Command "${this.name}" has subcommands, so put its params and setExecute on those instead.`);
    }
    for (const subcommand of this.subcommands) subcommand.validate();
  }

  private optionsJSON(): APIApplicationCommandOption[] {
    return this.params.map((param) => {
      const option: Record<string, unknown> = {
        type: OPTION_TYPES[param.type],
        name: param.name,
        description: param.description ?? param.name,
        required: param.required ?? false,
      };
      if (param.choices) option.choices = param.choices.map((value) => ({ name: String(value), value }));
      if (this.autocomplete.has(param.name)) option.autocomplete = true;
      const [min, max] = param.type === 'string' ? ['min_length', 'max_length'] : ['min_value', 'max_value'];
      if (param.min !== undefined) option[min!] = param.min;
      if (param.max !== undefined) option[max!] = param.max;
      return option as unknown as APIApplicationCommandOption;
    });
  }

  /** The command in the shape Discord's API wants. */
  toJSON(): RESTPostAPIApplicationCommandsJSONBody {
    return {
      type: ApplicationCommandType.ChatInput,
      name: this.name,
      description: this.description,
      options: this.subcommands.length
        ? this.subcommands.map((sub) => ({
            type: ApplicationCommandOptionType.Subcommand,
            name: sub.name,
            description: sub.description,
            options: sub.optionsJSON() as never,
          }))
        : this.optionsJSON(),
      // Hides the command from people who can't use it.
      default_member_permissions: this.userPermissions.length ? PermissionsBitField.resolve(this.userPermissions).toString() : null,
      contexts: [0], // servers only, not DMs
    };
  }
}

/** Makes a slash command, like `/ping`. */
export const createCommand = (name: string) => new Command(name);
/** Makes a subcommand. Add it to a command with `.addSubcommand(...)`. */
export const createSubcommand = (name: string) => new Command(name, true);
