import { durationOrThrow } from './duration.js';
import { SetupError } from './errors.js';

/*
 * Discord gives every button, menu and form a "custom ID": up to 100 characters that come back
 * when someone uses it. We store the name and its params in there:
 *
 *   confirm_ban:123456789:7            name, then each param in the order you added them
 *   confirm_ban:123456789:7|u42|e1a2b  ...and who may use it, and when it expires
 *
 * Custom IDs are not secret, and not proof of anything. Always check permissions as well.
 */
const MAX_LENGTH = 100;

export type ComponentParamType = 'string' | 'number' | 'boolean';
export interface ComponentParam {
  name: string;
  type: ComponentParamType;
}
export interface ComponentLimits {
  /** Stops working after this long, like '5m'. */
  expiresIn?: string;
  /** Only this user ID can use it. */
  onlyFor?: string;
}

const escape = (text: string) => text.replace(/[%:|]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
const unescape = (text: string) => text.replace(/%(25|3a|7c)/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

export function buildCustomId(
  name: string,
  params: ComponentParam[],
  values: Record<string, unknown> = {},
  limits: ComponentLimits = {},
): string {
  // Follow the order of addParam(), not the order of the object, so values can never swap places.
  const parts = params.map((param) => {
    const value = values[param.name];
    if (typeof value !== param.type || Number.isNaN(value)) {
      throw new SetupError(`"${name}" needs a ${param.type} for "${param.name}", but got ${value === undefined ? 'nothing' : String(value)}.`);
    }
    return escape(String(value));
  });
  let id = [name, ...parts].join(':');
  if (limits.onlyFor) id += `|u${limits.onlyFor}`;
  if (limits.expiresIn) {
    const endsAt = Date.now() + durationOrThrow(limits.expiresIn, `"${name}" expiresIn`);
    id += `|e${Math.ceil(endsAt / 1000).toString(36)}`;
  }
  if (id.length > MAX_LENGTH) {
    throw new SetupError(
      `The params of "${name}" are too long: ${id.length} characters, and Discord allows ${MAX_LENGTH}. ` +
        'Save the data somewhere (a Map or a database) and pass a short ID instead.',
    );
  }
  return id;
}

/** The name at the start of a custom ID. */
export const customIdName = (id: string) => id.split(/[:|]/, 1)[0]!;

export type ReadResult = { ok: true; values: Record<string, string | number | boolean> } | { ok: false; reason: string };

export function readCustomId(id: string, params: ComponentParam[], userId: string): ReadResult {
  const [main, ...limits] = id.split('|');
  for (const limit of limits) {
    if (limit[0] === 'u' && limit.slice(1) !== userId) return { ok: false, reason: "This isn't for you." };
    if (limit[0] === 'e' && parseInt(limit.slice(1), 36) * 1000 < Date.now()) return { ok: false, reason: 'This has expired.' };
  }
  const parts = main!.split(':').slice(1).map(unescape);
  // Happens when you add or remove a param after the message was already sent.
  if (parts.length !== params.length) return { ok: false, reason: 'This is out of date. Please ask for a new one.' };

  const values: Record<string, string | number | boolean> = {};
  params.forEach((param, i) => {
    const text = parts[i]!;
    values[param.name] = param.type === 'number' ? Number(text) : param.type === 'boolean' ? text === 'true' : text;
  });
  return { ok: true, values };
}
