import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { indexFile } from '../src/cli/create.js';
import { addModule, erlcFile, PRESETS } from '../src/cli/erlcSetup.js';
import { addEnv } from '../src/cli/project.js';
import { KINDS, snippet, type Kind } from '../src/cli/snippets.js';
import { quote } from '../src/cli/ui.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(import.meta.dirname, '.tmp-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('scaffoldjs add erlc', () => {
  const after = (code: string) => {
    const file = join(dir, 'index.ts');
    writeFileSync(file, code);
    return [addModule(file, 'erlc', './erlc.js'), readFileSync(file, 'utf8')] as const;
  };

  it.each([
    ['a fresh bot', indexFile('!', []), /createBot\(\{\n  modules: \[erlc\],\n/],
    ['an empty list', "import { createBot } from '@ishaaq/scaffoldjs';\ncreateBot({ modules: [] }).start();\n", /modules: \[erlc\] \}/],
    ['another module', "import { createBot } from '@ishaaq/scaffoldjs';\ncreateBot({ modules: [other] }).start();\n", /modules: \[erlc, other\]/],
  ])('edits index for %s', (_, code, expected) => {
    const [done, result] = after(code);
    expect(done).toBe(true);
    expect(result).toMatch(expected);
    expect(result).toMatch(/from '@ishaaq\/scaffoldjs';\nimport erlc from '.\/erlc.js';/);
    expect(after(result)[1]).toBe(result); // running it twice changes nothing
  });

  it('leaves code it does not understand alone', () => {
    const code = "import { createBot } from '@ishaaq/scaffoldjs';\ncreateBot(options).start();\n";
    expect(after(code)).toEqual([false, code]);
  });

  it('escapes what people type', () => {
    const file = erlcFile([{ id: 'welcomePlayer', answers: { message: "Let's go \\ '); evil('" } }]);
    expect(file).toContain(quote("Let's go \\ '); evil('"));
    expect(new Function(`return ${quote("a'b\\c\nd")}`)()).toBe("a'b\\c\nd");
  });

  it('has code for every rule', () => {
    const all = PRESETS.map((p) => ({ id: p.id, answers: Object.fromEntries(p.questions.map((q) => [q.key, q.initial])) }));
    for (const p of PRESETS) for (const name of p.imports) expect(erlcFile(all)).toContain(name);
    expect(erlcFile(all)).not.toContain('undefined');
  });
});

it('keeps secrets out of .env.example and never replaces a value', () => {
  writeFileSync(join(dir, '.env'), 'A=mine');
  addEnv(dir, [['A', 'new', 'x'], ['B', 'secret', 'about b']]);
  expect(readFileSync(join(dir, '.env'), 'utf8')).toBe('A=mine\n# about b\nB=secret\n');
  expect(readFileSync(join(dir, '.env.example'), 'utf8')).toBe('# x\nA=\n# about b\nB=\n');
});

it('turns any name into a valid one', () => {
  expect(snippet('command', 'banUser')).toContain("createCommand('ban-user')");
  expect(snippet('button', 'confirmBan')).toMatch(/createButton\('confirm_ban'\)\n  .setLabel\('Confirm ban'\)/);
  for (const kind of Object.keys(KINDS) as Kind[]) expect(snippet(kind, 'hello')).not.toContain('undefined');
});
