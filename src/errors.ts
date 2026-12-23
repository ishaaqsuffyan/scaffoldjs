/** A mistake in the bot's code or settings. Shown as a plain message, without a stack trace. */
export class SetupError extends Error {
  override name = 'SetupError';
}

/**
 * Throw this inside a handler to tell the user something went wrong.
 * The user sees the message privately, and nothing is logged.
 *
 *   if (!ticket) throw new UserError('That ticket does not exist.');
 */
export class UserError extends Error {
  override name = 'UserError';
}

/** Discord's most common errors, and what to do about them. */
const HINTS: Record<string, string> = {
  10062: 'Discord waits 3 seconds for a reply. Call `await interaction.deferReply()` first, then `await interaction.editReply(...)` when you are done.',
  40060: 'You replied twice. Use `interaction.followUp(...)` for a second message, or `interaction.editReply(...)` to change the first.',
  InteractionAlreadyReplied: 'You replied twice. Use `interaction.followUp(...)` for a second message, or `interaction.editReply(...)` to change the first.',
  InteractionNotReplied: 'You need to call `interaction.reply(...)` or `interaction.deferReply()` before this.',
  50001: 'The bot cannot see that channel or server. Check its roles and channel permissions.',
  50013: "The bot is missing a permission. For kicks, bans and roles, the bot's own role must also be above the target's.",
  50007: 'That user has their DMs closed, so the bot cannot message them.',
  50035: 'Discord rejected what you sent. The lines above say which field is wrong.',
  TokenInvalid: 'The bot token is wrong. Copy it again from https://discord.com/developers/applications > Bot > Reset Token, into DISCORD_TOKEN in your .env file.',
  DisallowedIntents: 'Your bot asks for an intent that is switched off. Turn it on at https://discord.com/developers/applications > Bot > Privileged Gateway Intents.',
};

/** A plain-English fix for a common discord.js error, if there is one. */
export function explainError(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if (/disallowed intents/i.test(error.message)) return HINTS.DisallowedIntents;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' || typeof code === 'number' ? HINTS[code] : undefined;
}
