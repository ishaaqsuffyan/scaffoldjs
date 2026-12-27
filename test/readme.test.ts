import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { loadFolder } from '../src/loader.js';

// Every example in the README that starts with a file name must typecheck and load.
const root = join(import.meta.dirname, '..');
const dir = mkdtempSync(join(import.meta.dirname, '.tmp-readme-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('README examples work', async () => {
  const examples = [...readFileSync(join(root, 'README.md'), 'utf8').matchAll(/```js\n\/\/ (src\/\S+)\n([\s\S]*?)```/g)];
  expect(examples.length).toBeGreaterThan(12);
  for (const [, file, code] of examples) {
    mkdirSync(dirname(join(dir, file!)), { recursive: true });
    writeFileSync(join(dir, file!), code!);
  }
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
    extends: '../../tsconfig.json',
    compilerOptions: { allowJs: true, checkJs: true, declaration: false, paths: { '@ishaaq/scaffoldjs': ['../../src/index.ts'], '@ishaaq/scaffoldjs/erlc': ['../../src/erlc/index.ts'], '@ishaaq/scaffoldjs/voice': ['../../src/voice/index.ts'] } },
    include: ['src'],
    exclude: [],
  }));
  // index.js is shown twice, so the last one wins. Show tsc's message if it fails.
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', dir], { stdio: ['ignore', 'inherit', 'inherit'] });

  // Load them against the source instead of the built package.
  for (const [, file, code] of examples) {
    const depth = '../'.repeat(file!.split('/').length + 1);
    writeFileSync(join(dir, file!), code!.replace("'@ishaaq/scaffoldjs/voice'", `'${depth}src/voice/index.js'`).replace("'@ishaaq/scaffoldjs/erlc'", `'${depth}src/erlc/index.js'`).replace("'@ishaaq/scaffoldjs'", `'${depth}src/index.js'`));
  }
  const found = await loadFolder(join(dir, 'src'));
  expect([...found.commands.keys()].sort()).toEqual(['airhorn', 'alphabet', 'coin', 'cookie', 'fruit', 'greet', 'greeting', 'hello', 'help', 'profile', 'reset', 'roll', 'slap', 'whoami']);
}, 60_000);
