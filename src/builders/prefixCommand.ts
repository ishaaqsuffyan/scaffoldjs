import type { Message } from 'discord.js';
import { SetupError } from '../errors.js';
import { UsableDefinition, type Tidy } from './definition.js';
import { addParamTo, checkName, type Param, type ParamArg, type ParamOptions, type ParamType } from './params.js';

export interface PrefixParamOptions extends ParamOptions {
  /** Takes the whole rest of the message, spaces included. Only for the last param, and only text. */
  rest?: boolean;
}

/** A command typed as a normal message, like `!ping`. */
export class PrefixCommand<Args = {}> extends UsableDefinition {
  readonly kind = 'prefix command';
  description = '';
  readonly params: Param[] = [];
  readonly aliases: string[] = [];
  readonly subcommands: PrefixCommand<any>[] = [];
  /** Shown as a heading in the help list. Normally the name of the folder. */
  category?: string;

  constructor(readonly name: string) {
    super();
    checkName(name, 'Prefix command');
  }

  setDescription(text: string): this {
    this.description = text;
    return this;
  }

  /** The heading this goes under in the help list. */
  setCategory(category: string): this {
    this.category = category;
    return this;
  }

  /** Other names for the same command. */
  addAliases(...names: string[]): this {
    for (const name of names) checkName(name, 'Alias');
    this.aliases.push(...names);
    return this;
  }

  /** Adds a word the user types after the command. It arrives in the second argument of `setExecute`. */
  addParam<const K extends string, T extends Exclude<ParamType, 'attachment'>, const O extends PrefixParamOptions = {}>(
    name: K,
    type: T,
    options?: O,
  ): PrefixCommand<Tidy<Args & { [P in K]: ParamArg<T, O> }>> {
    const owner = `Prefix command "${this.name}"`;
    if (this.params.at(-1)?.rest) throw new SetupError(`${owner}: a param with rest must be the last one.`);
    if (options?.rest && type !== 'string') throw new SetupError(`${owner}: rest only works on 'string' params.`);
    addParamTo(this.params, { ...options, name, type }, owner);
    return this as any;
  }

  /** Splits the command up, like `!ticket close`. Make the part inside with `createPrefixCommand('close')`. */
  addSubcommand(subcommand: PrefixCommand<any>): this {
    this.subcommands.push(subcommand);
    return this;
  }

  /** What to do when someone uses the command. */
  setExecute(run: (message: Message<true>, args: Args) => unknown): this {
    this.execute = run;
    return this;
  }

  override validate(): void {
    if (this.premium) throw new SetupError(`Prefix command "${this.name}" can't use setPremium. Discord only supports that for slash commands.`);
    if (!this.subcommands.length) return super.validate();
    if (this.params.length) throw new SetupError(`Prefix command "${this.name}" has subcommands, so put its params on those instead.`);
    for (const subcommand of this.subcommands) subcommand.validate();
  }

  /** How to type it, like `!warn <user> [reason]`. */
  usage(prefix: string): string {
    if (this.subcommands.length) return `${prefix}${this.name} <${this.subcommands.map((sub) => sub.name).join(' | ')}>`;
    return [prefix + this.name, ...this.params.map((p) => (p.required ? `<${p.name}>` : `[${p.name}]`))].join(' ');
  }
}

/** Makes a command people type as a message, like `!ping`. Needs `prefix` in `createBot`. */
export const createPrefixCommand = (name: string) => new PrefixCommand(name);
