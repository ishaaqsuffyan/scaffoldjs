import { confirm, intro, log, multiselect, note, outro, password, select, spinner, text } from '@clack/prompts';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import pc from 'picocolors';
import { checkToken, inviteUrl, isDiscordId, portalUrl, type BotInfo } from './discordApi.js';
import { addErlc, askErlc, ERLC_DEFAULTS, type ErlcAnswers } from './erlcSetup.js';
import { copyTemplate, ownPackage, packageManager, type Lang, type Project } from './project.js';
import { ask, CliError, quote } from './ui.js';

export const STARTERS = {
  starter: { label: 'Starter', hint: 'one small example of the basics', intents: [] },
  bare: { label: 'Empty', hint: 'only /ping, for following along from scratch', intents: [] },
  moderation: { label: 'Moderation', hint: 'kick, ban, timeout, warn and purge', intents: [] },
  tickets: { label: 'Tickets', hint: 'support tickets with buttons and a form', intents: [] },
  community: { label: 'Community', hint: 'welcome messages, role menu and server info', intents: ['GuildMembers'] },
} as const satisfies Record<string, { label: string; hint: string; intents: readonly string[] }>;
export type Starter = keyof typeof STARTERS;

export interface CreateFlags {
  yes?: boolean;
  lang?: string;
  template?: string;
  prefix?: string;
  guildId?: string;
  erlc?: boolean;
  install: boolean;
}
interface Plan {
  folder: string;
  lang: Lang;
  starter: Starter;
  token: string;
  guildId: string;
  prefix: string;
  erlc?: ErlcAnswers;
  install: boolean;
  bot?: BotInfo;
}

export async function create(folder: string | undefined, flags: CreateFlags): Promise<void> {
  if (flags.lang && flags.lang !== 'ts' && flags.lang !== 'js') throw new CliError('--lang must be ts or js.');
  if (flags.template && !(flags.template in STARTERS)) throw new CliError(`--template must be one of: ${Object.keys(STARTERS).join(', ')}.`);
  if (flags.guildId && !isDiscordId(flags.guildId)) throw new CliError('--guild-id must be a Discord server ID, like 123456789012345678.');

  let plan: Plan;
  if (flags.yes) {
    if (!folder) throw new CliError('With --yes, also give a name: npx @ishaaq/scaffoldjs create my-bot --yes');
    const problem = checkFolder(folder);
    if (problem) throw new CliError(problem);
    plan = {
      folder,
      lang: (flags.lang as Lang) ?? 'js',
      starter: (flags.template as Starter) ?? 'starter',
      token: process.env.DISCORD_TOKEN ?? '',
      guildId: flags.guildId ?? '',
      prefix: flags.prefix ?? '',
      erlc: flags.erlc ? ERLC_DEFAULTS : undefined,
      install: flags.install,
    };
  } else {
    if (!process.stdin.isTTY) throw new CliError('This terminal can\'t show questions. Use: npx @ishaaq/scaffoldjs create my-bot --yes');
    intro(`${pc.bgCyan(pc.black(' scaffolDJS '))} ${pc.dim("Let's make a Discord bot")}`);
    plan = await askEverything(folder, flags);
  }

  const files = buildProject(plan);
  const manager = packageManager();
  let installed = false;
  if (plan.install) {
    const s = spinner();
    s.start(`Installing with ${manager}`);
    const result = spawnSync(manager, ['install'], { cwd: resolve(plan.folder), stdio: 'pipe', encoding: 'utf8', shell: process.platform === 'win32' });
    installed = result.status === 0;
    if (installed) s.stop('Installed');
    else {
      s.error('Installing failed');
      log.error((result.stderr || result.stdout || String(result.error ?? '')).trim().split('\n').slice(-15).join('\n'));
    }
  }

  log.success(`Made ${files} files in ${plan.folder}`);
  showNextSteps(plan, manager, installed);
}

