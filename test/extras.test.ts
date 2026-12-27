import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { createAudioResource } from '@discordjs/voice';
import ffmpeg from 'ffmpeg-static';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot } from '../src/bot.js';
import { closeDatabase } from '../src/database.js';
import { Cooldowns } from '../src/cooldowns.js';
import { box, chunk, confirm, createCommand, createHelpCommand, createPrefixCommand, createStore, createTask, createTimer, createTranslator, layout, line, linkButton, paginate, section } from '../src/index.js';
import { Scheduler } from '../src/scheduler.js';
import { fakeDiscord, GUILD, OTHER } from './discord.js';

vi.stubEnv('DATABASE_FILE', ':memory:');
vi.spyOn(console, 'log').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});
beforeEach(() => void error.mockClear());
afterEach(() => { closeDatabase(); vi.useRealTimers(); });

describe('stores', () => {
  it('saves any value, and starts with the starting value', () => {
    const coins = createStore('coins', 0);
    expect([coins.get('a'), coins.has('a')]).toEqual([0, false]);
    expect(coins.add('a', 5)).toBe(5);
    coins.add('b', 9); coins.add('a', -1);
    expect(coins.top(1)).toEqual([['b', 9]]);
    expect(coins.entries()).toEqual([['a', 4], ['b', 9]]);
    expect([coins.delete('a'), coins.delete('a'), coins.get('a')]).toEqual([true, false, 0]);
    expect(createStore('other', '').get('b')).toBe('');
  });

  it('never changes the starting value', () => {
    const lists = createStore<string[]>('lists', []);
    lists.get('a').push('oops');
    expect(lists.get('b')).toEqual([]);
    expect(lists.update('a', (list) => [...list, "it's"])).toEqual(["it's"]);
    expect(() => lists.set('a', undefined as any)).toThrow(/can't save undefined/);
  });

  it('keeps saved cooldowns', () => {
    const rule = { ms: 60_000, per: 'user', uses: 1, save: true } as const;
    expect(new Cooldowns().use('x', rule)).toBeUndefined();
    expect(new Cooldowns().use('x', rule)).toBeInstanceOf(Date);
    expect(new Cooldowns().use('x', { ...rule, save: false })).toBeUndefined();
  });
});

describe('tasks', () => {
  const at = (iso: string) => Date.parse(iso);
  const next = (task: ReturnType<typeof createTask>, now: string) => new Date(task.next(at(now))).toISOString();

  it('knows the next time, also when the clocks change', () => {
    const daily = createTask('d').setDaily('09:00', 'Europe/London');
    expect(next(daily, '2026-01-10T08:59:00Z')).toBe('2026-01-10T09:00:00.000Z');
    expect(next(daily, '2026-01-10T09:00:00Z')).toBe('2026-01-11T09:00:00.000Z');
    expect(next(daily, '2026-03-28T12:00:00Z')).toBe('2026-03-29T08:00:00.000Z'); // summer time starts
    expect(next(daily, '2026-10-24T12:00:00Z')).toBe('2026-10-25T09:00:00.000Z'); // and ends
    expect(next(createTask('n').setDaily('23:30', 'America/New_York'), '2026-12-31T23:00:00Z')).toBe('2027-01-01T04:30:00.000Z');
    expect(next(createTask('w').setWeekly('Monday', '18:00', 'UTC'), '2026-12-28T18:00:00Z')).toBe('2027-01-04T18:00:00.000Z');
  });

  it('explains wrong times', () => {
    expect(() => createTask('x').setDaily('9:00')).toThrow(/like '09:00'/);
    expect(() => createTask('x').setDaily('09:00', 'London')).toThrow(/not a time zone/);
    expect(() => createTask('x').setExecute(() => {}).validate()).toThrow(/has no time/);
  });

  it('repeats, even after an error, and never overlaps', async () => {
    vi.useFakeTimers();
    let runs = 0;
    const onError = vi.fn();
    const scheduler = new Scheduler({} as any, onError);
    scheduler.start([createTask('t').setEvery('10s').setRunOnStart().setExecute(async () => { runs++; if (runs === 2) throw new Error('x'); })], new Map());
    await vi.advanceTimersByTimeAsync(30_500);
    expect([runs, onError.mock.calls.length]).toEqual([4, 1]);
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs).toBe(4);
  });
});

