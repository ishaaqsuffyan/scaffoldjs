import type { Attachment, ChannelType, GuildBasedChannel, GuildMember, Role, User } from 'discord.js';
import { SetupError } from '../errors.js';

/** What you get in your handler for each type of command param. */
export interface ParamValues {
  string: string;
  /** A whole number. */
  integer: number;
  number: number;
  boolean: boolean;
  user: User;
  /** Like 'user', but with their roles and nickname. They must be in the server. */
  member: GuildMember;
  role: Role;
  channel: GuildBasedChannel;
  /** A user or a role. */
  mentionable: GuildMember | User | Role;
  attachment: Attachment;
}
export type ParamType = keyof ParamValues;

/** 'Red', or { name: 'Bright red', value: 'red' } to show something else than what you get. */
export type ParamChoice = string | number | { name: string; value: string | number };

export interface ParamOptions {
  description?: string;
  /** Params are optional unless you set this to true. */
  required?: boolean;
  /** The only values allowed. */
  choices?: readonly ParamChoice[];
  /** Smallest number, or shortest text. */
  min?: number;
  /** Largest number, or longest text. */
  max?: number;
  /** Which channels to show, for 'channel' params. */
  channelTypes?: readonly (keyof typeof ChannelType)[];
}

export interface Param extends ParamOptions {
  name: string;
  type: ParamType;
  rest?: boolean;
}

type Value<T extends ParamType, O> = O extends { choices: readonly (infer C)[] } ? (C extends { value: infer V } ? V : C) : ParamValues[T];
/** Required params always have a value. Optional ones can be undefined. */
export type ParamArg<T extends ParamType, O> = O extends { required: true } ? Value<T, O> : Value<T, O> | undefined;

export const choiceValue = (choice: ParamChoice) => (typeof choice === 'object' ? choice.value : choice);
export const choiceName = (choice: ParamChoice) => (typeof choice === 'object' ? choice.name : String(choice));

/** Discord's rule for command and param names. */
export function checkName(name: string, what: string): void {
  if (name !== name.toLowerCase()) throw new SetupError(`${what} name "${name}" must be lowercase. Try "${name.toLowerCase()}".`);
  if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(name)) {
    throw new SetupError(`${what} name "${name}" isn't allowed. Use 1 to 32 letters, numbers, - or _, with no spaces.`);
  }
}

export function addParamTo(params: Param[], param: Param, owner: string): void {
  checkName(param.name, `${owner}: param`);
  if (params.some((p) => p.name === param.name)) throw new SetupError(`${owner} has two params called "${param.name}".`);
  if (param.required && params.some((p) => !p.required)) {
    throw new SetupError(`${owner}: put required params first. Move "${param.name}" above the optional ones.`);
  }
  if ((param.choices?.length ?? 0) > 25) throw new SetupError(`${owner}: "${param.name}" has over 25 choices. Use setAutocomplete instead.`);
  params.push(param);
}
