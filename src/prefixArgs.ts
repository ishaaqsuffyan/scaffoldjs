import { ChannelType, type Message } from 'discord.js';
import { choiceName, choiceValue, type Param } from './builders/params.js';
import { UserError } from './errors.js';

/** Splits text into words. "Quoted text" counts as one word. */
export function splitWords(text: string): { text: string; start: number }[] {
  return [...text.matchAll(/"([^"]*)"|\S+/g)].map((match) => ({ text: match[1] ?? match[0], start: match.index }));
}

/** Turns the text after a prefix command into the values its params ask for. */
export async function readPrefixArgs(message: Message<true>, text: string, params: Param[], usage: string): Promise<Record<string, unknown>> {
  const words = splitWords(text);
  const args: Record<string, unknown> = {};

  for (const [i, param] of params.entries()) {
    const word = words[i];
    if (!word) {
      if (param.required) throw new UserError(`\`${param.name}\` is missing. Use it like this: \`${usage}\``);
      args[param.name] = undefined;
      continue;
    }
    const raw = param.rest ? text.slice(word.start).trim() : word.text;
    // People may type the name of a choice as well as its value.
    const picked = param.choices?.find((choice) => choiceName(choice).toLowerCase() === raw.toLowerCase());
    const value = picked !== undefined ? choiceValue(picked) : await readValue(message, raw, param);
    if (value === undefined) throw new UserError(`\`${param.name}\` should be ${EXPECTED[param.type]}. Use it like this: \`${usage}\``);
    checkLimits(param, value);
    args[param.name] = value;
  }
  return args;
}

const EXPECTED: Record<Param['type'], string> = {
  string: 'text',
  integer: 'a whole number',
  number: 'a number',
  boolean: '`yes` or `no`',
  user: 'a @mention or user ID',
  member: 'a @mention or user ID of someone in this server',
  role: 'a role @mention, ID or exact name',
  channel: 'a #channel or channel ID',
  mentionable: 'a @mention or ID of a user or role',
  attachment: 'a file',
};

/** Reads one value. Returns undefined when the text doesn't fit the type. */
async function readValue(message: Message<true>, text: string, param: Param): Promise<unknown> {
  const id = text.match(/^(?:<(?:@[!&]?|#)(\d{17,20})>|(\d{17,20}))$/)?.slice(1).find(Boolean);
  switch (param.type) {
    case 'string': return text;
    case 'number': return Number.isFinite(Number(text)) ? Number(text) : undefined;
    case 'integer': return Number.isSafeInteger(Number(text)) ? Number(text) : undefined;
    case 'boolean':
      if (/^(yes|y|true|on)$/i.test(text)) return true;
      return /^(no|n|false|off)$/i.test(text) ? false : undefined;
    // Names aren't accepted for people: "!ban bob" could hit the wrong Bob.
    case 'user': return id ? message.client.users.fetch(id).catch(() => undefined) : undefined;
    case 'member': return id ? message.guild.members.fetch(id).catch(() => undefined) : undefined;
    case 'role': return message.guild.roles.cache.find((role) => role.id === id || role.name.toLowerCase() === text.toLowerCase());
    case 'channel': {
      const channel = id ? message.guild.channels.cache.get(id) : undefined;
      if (channel && param.channelTypes && !param.channelTypes.some((type) => ChannelType[type] === channel.type)) return undefined;
      return channel;
    }
    case 'mentionable': return (id && message.guild.roles.cache.get(id)) || readValue(message, text, { ...param, type: 'member' });
    default: return undefined;
  }
}

/** Discord checks choices, min and max for slash commands. For prefix commands we do it. */
function checkLimits(param: Param, value: unknown): void {
  if (param.choices && !param.choices.some((choice) => choiceValue(choice) === value)) {
    throw new UserError(`\`${param.name}\` must be one of: ${param.choices.map((c) => `\`${choiceName(c)}\``).join(', ')}.`);
  }
  const size = typeof value === 'string' ? value.length : typeof value === 'number' ? value : undefined;
  if (size === undefined) return;
  const unit = typeof value === 'string' ? ' characters' : '';
  if (param.min !== undefined && size < param.min) throw new UserError(`\`${param.name}\` must be at least ${param.min}${unit}.`);
  if (param.max !== undefined && size > param.max) throw new UserError(`\`${param.name}\` must be at most ${param.max}${unit}.`);
}