it('timers run once, survive a restart, and can be cancelled', async () => {
  vi.useFakeTimers();
  const seen = vi.fn();
  const timer = createTimer('remind').addParam('who').addParam('n', 'number').setExecute((_, args) => seen(args));
  timer.start('10s', { who: 'a', n: 1 });
  const cancelled = timer.start('5s', { who: 'b', n: 2 });
  expect([timer.cancel(cancelled), timer.cancel(cancelled)]).toEqual([true, false]);
  // @ts-expect-error n is missing
  expect(() => timer.start('5s', { who: 'c' })).toThrow(/needs a number for "n"/);
  const timers = new Map([['remind', timer]]);
  const first = new Scheduler({} as any);
  first.start([], timers);
  await vi.advanceTimersByTimeAsync(5_000);
  first.stop();
  await vi.advanceTimersByTimeAsync(20_000); // offline when it was due
  expect(seen).not.toHaveBeenCalled();
  const second = new Scheduler({} as any);
  second.start([], timers);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(seen.mock.calls).toEqual([[{ who: 'a', n: 1 }]]);
  second.stop();
});

describe('replies', () => {
  async function run(options: Partial<ConstructorParameters<typeof Bot>[0]>, ...definitions: any[]) {
    const discord = fakeDiscord();
    const bot = new Bot({ prefix: '!', folder: 'test/fixtures/none', clientOptions: discord.clientOptions, ...options });
    await bot.load();
    discord.fill(bot.client);
    definitions.forEach((d, i) => bot.registry.add(d, `src/commands/${i ? 'fun' : 'general'}/${i}.ts`));
    const wait = async (n: number) => { await vi.waitFor(() => expect(discord.requests.length).toBeGreaterThanOrEqual(n)); return discord.requests[n - 1]!; };
    return { ...discord, bot, client: bot.client, wait };
  }

  it('paginate turns pages, only for the right person', async () => {
    const d = await run({}, createCommand('list').setDescription('x').setExecute((i) => paginate(i, ['one', 'two', 'three'])));
    d.command(d.client, 'list');
    const first = await d.wait(1);
    expect(first.body.data).toMatchObject({ content: 'one', components: [{ components: [{ disabled: true }, { label: '1 / 3' }, { disabled: false }] }] });
    const messageId = d.lastMessageId();
    await new Promise((r) => setTimeout(r, 20));
    d.click(d.client, '~next', { messageId }); expect((await d.wait(2)).body.data.content).toBe('two');
    d.click(d.client, '~next', { messageId, user: OTHER }); expect((await d.wait(3)).body.data.content).toMatch(/isn't for you/);
    d.click(d.client, '~back', { messageId }); expect((await d.wait(4)).body.data.content).toBe('one');
  });

  it('confirm waits for yes or no', async () => {
    const answers: boolean[] = [];
    const d = await run({}, createCommand('ask').setDescription('x').setExecute(async (i) => void answers.push(await confirm(i, 'Sure?', { time: '1s' }))));
    for (const [round, id] of ['~yes', '~no', undefined].entries()) {
      const before = d.requests.length;
      d.command(d.client, 'ask');
      expect((await d.wait(before + 1)).body.data).toMatchObject({ content: 'Sure?', flags: 64 });
      await new Promise((r) => setTimeout(r, 20));
      if (id) d.click(d.client, id, { messageId: d.lastMessageId() });
      await vi.waitFor(() => expect(answers.length).toBe(round + 1), 3_000);
    }
    expect(answers).toEqual([true, false, false]);
    expect(d.requests.at(-1)!.body.content).toMatch(/no answer/);
  });

  it('help lists what this person can use, by folder', async () => {
    const d = await run({},
      createHelpCommand(),
      createCommand('ban').setDescription('Bans').setUserPermissions('BanMembers').setExecute(() => {}),
      createCommand('joke').setDescription('Tells a joke').addParam('topic', 'string', { description: 'About what' }).setExecute(() => {}),
      createPrefixCommand('hi').addAliases('hey').setExecute(() => {}),
    );
    d.bot.commandIds.set('joke', '5');
    d.command(d.client, 'help');
    const shown = (await d.wait(1)).body.data;
    expect([shown.embeds[0].title, shown.flags, shown.components[0].components[1].label]).toEqual(['Fun', 64, '1 / 2']);
    expect(shown.embeds[0].description).toContain('</joke:5>\nTells a joke');
    expect(shown.embeds[0].description).toContain('`!hi`');
    expect(shown.embeds[0].description).not.toContain('ban');
    d.command(d.client, 'help', [{ type: 3, name: 'command', value: 'joke' }]);
    expect((await d.wait(2)).body.data.embeds[0].fields[0].value).toBe('`topic` (optional): About what');
    d.autocomplete(d.client, 'help', 'command', 'jo');
    expect((await d.wait(3)).body.data.choices).toEqual([{ name: '/joke', value: '/joke' }]);
  });

  it('adds commands in the right place', async () => {
    const run2 = async (options: object) => {
      const d = await run(options,
        createCommand('a').setDescription('x').setExecute(() => {}),
        createCommand('dm').setDescription('x').setAllowDMs().setExecute(() => {}),
        createCommand('one').setDescription('x').setServers(GUILD).setExecute(() => {}));
      const { ClientApplication } = await import('discord.js');
      (d.client as any).application = Reflect.construct(ClientApplication as any, [d.client, { id: '7' }]);
      await (d.bot as any).registerCommands(d.client);
      return d.requests.map((r) => [r.path.replace('/applications/7', ''), r.body.map((c: any) => c.name).join()]);
    };
    expect(await run2({ guildId: GUILD })).toEqual([['/commands', 'dm'], [`/guilds/${GUILD}/commands`, 'a,one']]);
    vi.stubEnv('DISCORD_GUILD_ID', '');
    expect(await run2({})).toEqual([['/commands', 'a,dm'], [`/guilds/${GUILD}/commands`, 'one']]);
  });
});

it('layouts become the parts Discord expects', () => {
  const { components, flags } = layout('Hi', box({ color: 'Red' }, '# Title', line(), section('Site', linkButton('Open', 'https://a.b'))));
  expect(flags).toBe(32768);
  expect(components.map((c) => c.toJSON())).toMatchObject([
    { type: 10, content: 'Hi' },
    { type: 17, accent_color: 0xed4245, components: [{ type: 10 }, { type: 14 }, { type: 9, accessory: { type: 2, style: 5 } }] },
  ]);
});

it('translates, with a fallback', () => {
  const t = createTranslator({ en: { hi: 'Hello {name}', bye: 'Bye' }, nl: { hi: 'Hallo {name}' } });
  expect(t({ locale: 'nl' }, 'hi', { name: 'Sam' })).toBe('Hallo Sam');
  expect(t({ locale: 'nl' }, 'bye')).toBe('Bye');
  expect(t('en-GB', 'hi')).toBe('Hello {name}');
  // @ts-expect-error no such text
  expect(() => t('en', 'nope')).toThrow(/no text called "nope"/);
});

it('chunk cuts lists', () => expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]));