async function askEverything(given: string | undefined, flags: CreateFlags): Promise<Plan> {
  if (given) {
    const problem = checkFolder(given);
    if (problem) throw new CliError(problem);
  }
  const folder = given ?? (await ask(text({ message: 'What is your bot called?', placeholder: 'my-bot', defaultValue: 'my-bot', validate: (v) => checkFolder(v || 'my-bot') })));

  const lang =
    (flags.lang as Lang | undefined) ??
    (await ask(
      select<Lang>({
        message: 'JavaScript or TypeScript?',
        options: [
          { value: 'js', label: 'JavaScript', hint: 'pick this if you are not sure' },
          { value: 'ts', label: 'TypeScript', hint: 'if you already know it' },
        ],
      }),
    ));
  const starter =
    (flags.template as Starter | undefined) ??
    (await ask(
      select<Starter>({
        message: 'What do you want to start with?',
        options: Object.entries(STARTERS).map(([value, { label, hint }]) => ({ value: value as Starter, label, hint })),
      }),
    ));

  const { token, bot } = await askToken();
  const guildId = flags.guildId ?? (await askServer(bot));
  const prefix =
    flags.prefix ??
    (await ask(
      text({
        message: 'Prefix for typed commands, like !ping? (leave empty for slash commands only)',
        placeholder: 'empty',
        validate: (v) => (v && (v.length > 4 || /\s/.test(v)) ? 'Use 1 to 4 characters, without spaces.' : undefined),
      }),
    ));
  const addOns = flags.erlc
    ? ['erlc']
    : await ask(
        multiselect({
          message: 'Any add-ons? (space to pick, enter to continue)',
          options: [{ value: 'erlc', label: 'ER:LC', hint: 'control your Emergency Response: Liberty County server' }],
          required: false,
        }),
      );
  const erlc = addOns.includes('erlc') ? await askErlc() : undefined;
  const install = flags.install && (await ask(confirm({ message: `Install everything with ${packageManager()} now?` })));
  return { folder, lang, starter, token, guildId, prefix: prefix ?? '', erlc, install, bot };
}

async function askToken(): Promise<{ token: string; bot?: BotInfo }> {
  note('Go to https://discord.com/developers/applications\nMake an application, open "Bot" and press "Reset Token".\nNever show your token to anyone.', 'You need a bot token');
  while (true) {
    const token = (await ask(password({ message: 'Bot token? (leave empty to add it later)' })))?.trim() ?? '';
    if (!token) return { token };
    const s = spinner();
    s.start('Checking the token');
    const check = await checkToken(token);
    if (check.ok) {
      s.stop(`Hello, ${pc.bold(check.bot.name)}!`);
      return { token, bot: check.bot };
    }
    if (check.reason === 'no connection') {
      s.error("Couldn't reach Discord, so the token isn't checked");
      return { token };
    }
    s.error("That token doesn't work. Copy the whole token and try again");
  }
}

async function askServer(bot: BotInfo | undefined): Promise<string> {
  if (bot && !bot.servers.length) note(inviteUrl(bot.id), 'Your bot is in no servers yet. Invite it with this link');
  if (bot?.servers.length) {
    const choice = await ask(
      select({
        message: 'Which server do you test in?',
        options: [
          ...bot.servers.slice(0, 20).map(({ id, name }) => ({ value: id, label: name })),
          { value: 'other', label: 'Another server', hint: 'type its ID' },
          { value: '', label: 'All servers', hint: 'for a finished bot' },
        ],
      }),
    );
    if (choice !== 'other') return choice;
  }
  const id = await ask(
    text({
      message: 'ID of your test server? (leave empty for all servers)',
      placeholder: 'right-click the server > Copy Server ID (needs Developer Mode)',
      validate: (v) => (v && !isDiscordId(v) ? 'A server ID is a number like 123456789012345678.' : undefined),
    }),
  );
  return id?.trim() ?? '';
}

/** Says what is wrong with a folder name, if anything. */
function checkFolder(folder: string): string | undefined {
  const name = basename(resolve(folder));
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) return 'Use lowercase letters, numbers and dashes, like my-bot.';
  if (existsSync(folder) && readdirSync(folder).length) return `The folder "${folder}" already exists and isn't empty.`;
  return undefined;
}

function buildProject(plan: Plan): number {
  const root = resolve(plan.folder);
  const { lang } = plan;
  const project: Project = { root, lang };
  mkdirSync(join(root, 'src'), { recursive: true });
  const write = (file: string, content: string) => writeFileSync(join(root, file), content);

  write('package.json', `${JSON.stringify(packageJson(basename(root), lang), null, 2)}\n`);
  write('.gitignore', 'node_modules/\n\n# Holds your bot token. Never share this file!\n.env\n\n# What your bot saved\ndata/\n');
  write('.env', envFile(plan.token, plan.guildId));
  write('.env.example', envFile('', ''));
  write('README.md', readme(basename(root), lang));
  if (lang === 'ts') write('tsconfig.json', TSCONFIG);
  else write('jsconfig.json', JSCONFIG);
  write(`src/index.${lang}`, indexFile(plan.prefix, STARTERS[plan.starter].intents));

  copyTemplate(`presets/${plan.starter}`, project, (file) => plan.prefix !== '' || !file.startsWith('commands/prefix/'));
  if (plan.starter !== 'starter' && plan.starter !== 'bare') copyTemplate('presets/bare', project);
  if (plan.erlc) addErlc(project, plan.erlc);
  return readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).length;
}

