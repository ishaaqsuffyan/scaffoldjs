import { log, select, text } from '@clack/prompts';
import { Events } from 'discord.js';
import { join } from 'node:path';
import { addErlc, askErlc, ERLC_DEFAULTS } from './erlcSetup.js';
import { addVoicePackages, findProject, packageManager, writeNew } from './project.js';
import { EVENT_ARGS, KINDS, snippet, type Kind } from './snippets.js';
import { ask, CliError } from './ui.js';

/** `scaffoldjs add button confirm`, or just `scaffoldjs add` to be asked. */
export async function add(kindGiven: string | undefined, nameGiven: string | undefined): Promise<void> {
  const project = findProject();
  const canAsk = process.stdin.isTTY;
  if (kindGiven && kindGiven !== 'erlc' && kindGiven !== 'voice' && !(kindGiven in KINDS)) {
    throw new CliError(`You can add: ${[...Object.keys(KINDS), 'erlc', 'voice'].join(', ')}.`);
  }
  if (!canAsk && !kindGiven) throw new CliError('Say what to add, like: scaffoldjs add command hello');

  const kind =
    (kindGiven as Kind | 'erlc' | 'voice' | undefined) ??
    (await ask(
      select<Kind | 'erlc' | 'voice'>({
        message: 'What do you want to add?',
        options: [
          ...Object.entries(KINDS).map(([value, { label, hint }]) => ({ value: value as Kind, label, hint })),
          { value: 'erlc', label: 'ER:LC', hint: 'control your ER:LC server' },
          { value: 'voice', label: 'Voice', hint: 'play sound in voice channels' },
        ],
      }),
    ));

  if (kind === 'voice') {
    addVoicePackages(project.root);
    log.success("Added what voice needs, and a sounds folder. Now you can use: import { joinVoice } from '@ishaaq/scaffoldjs/voice'");
    log.info(`Add 'GuildVoiceStates' to intents in src/index.${project.lang}, then run: ${packageManager()} install`);
    return;
  }
  if (kind === 'erlc') {
    const { files, indexDone } = addErlc(project, canAsk ? await askErlc() : ERLC_DEFAULTS);
    log.success(`Made:\n${files.map((file) => `  ${file}`).join('\n')}`);
    if (!indexDone) log.warn(`Add this to src/index.${project.lang} yourself:\n  import erlc from './erlc.js';\n  createBot({ modules: [erlc] })`);
    log.info(`Now run: ${packageManager()} install`);
    return;
  }

  if (kind === 'help') nameGiven ??= 'help';
  if (!nameGiven && !canAsk) throw new CliError(`Give it a name, like: scaffoldjs add ${kind} hello`);
  const path =
    nameGiven ??
    (kind === 'event'
      ? await ask(select({ message: 'Which event?', options: Object.keys(EVENT_ARGS).map((value) => ({ value, label: value })) }))
      : await ask(text({ message: 'What is it called?', placeholder: 'hello', validate: checkPath })));
  const problem = checkPath(path);
  if (problem) throw new CliError(problem);

  const name = path.split('/').at(-1)!;
  if (kind === 'event' && !(Object.values(Events) as string[]).includes(name)) {
    throw new CliError(`Discord has no event called "${name}". Common ones: ${Object.keys(EVENT_ARGS).join(', ')}.`);
  }
  const file = `src/${KINDS[kind].folder}/${path}.${project.lang}`;
  writeNew(join(project.root, file), snippet(kind, name));
  log.success(`Made ${file}`);
}

/** Names may have folders, like moderation/ban, but can't leave the bot's folder. */
function checkPath(path: string | undefined): string | undefined {
  return path && /^[\w-]+(\/[\w-]+)*$/.test(path) ? undefined : 'Use letters, numbers, - and _. Folders are fine too: moderation/ban';
}
