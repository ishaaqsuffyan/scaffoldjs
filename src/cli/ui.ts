import { cancel, isCancel } from '@clack/prompts';

/** Waits for a prompt. Ctrl+C or Esc stops the whole command. */
export async function ask<T>(prompt: Promise<T>): Promise<Exclude<T, symbol>> {
  const answer = await prompt;
  if (isCancel(answer)) {
    cancel('Cancelled. Nothing was changed.');
    process.exit(0);
  }
  return answer as Exclude<T, symbol>;
}

/** A mistake by the person using the CLI. Shown without a stack trace. */
export class CliError extends Error {}

/** 'it's' -> "'it\'s'", ready to paste into code. */
export const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
export const splitList = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean);
