import { confirm, multiselect, password, select, text } from '@clack/prompts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addEnv, copyTemplate, editJson, writeNew, type Project } from './project.js';
import { ask, quote, splitList } from './ui.js';

type Answers = Record<string, string>;
interface Question {
  key: string;
  message: string;
  initial: string;
  kind?: 'number' | 'list';
  options?: { value: string; label: string }[];
}
interface Preset {
  id: string;
  label: string;
  hint: string;
  questions: Question[];
  /** Names to import from @erlcjs/presets. */
  imports: string[];
  /** The line(s) of code this preset becomes. */
  code: (answers: Answers) => string;
}

const list = (text: string) => `[${splitList(text).map(quote).join(', ')}]`;
const seconds = (text: string) => `${Number(text) * 1000}`;
const everyServer = (call: string) => `for (const server of client.servers.values()) ${call};`;

/** The ready-made rules from @erlcjs/presets. See https://erlcjs.xyz/docs/guides/presets/ */
export const PRESETS: Preset[] = [
  {
    id: 'welcomePlayer', label: 'Welcome players', hint: 'message people when they join',
    questions: [{ key: 'message', message: 'Welcome message?', initial: 'Welcome to the server!' }],
    imports: ['welcomePlayer'],
    code: (a) => `client.on(ERLCEvents.playerJoin, welcomePlayer(${quote(a.message!)}));`,
  },
  {
    id: 'banKickRejoin', label: 'Ban kick-rejoiners', hint: 'ban people who rejoin right after a kick',
    questions: [{ key: 'time', message: 'Ban if they rejoin within how many seconds?', initial: '1800', kind: 'number' }],
    imports: ['banKickRejoin'],
    code: (a) => `client.on(ERLCEvents.playerJoin, banKickRejoin(${a.time}));`,
  },
  {
    id: 'banCommand', label: 'Block in-game commands', hint: 'punish staff who use commands like :admin',
    questions: [
      { key: 'commands', message: 'Which commands? (separate with commas)', initial: ':admin, :mod', kind: 'list' },
      {
        key: 'action', message: 'What happens to them?', initial: 'removePermissions',
        options: [{ value: 'removePermissions', label: 'Lose their permissions' }, { value: 'kick', label: 'Kick' }, { value: 'ban', label: 'Ban' }],
      },
    ],
    imports: ['banCommand', 'CommandPunishments'],
    code: (a) => `client.on(ERLCEvents.command, banCommand(${list(a.commands!)}, CommandPunishments.${a.action}()));`,
  },
  {
    id: 'banVehicles', label: 'Block vehicles', hint: 'warn, then kick, people who use them',
    questions: [
      { key: 'vehicles', message: 'Which vehicles? (exact names, separate with commas)', initial: 'Chevlon Commuter Van 2006', kind: 'list' },
      { key: 'delay', message: 'Seconds between the warning and the kick?', initial: '15', kind: 'number' },
    ],
    imports: ['banVehicles', 'VehiclePunishments'],
    code: (a) => `client.on(ERLCEvents.vehicleAdd, banVehicles(${list(a.vehicles!)}, VehiclePunishments.warnThenKick(${a.delay})));`,
  },
  {
    id: 'banLiveries', label: 'Block liveries', hint: 'warn, then kick, people who use them',
    questions: [
      { key: 'liveries', message: 'Which liveries? (separate with commas)', initial: 'Staff', kind: 'list' },
      { key: 'delay', message: 'Seconds between the warning and the kick?', initial: '15', kind: 'number' },
    ],
    imports: ['banLiveries', 'LiveryPunishments'],
    code: (a) => `client.on(ERLCEvents.vehicleAdd, banLiveries(${list(a.liveries!)}, LiveryPunishments.warnThenKick(${a.delay})));`,
  },
  {
    id: 'rdm', label: 'Detect RDM', hint: 'kick or ban people who kill many players quickly',
    questions: [
      { key: 'kills', message: 'How many kills?', initial: '4', kind: 'number' },
      { key: 'time', message: 'Within how many seconds?', initial: '30', kind: 'number' },
      { key: 'action', message: 'What happens to them?', initial: 'kick', options: [{ value: 'kick', label: 'Kick' }, { value: 'ban', label: 'Ban' }] },
    ],
    imports: ['RDM'],
    code: (a) => `client.on(ERLCEvents.kill, RDM((log) => log.killer?.${a.action}('RDM'), [], ${a.kills}, ${a.time}));`,
  },
  {
    id: 'autoHint', label: 'Repeat a hint', hint: 'show a hint every few minutes',
    questions: [
      { key: 'message', message: 'Hint text?', initial: 'Remember to follow the rules!' },
      { key: 'every', message: 'Every how many seconds?', initial: '600', kind: 'number' },
    ],
    imports: ['autoHint'],
    code: (a) => everyServer(`autoHint(server, ${quote(a.message!)}, ${seconds(a.every!)})`),
  },
  {
    id: 'autoAnnouncement', label: 'Repeat an announcement', hint: 'show an announcement every few minutes',
    questions: [
      { key: 'message', message: 'Announcement text?', initial: 'Join our Discord server!' },
      { key: 'every', message: 'Every how many seconds?', initial: '1200', kind: 'number' },
    ],
    imports: ['autoAnnouncement'],
    code: (a) => everyServer(`autoAnnouncement(server, ${quote(a.message!)}, ${seconds(a.every!)})`),
  },
  {
    id: 'autoCommand', label: 'Repeat a command', hint: 'run an in-game command every few minutes',
    questions: [
      { key: 'command', message: 'Which command?', initial: ':time 12' },
      { key: 'every', message: 'Every how many seconds?', initial: '600', kind: 'number' },
    ],
    imports: ['autoCommand'],
    code: (a) => everyServer(`autoCommand(server, ${quote(a.command!)}, ${seconds(a.every!)})`),
  },
];

