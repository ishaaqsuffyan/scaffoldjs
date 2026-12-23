import pc from 'picocolors';
import { explainError, SetupError } from './errors.js';

const time = () => pc.dim(new Date().toLocaleTimeString('en-GB'));

/** Coloured console messages. */
export const log = {
  info: (message: string) => console.log(`${time()} ${message}`),
  success: (message: string) => console.log(`${time()} ${pc.green(message)}`),
  warn: (message: string) => console.warn(`${time()} ${pc.yellow(message)}`),
  /** Prints the message, the error, and how to fix it if we know. */
  error(message: string, error?: unknown) {
    console.error(`${time()} ${pc.red(message)}`);
    if (error === undefined) return;
    console.error(error instanceof SetupError ? error.message : error);
    const hint = explainError(error);
    if (hint) console.error(pc.cyan(`How to fix: ${hint}`));
  },
};
