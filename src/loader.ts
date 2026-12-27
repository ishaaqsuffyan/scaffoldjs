import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Command, SubcommandGroup } from './builders/command.js';
import type { Button } from './builders/button.js';
import type { ContextMenu } from './builders/contextMenu.js';
import { Definition } from './builders/definition.js';
import type { BotEvent } from './builders/event.js';
import type { Modal } from './builders/modal.js';
import type { PrefixCommand } from './builders/prefixCommand.js';
import type { Select } from './builders/select.js';
import type { Task } from './builders/task.js';
import type { Timer } from './builders/timer.js';
import { SetupError } from './errors.js';

/** Folders we look in. Every file in these must export something; `features` may hold helpers too. */
const STRICT_FOLDERS = ['commands', 'components', 'events', 'tasks'];
const FOLDERS = [...STRICT_FOLDERS, 'features'];

/** Everything the bot can do, sorted by name so it can be found quickly. */
export class Registry {
  readonly commands = new Map<string, Command<any, any>>();
  readonly prefixCommands = new Map<string, PrefixCommand<any>>();
  readonly contextMenus = new Map<string, ContextMenu<any, any>>();
  readonly buttons = new Map<string, Button<any, any>>();
  readonly selects = new Map<string, Select<any, any, any>>();
  readonly modals = new Map<string, Modal<any, any, any>>()
  readonly tasks = new Map<string, Task>();
  readonly timers = new Map<string, Timer<any>>();
  readonly events: BotEvent[] = [];
  /** Things that belong to a module. */
  readonly other: Definition[] = [];

  private readonly files = new Map<Definition, string>();

  add(definition: Definition, file: string): void {
    if (this.files.has(definition)) return; // exported from two places, that's fine
    this.files.set(definition, file);

    // Subcommands are loaded through the command they belong to.
    if (isPart(definition)) return;
    definition.validate();
    if (definition.kind === 'command' || definition.kind === 'prefix command') {
      // commands/moderation/ban.js goes under "Moderation" in the help list.
      const folder = file.match(/(?:^|\/)commands\/(?:prefix\/)?([^/]+)\//)?.[1];
      if (folder) (definition as Command).category ??= folder[0]!.toUpperCase() + folder.slice(1);
    }

    switch (definition.kind) {
      case 'command': return this.put(this.commands, definition as Command<any, any>);
      case 'context menu': return this.put(this.contextMenus, definition as ContextMenu<any, any>);
      case 'button': return this.put(this.buttons, definition as Button<any, any>);
      case 'select menu': return this.put(this.selects, definition as Select<any, any, any>);
      case 'modal': return this.put(this.modals, definition as Modal<any, any, any>);
      case 'task': return this.put(this.tasks, definition as Task);
      case 'timer': return this.put(this.timers, definition as Timer<any>);
      case 'event': return void this.events.push(definition as BotEvent);
      case 'prefix command': {
        const command = definition as PrefixCommand<any>;
        for (const name of [command.name, ...command.aliases]) this.put(this.prefixCommands, command, name);
        return;
      }
      default: this.other.push(definition);
    }
  }

  /** Subcommands someone made but forgot to add to a command. */
  lostSubcommands(): string[] {
    return [...this.files]
      .filter(([definition]) => isPart(definition) && !definition.used)
      .map(([definition, file]) => `${file}: ${(definition as Command).isSubcommand ? 'subcommand' : definition.kind} "${definition.name}" isn't used. Add it to a command with ${(definition as Command).isSubcommand ? '.addSubcommand(...)' : '.addSubcommandGroup(...)'}.`);
  }

  private put<T extends Definition>(map: Map<string, T>, definition: T, name = definition.name): void {
    const other = map.get(name);
    if (other) throw new SetupError(`there is already a ${definition.kind} called "${name}" in ${this.files.get(other)}. Names must be different.`);
    map.set(name, definition);
  }
}

/** Something that only works inside a command. */
const isPart = (definition: Definition): definition is Command | SubcommandGroup =>
  definition instanceof SubcommandGroup || (definition instanceof Command && definition.isSubcommand);

/** Imports every file in the bot's folders. Reports all mistakes at once instead of one at a time. */
export async function loadFolder(root: string): Promise<Registry> {
  const registry = new Registry();
  const problems: string[] = [];

  for (const folder of FOLDERS) {
    for (const path of listFiles(join(root, folder))) {
      const file = relative(process.cwd(), path).replaceAll('\\', '/');
      try {
        const exported = await import(pathToFileURL(path).href);
        const definitions = Object.values(exported).filter((value) => value instanceof Definition);
        if (definitions.length === 0 && STRICT_FOLDERS.includes(folder)) {
          throw new SetupError('nothing is exported. Write "export default" before createCommand(...), createButton(...) or createEvent(...).');
        }
        for (const definition of definitions) registry.add(definition, file);
      } catch (error) {
        problems.push(`${file}: ${describe(error)}`);
      }
    }
  }

  problems.push(...registry.lostSubcommands());
  if (problems.length) {
    throw new SetupError(`Found ${problems.length === 1 ? 'a problem' : `${problems.length} problems`} in your bot's files:\n\n${problems.map((p) => `  - ${p}`).join('\n')}\n`);
  }
  return registry;
}

/** Our own messages are clear enough. For anything else, the stack trace shows the line. */
function describe(error: unknown): string {
  if (error instanceof SetupError) return error.message;
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

function listFiles(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|js|mts|mjs)$/.test(entry.name))
    // Skip type files, tests, and files starting with _ (handy for helpers or switching something off).
    .filter((entry) => !/\.(d|test|spec)\.\w+$/.test(entry.name) && !entry.name.startsWith('_'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}