export interface ErlcAnswers {
  serverKey: string;
  map: boolean;
  presets: { id: string; answers: Answers }[];
}
export const ERLC_DEFAULTS: ErlcAnswers = { serverKey: '', map: false, presets: [] };

export async function askErlc(): Promise<ErlcAnswers> {
  const serverKey = await ask(password({ message: 'ER:LC server key? (from your server settings, leave empty to add it later)' }));
  const chosen = await ask(
    multiselect({
      message: 'Which automatic rules do you want? (space to pick, enter to continue)',
      options: PRESETS.map(({ id, label, hint }) => ({ value: id, label, hint })),
      required: false,
    }),
  );
  const presets: ErlcAnswers['presets'] = [];
  for (const preset of PRESETS.filter((p) => chosen.includes(p.id))) {
    const answers: Answers = {};
    for (const q of preset.questions) answers[q.key] = await askQuestion(preset.label, q);
    presets.push({ id: preset.id, answers });
  }
  const map = await ask(confirm({ message: 'Add a /erlc-map command that draws a live map? (installs an image library)', initialValue: false }));
  return { serverKey: serverKey?.trim() ?? '', map, presets };
}

function askQuestion(preset: string, q: Question): Promise<string> {
  const message = `${preset}: ${q.message}`;
  if (q.options) return ask(select({ message, options: q.options, initialValue: q.initial }));
  return ask(
    text({
      message,
      initialValue: q.initial,
      validate: (value) => {
        if (!value?.trim()) return 'Please fill this in.';
        if (q.kind === 'number' && !/^[1-9]\d*$/.test(value.trim())) return 'This must be a whole number, 1 or more.';
        if (q.kind === 'list' && !splitList(value).length) return 'Write at least one.';
        return undefined;
      },
    }),
  ).then((value) => value.trim());
}

/** The bot's src/erlc file, with a line of code for each rule. */
export function erlcFile(presets: ErlcAnswers['presets']): string {
  const used = presets.map(({ id, answers }) => ({ preset: PRESETS.find((p) => p.id === id)!, answers }));
  if (!used.length) {
    return `import { erlc } from '@ishaaq/scaffoldjs/erlc';

// Connects to your ER:LC server. The key comes from ERLC_SERVER_KEY in .env.
// Want automatic rules? See https://erlcjs.xyz/docs/guides/presets/
export default erlc();
`;
  }
  const imports = [...new Set(used.flatMap(({ preset }) => preset.imports))].sort();
  const lines = used.map(({ preset, answers }) => `    // ${preset.label}: ${preset.hint}\n    ${preset.code(answers)}`);
  const needsEvents = lines.some((line) => line.includes('ERLCEvents'));
  return `${needsEvents ? "import { ERLCEvents } from '@erlcjs/core';\n" : ''}import { ${imports.join(', ')} } from '@erlcjs/presets';
import { erlc } from '@ishaaq/scaffoldjs/erlc';

// Connects to your ER:LC server. The key comes from ERLC_SERVER_KEY in .env.
export default erlc({
  // Automatic rules. Learn more: https://erlcjs.xyz/docs/guides/presets/
  setup(client) {
${lines.join('\n')}
  },
});
`;
}

/** Adds everything ER:LC needs. Returns false if you have to edit src/index yourself. */
export function addErlc(project: Project, answers: ErlcAnswers): { files: string[]; indexDone: boolean } {
  const { root, lang } = project;
  writeNew(join(root, 'src', `erlc.${lang}`), erlcFile(answers.presets));
  const files = [`src/erlc.${lang}`, ...copyTemplate('erlc', project), ...(answers.map ? copyTemplate('erlc-map', project) : [])];
  editJson(join(root, 'package.json'), (pkg) => {
    pkg.dependencies['@erlcjs/core'] = '^2.1.0';
    if (answers.presets.length) pkg.dependencies['@erlcjs/presets'] = '^2.1.0';
    if (answers.map) pkg.dependencies['@erlcjs/map'] = '^2.1.0';
  });
  addEnv(root, [
    ['ERLC_SERVER_KEY', answers.serverKey, 'Your ER:LC server key, from the server settings in game'],
    ['ERLC_LOG_CHANNEL_ID', '', 'Discord channel ID for mod calls and kills (optional)'],
  ]);
  return { files, indexDone: addModule(join(root, 'src', `index.${lang}`), 'erlc', './erlc.js') };
}

/** Adds `import name from file` and puts it in `modules: [...]`. */
export function addModule(indexPath: string, name: string, from: string): boolean {
  if (!existsSync(indexPath)) return false;
  const code = readFileSync(indexPath, 'utf8');
  if (code.includes(`from '${from}'`)) return true;
  const withModule = /modules:\s*\[/.test(code)
    ? code.replace(/modules:\s*\[\s*(\]?)/, (_, end) => (end ? `modules: [${name}]` : `modules: [${name}, `))
    : code.replace(/createBot\(\{[ \t]*/, (start) => `${start}${code.includes('createBot({\n') ? `\n  modules: [${name}],` : ` modules: [${name}], `}`);
  if (withModule === code) return false;
  const lastImport = [...withModule.matchAll(/^import .*;$/gm)].at(-1);
  if (!lastImport) return false;
  const at = lastImport.index + lastImport[0].length;
  writeFileSync(indexPath, `${withModule.slice(0, at)}\nimport ${name} from '${from}';${withModule.slice(at)}`);
  return true;
}
