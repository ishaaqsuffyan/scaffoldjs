import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CliError } from './ui.js';

export type Lang = 'ts' | 'js';
export interface Project {
  root: string;
  lang: Lang;
}

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ownPackage = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as { version: string };

/** Finds the bot we are in, also from a folder inside it. */
export function findProject(from = process.cwd()): Project {
  for (let dir = from; ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).dependencies?.['@ishaaq/scaffoldjs']) {
      return { root: dir, lang: existsSync(join(dir, 'tsconfig.json')) ? 'ts' : 'js' };
    }
    if (dirname(dir) === dir) throw new CliError("You're not in a scaffoldjs bot. Go to your bot's folder first: cd my-bot");
  }
}

/** Writes a new file. Never replaces one you already have. */
export function writeNew(path: string, content: string): void {
  if (existsSync(path)) throw new CliError(`${relative(process.cwd(), path)} already exists, so nothing was changed.`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

/**
 * Copies a template into src/. Templates have no TypeScript-only syntax, so for JavaScript we only
 * change the file name. Returns the files made, and leaves out files that already exist.
 */
export function copyTemplate(name: string, project: Project, keep: (file: string) => boolean = () => true): string[] {
  const from = join(packageRoot, 'templates', name);
  const made: string[] = [];
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = join(entry.parentPath, entry.name);
    const file = relative(from, source).replaceAll('\\', '/');
    if (!keep(file)) continue;
    const target = join('src', file.replace(/\.ts$/, `.${project.lang}`));
    if (existsSync(join(project.root, target))) continue;
    writeNew(join(project.root, target), readFileSync(source, 'utf8'));
    made.push(target.replaceAll('\\', '/'));
  }
  return made.sort();
}

export function editJson(path: string, edit: (json: any) => void): void {
  const json = JSON.parse(readFileSync(path, 'utf8'));
  edit(json);
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
}

/** Adds lines to .env and .env.example, unless the first name is already there. In the example, values stay empty. */
export function addEnv(root: string, values: [name: string, value: string, comment: string][]): void {
  for (const name of ['.env', '.env.example']) {
    const path = join(root, name);
    const now = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const missing = values.filter(([key]) => !new RegExp(`^${key}=`, 'm').test(now));
    if (!missing.length) continue;
    const lines = missing.map(([key, value, comment]) => `# ${comment}\n${key}=${name === '.env' ? value : ''}\n`);
    writeFileSync(path, now + (now && !now.endsWith('\n') ? '\n' : '') + lines.join(''));
  }
}

/** What playing sound needs, and a folder for the sounds. */
export function addVoicePackages(root: string): void {
  editJson(join(root, 'package.json'), (pkg) => {
    Object.assign(pkg.dependencies, { '@discordjs/voice': '^0.19.2', 'ffmpeg-static': '^5.3.0', opusscript: '^0.0.8' });
    // npm only lets packages download extra files if you allow it. ffmpeg-static needs that.
    pkg.allowScripts = { ...pkg.allowScripts, 'ffmpeg-static': true };
  });
  mkdirSync(join(root, 'sounds'), { recursive: true });
}

/** npm, pnpm, yarn or bun: whichever ran this command. */
export function packageManager(): 'npm' | 'pnpm' | 'yarn' | 'bun' {
  const agent = process.env.npm_config_user_agent ?? '';
  return (['pnpm', 'yarn', 'bun'] as const).find((name) => agent.startsWith(name)) ?? 'npm';
}
