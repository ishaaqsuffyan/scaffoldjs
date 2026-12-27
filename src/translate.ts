import type { Message } from 'discord.js';
import { SetupError } from './errors.js';

type Texts = Record<string, string>;

/**
 * Answers people in their own language. The first language is used when theirs is missing.
 *
 *   const t = createTranslator({ en: { hi: 'Hello {name}!' }, nl: { hi: 'Hallo {name}!' } });
 *   await interaction.reply(t(interaction, 'hi', { name: 'Sam' }));
 */
export function createTranslator<const Languages extends Record<string, Texts>>(languages: Languages) {
  type Key = Extract<{ [L in keyof Languages]: keyof Languages[L] }[keyof Languages], string>;
  const [first] = Object.values(languages);
  if (!first) throw new SetupError('createTranslator needs at least one language.');

  return (from: { locale: string } | Message<true> | string, key: Key, values: Record<string, string | number> = {}): string => {
    // For messages Discord doesn't tell us the user's language, only the server's.
    const locale = typeof from === 'string' ? from : 'locale' in from ? from.locale : from.guild.preferredLocale;
    // 'en-US' also matches 'en'.
    const found = languages[locale]?.[key] ?? languages[locale.split('-')[0]!]?.[key] ?? first[key];
    if (found === undefined) throw new SetupError(`There is no text called "${key}" in your translations.`);
    return found.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
  };
}