describe('voice', () => {
  const sound = join(import.meta.dirname, '.tmp-beep.mp3');
  afterAll(() => rmSync(sound, { force: true }));
  it('turns a sound file into packets Discord can play', async () => {
    execFileSync(ffmpeg as unknown as string, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', sound]);
    const resource = createAudioResource(sound);
    const packets = await new Promise<number>((resolve, reject) => {
      let n = 0;
      resource.playStream.on('data', () => n++).on('end', () => resolve(n)).on('error', reject);
    });
    expect(packets).toBeGreaterThan(40); // 20 ms each
  });

  it('only accepts files that exist and web links', async () => {
    const { VoicePlayer, getVoice } = await import('../src/voice/index.js');
    const connection = { subscribe() {}, on() {}, state: { status: 'destroyed' }, destroy() {} };
    const player = new VoicePlayer({ id: '1' } as any, connection as any);
    expect(() => player.play({ title: 'x', source: 'nope.mp3' })).toThrow(/no file called/);
    expect(() => player.play({ title: 'x', source: 'concat:a|b' })).toThrow(/must be a file, or a link/);
    execFileSync(ffmpeg as unknown as string, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', sound]);
    expect([player.play({ title: 'a', source: sound }), player.play({ title: 'b', source: sound })]).toEqual([0, 1]);
    expect(player.skip()?.title).toBe('a');
    await vi.waitFor(() => expect(player.current?.title).toBe('b'));
    player.leave();
    expect(() => getVoice('1')).toThrow(/not in a voice channel/);
  });
});