function packageJson(name: string, lang: Lang): object {
  // SCAFFOLDJS_PACKAGE lets you test a version that isn't on npm, like "file:../scaffoldjs.tgz".
  const scaffoldjs = process.env.SCAFFOLDJS_PACKAGE ?? `^${ownPackage.version}`;
  const base = { name, version: '1.0.0', private: true, type: 'module' };
  if (lang === 'js') {
    return {
      ...base,
      scripts: { dev: 'node --watch-path=src src/index.js', start: 'node src/index.js', doctor: 'scaffoldjs doctor' },
      dependencies: { 'discord.js': '^14.28.1', '@ishaaq/scaffoldjs': scaffoldjs },
    };
  }
  return {
    ...base,
    scripts: { dev: 'tsx watch --include "src/**/*" src/index.ts', start: 'tsx src/index.ts', typecheck: 'tsc', doctor: 'scaffoldjs doctor' },
    dependencies: { 'discord.js': '^14.28.1', '@ishaaq/scaffoldjs': scaffoldjs, tsx: '^4.23.0' },
    devDependencies: { '@types/node': '^22.10.0', typescript: '^7.1.2' },
  };
}

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src"]
}
`;

/** Makes VS Code underline typos in plain JavaScript. Not strict, so it doesn't ask for types. */
const JSCONFIG = `{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "checkJs": true,
    "strict": false,
    "skipLibCheck": true
  },
  "include": ["src"]
}
`;

const envFile = (token: string, guildId: string) => `# From https://discord.com/developers/applications > your app > Bot
DISCORD_TOKEN=${token}
# The server you test in. Leave empty to add the commands to every server.
DISCORD_GUILD_ID=${guildId}
`;

export function indexFile(prefix: string, intents: readonly string[]): string {
  const options = [
    `  // What the bot hears about. Some must also be turned on in the developer portal.\n  intents: [${intents.map(quote).join(', ')}],`,
    ...(prefix ? [`  // For commands typed as a message, like ${prefix}ping.\n  prefix: ${quote(prefix)},`] : []),
  ];
  return `import { createBot } from '@ishaaq/scaffoldjs';

// Loads everything in the commands, components and events folders, then goes online.
createBot({
${options.join('\n')}
}).start();
`;
}

const readme = (name: string, lang: Lang) => `# ${name}

A Discord bot made with [scaffolDJS](https://www.npmjs.com/package/@ishaaq/scaffoldjs) and [discord.js](https://discord.js.org).

1. Put your bot token in \`.env\`.
2. Run \`npm run dev\`. The bot restarts when you save a file.

| Folder | What goes in it |
| --- | --- |
| \`src/commands\` | Slash commands, one per file |
| \`src/components\` | Buttons, menus and forms |
| \`src/events\` | Things that happen on Discord, like someone joining |
| \`src/tasks\` | Things that happen at a set time |
| \`src/helpers\` | Your own code that other files use |

Add a file: \`npx scaffoldjs add command hello\`. Something wrong? \`npx scaffoldjs doctor\`.
${lang === 'ts' ? '\nCheck your code for mistakes: `npm run typecheck`.\n' : ''}`;

function showNextSteps(plan: Plan, manager: string, installed: boolean): void {
  const needed: ('GuildMembers' | 'MessageContent')[] = [];
  if (STARTERS[plan.starter].intents.length) needed.push('GuildMembers');
  if (plan.prefix) needed.push('MessageContent');
  const off = needed.filter((intent) => !plan.bot?.intents[intent]);
  const names = { GuildMembers: 'Server Members Intent', MessageContent: 'Message Content Intent' };
  if (off.length) {
    const where = plan.bot ? portalUrl(plan.bot.id) : 'https://discord.com/developers/applications > your app > Bot';
    note(`${where}\n${off.map((intent) => `- ${names[intent]}`).join('\n')}`, 'Turn these on first, or the bot will not start');
  }
  const steps = [
    `cd ${relative(process.cwd(), resolve(plan.folder)) || '.'}`,
    ...(installed ? [] : [`${manager} install`]),
    ...(plan.token ? [] : ['Put your bot token in the .env file']),
    `${manager} run dev`,
  ];
  outro(`Done! Next:\n\n${steps.map((step, i) => `   ${pc.dim(`${i + 1}.`)} ${pc.cyan(step)}`).join('\n')}\n`);
}
