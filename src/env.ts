import { existsSync } from 'node:fs';

// Importing scaffoldjs reads your .env file, so `process.env` is ready before your own code runs.
// Values that are already set (for example by your host) win over the file.
if (existsSync('.env')) process.loadEnvFile('.env');

/** An environment variable, or undefined when it is missing or blank. */
export function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}
