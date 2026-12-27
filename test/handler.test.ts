import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot } from '../src/bot.js';
import { createButton, createCommand, createEvent, createModal, createPrefixCommand, createSelect, createSubcommand, createSubcommandGroup, createUserContextMenu, row, UserError } from '../src/index.js';
import type { Definition } from '../src/builders/definition.js';
import { Handler, type HandlerOptions } from '../src/handle.js';
import { Registry } from '../src/loader.js';
import { fakeDiscord, OTHER, permission, ROLE, USER, type Request } from './discord.js';

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});
beforeEach(() => { warn.mockClear(); error.mockClear(); });

function setup(definitions: Definition[], onError?: (e: unknown, where: string) => void, more: Partial<HandlerOptions> = {}) {
  const discord = fakeDiscord();
  const bot = new Bot({ prefix: '!', clientOptions: discord.clientOptions });
  discord.fill(bot.client);
  const registry = new Registry();
  definitions.forEach((d, i) => registry.add(d, `file${i}.ts`));
  const handler = new Handler({ registry, prefix: '!', ownerIds: new Set([OTHER]), onError, ...more });
  bot.client.on('interactionCreate', (i) => void handler.interaction(i));
  bot.client.on('messageCreate', (m) => void handler.message(m));
  const { client } = bot;
  /** Waits for the bot's answer. */
  const answer = async (n = 1): Promise<Request> => {
    await vi.waitFor(() => expect(discord.requests.length).toBeGreaterThanOrEqual(n));
    return discord.requests[n - 1]!;
  };
  return { ...discord, client, answer };
}
const text = (request: Request) => request.body.data?.content ?? request.body.content;
const isPrivate = (request: Request) => (request.body.data?.flags ?? 0) === 64;

describe('slash commands', () => {
  it('passes params, with undefined for optional ones left out', async () => {
    const seen = vi.fn();
    const d = setup([
      createCommand('ban').setDescription('x').addParam('user', 'member', { required: true }).addParam('days', 'integer').addParam('reason', 'string')
        .setExecute(async (i, args) => { seen(args.user.id, args.days, args.reason); await i.reply('ok'); }),
    ]);
    d.command(d.client, 'ban', [{ type: 6, name: 'user', value: OTHER }, { type: 4, name: 'days', value: 3 }], {}, {
      users: { [OTHER]: d.rawUser(OTHER, 'other') }, members: { [OTHER]: { ...d.withoutUser(d.rawMember(OTHER, 'other')), permissions: '0' } },
    });
    expect(text(await d.answer())).toBe('ok');
    expect(seen).toHaveBeenCalledWith(OTHER, 3, undefined);
  });

  it('says so when a member param already left', async () => {
    const d = setup([createCommand('kick').setDescription('x').addParam('who', 'member', { required: true }).setExecute((i) => i.reply('no'))]);
    d.command(d.client, 'kick', [{ type: 6, name: 'who', value: '100000000000000099' }], {}, { users: { '100000000000000099': d.rawUser('100000000000000099', 'gone') } });
    expect(text(await d.answer())).toMatch(/isn't in this server/);
  });

  it('runs subcommands, and the rules of the parent count too', async () => {
    const d = setup([
      createCommand('ticket').setDescription('x').setUserPermissions('ManageChannels')
        .addSubcommand(createSubcommand('close').setDescription('x').addParam('why', 'string').setExecute((i, a) => i.reply(`closed ${a.why}`))),
    ]);
    const options = [{ type: 1, name: 'close', options: [{ type: 3, name: 'why', value: 'done' }] }];
    d.command(d.client, 'ticket', options);
    expect(text(await d.answer(1))).toMatch(/Manage Channels/);
    d.command(d.client, 'ticket', options, { permissions: permission('ManageChannels') });
    expect(text(await d.answer(2))).toBe('closed done');
  });

  it('refuses privately: user, bot, role and owner rules', async () => {
    const make = (name: string) => createCommand(name).setDescription('x').setExecute((i) => i.reply('ran'));
    const d = setup([
      make('a').setUserPermissions('BanMembers'), make('b').setBotPermissions('BanMembers'), make('c').setRequiredRoles(ROLE), make('d').setOwnerOnly(),
    ]);
    d.command(d.client, 'a'); expect(text(await d.answer(1))).toMatch(/You need this permission: \*\*Ban Members/);
    expect(isPrivate(await d.answer(1))).toBe(true);
    d.command(d.client, 'b', [], { botPermissions: '0' }); expect(text(await d.answer(2))).toMatch(/I need this permission/);
    d.command(d.client, 'c'); expect(text(await d.answer(3))).toContain(`<@&${ROLE}>`);
    d.command(d.client, 'd'); expect(text(await d.answer(4))).toMatch(/owner/);
    d.command(d.client, 'a', [], { permissions: permission('Administrator') }); expect(text(await d.answer(5))).toBe('ran');
    d.command(d.client, 'c', [], { roles: [ROLE] }); expect(text(await d.answer(6))).toBe('ran');
    d.command(d.client, 'd', [], { user: OTHER }); expect(text(await d.answer(7))).toBe('ran');
  });

  it('has a cooldown per user', async () => {
    const d = setup([createCommand('ping').setDescription('x').setCooldown('1h').setExecute((i) => i.reply('pong'))]);
    d.command(d.client, 'ping'); expect(text(await d.answer(1))).toBe('pong');
    d.command(d.client, 'ping'); expect(text(await d.answer(2))).toMatch(/Slow down! Try again <t:\d+:R>/);
    d.command(d.client, 'ping', [], { user: OTHER }); expect(text(await d.answer(3))).toBe('pong');
  });

  it('shows UserError to the user, and hides other errors', async () => {
    const onError = vi.fn();
    const d = setup([
      createCommand('soft').setDescription('x').setExecute(() => { throw new UserError('Nope'); }),
      createCommand('hard').setDescription('x').setExecute(() => { throw new Error('secret'); }),
      createCommand('late').setDescription('x').setExecute(async (i) => { await i.deferReply(); throw new UserError('Late'); }),
    ], onError);
    d.command(d.client, 'soft'); expect(text(await d.answer(1))).toBe('Nope');
    expect(onError).not.toHaveBeenCalled();
    d.command(d.client, 'hard'); expect(text(await d.answer(2))).toMatch(/Something went wrong/);
    expect(onError).toHaveBeenCalledWith(expect.any(Error), '/hard');
    d.command(d.client, 'late');
    // reply, delete the public "thinking...", then answer privately
    const followUp = await d.answer(5);
    expect((await d.answer(4)).method).toBe('DELETE');
    expect([followUp.method, text(followUp), followUp.body.flags]).toEqual(['POST', 'Late', 64]);
  });

  it('never deletes the message when a button used deferUpdate', async () => {
    const d = setup([createButton('b').setExecute(async (i) => { await i.deferUpdate(); throw new UserError('No'); })]);
    d.click(d.client, 'b');
    const followUp = await d.answer(2);
    expect([followUp.method, text(followUp)]).toEqual(['POST', 'No']);
  });

  it('explains the 3 second rule', async () => {
    const d = setup([createCommand('slow').setDescription('x').setExecute((i) => i.reply('hi'))]);
    d.fail(404, 10062, 'Unknown interaction');
    d.command(d.client, 'slow');
    await vi.waitFor(() => expect(error.mock.calls.flat().join()).toMatch(/How to fix.*deferReply/));
  });

  it('warns when a command never replies', async () => {
    const d = setup([createCommand('quiet').setDescription('x').setExecute(() => {})]);
    d.command(d.client, 'quiet');
    await vi.waitFor(() => expect(warn.mock.calls.flat().join()).toMatch(/\/quiet finished without replying/));
  });

  it('answers in DMs instead of failing', async () => {
    const d = setup([
      createCommand('x').setDescription('x').setExecute((i) => i.reply('ran')),
      createCommand('y').setDescription('x').setAllowDMs().setExecute((i) => i.reply(`guild: ${i.guild}`)),
    ]);
    d.command(d.client, 'x', [], { dm: true });
    expect(text(await d.answer())).toMatch(/only works in servers/);
    d.command(d.client, 'y', [], { dm: true });
    expect(text(await d.answer(2))).toBe('guild: null');
  });

  it('sends at most 25 suggestions', async () => {
    const d = setup([
      createCommand('rule').setDescription('x').addParam('name', 'string').setAutocomplete('name', (q) => Array.from({ length: 40 }, (_, n) => `${q}${n}`)).setExecute((i) => i.reply('x')),
    ]);
    d.autocomplete(d.client, 'rule', 'name', 'r');
    const { choices } = (await d.answer()).body.data;
    expect([choices.length, choices[0]]).toEqual([25, { name: 'r0', value: 'r0' }]);
  });

  it('runs user context menus', async () => {
    const d = setup([createUserContextMenu('Inspect').setExecute((i, target) => i.reply(target.id))]);
    d.menu(d.client, 'Inspect', OTHER);
    expect(text(await d.answer())).toBe(OTHER);
  });
});

describe('components', () => {
  const customId = (component: { toJSON(): any }) => component.toJSON().custom_id as string;

  it('buttons get their params back with the right types, in any order', async () => {
    const seen = vi.fn();
    const button = createButton('go').addParam('id').addParam('n', 'number').addParam('yes', 'boolean')
      .setExecute(async (i, args) => { seen(args); await i.update('done'); });
    const d = setup([button]);
    d.click(d.client, customId(button.create({ yes: false, n: 1.5, id: '007:a|b%' })));
    await d.answer();
    expect(seen).toHaveBeenCalledWith({ id: '007:a|b%', n: 1.5, yes: false });
  });

  it('respects onlyFor, expiresIn, permissions and changed params', async () => {
    const button = createButton('go').addParam('id').setExecute((i) => i.reply('ran'));
    const guarded = createButton('ban').setUserPermissions('BanMembers').setExecute((i) => i.reply('ran'));
    const d = setup([button, guarded]);
    d.click(d.client, customId(button.create({ id: '1' }, { onlyFor: OTHER }))); expect(text(await d.answer(1))).toMatch(/isn't for you/);
    d.click(d.client, customId(button.create({ id: '1' }, { onlyFor: USER, expiresIn: '5m' }))); expect(text(await d.answer(2))).toBe('ran');
    d.click(d.client, 'go:1|e1'); expect(text(await d.answer(3))).toMatch(/expired/);
    d.click(d.client, 'go:1:2'); expect(text(await d.answer(4))).toMatch(/out of date/);
    d.click(d.client, customId(guarded.create())); expect(text(await d.answer(5))).toMatch(/Ban Members/);
  });

  it('create() takes only options when there are no params', () => {
    const json = createButton('b').setLabel('A').create({ label: 'B', style: 'Danger' }).toJSON() as any;
    expect([json.label, json.style, json.custom_id]).toEqual(['B', 4, 'b']);
  });

  it('refuses params that are missing or too long', () => {
    const button = createButton('go').addParam('id').setExecute(() => {});
    // @ts-expect-error id is missing
    expect(() => button.create({})).toThrow(/needs a string for "id"/);
    expect(() => button.create({ id: 'x'.repeat(100) })).toThrow(/too long: 103/);
  });

  it('leaves unknown buttons to collectors', async () => {
    const d = setup([]);
    d.click(d.client, 'someone-elses');
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(d.requests).toEqual([]);
  });

  it('menus give text, or real users and roles', async () => {
    const colours = createSelect('colours').setOptions('Red', 'Blue').addParam('from').setExecute((i, { values, from }) => i.reply(`${values} ${from}`));
    const roles = createSelect('roles', 'role').setExecute((i, { values }) => i.reply(values.map((r) => r.name).join()));
    const d = setup([colours, roles]);
    expect(row(colours.create({ from: 'x' })).toJSON().components).toHaveLength(1);
    d.pick(d.client, customId(colours.create({ from: 'me' })), 3, ['Red']); expect(text(await d.answer(1))).toBe('Red me');
    d.pick(d.client, customId(roles.create()), 6, [ROLE], { roles: { [ROLE]: { id: ROLE, name: 'Staff', permissions: '0', position: 1 } } });
    expect(text(await d.answer(2))).toBe('Staff');
  });

  it('forms give every kind of field, plus params', async () => {
    const seen = vi.fn();
    const form = createModal('form').setTitle('Form').addParam('ticket', 'number')
      .addField('title', 'text', { label: 'Title', min: 2 })
      .addField('topic', 'select', { label: 'Topic', options: ['Bug', 'Idea'] })
      .addField('level', 'radio', { label: 'Level', options: ['Low', 'High'], required: false })
      .addField('agree', 'checkbox', { label: 'Agree' })
      .addField('who', 'user', { label: 'Who', required: false })
      .setExecute(async (i, args) => { seen({ ...args, who: args.who.map((u) => u.id) }); await i.reply('ok'); });
    const json = form.create({ ticket: 5 }, { values: { title: 'Hello' } }).toJSON() as any;
    expect(json.components.map((c: any) => c.type)).toEqual([18, 18, 18, 18, 18]);
    expect(json.components[0].component).toMatchObject({ type: 4, custom_id: 'title', value: 'Hello', min_length: 2, required: true });
    expect(json.components[2].component.required).toBe(false);

    const d = setup([form]);
    const field = (component: object, id: number) => ({ type: 18, id, component: { id: id + 10, ...component } });
    d.submit(d.client, json.custom_id, [
      field({ type: 4, custom_id: 'title', value: 'Hey' }, 1), field({ type: 3, custom_id: 'topic', values: ['Bug'] }, 2),
      field({ type: 21, custom_id: 'level', value: null }, 3), field({ type: 23, custom_id: 'agree', value: true }, 4), field({ type: 5, custom_id: 'who', values: [OTHER] }, 5),
    ], { users: { [OTHER]: d.rawUser(OTHER, 'other') } });
    expect(text(await d.answer())).toBe('ok');
    expect(seen).toHaveBeenCalledWith({ ticket: 5, title: 'Hey', topic: ['Bug'], level: undefined, agree: true, who: [OTHER] });
  });
});

describe('prefix commands', () => {
  const warnCommand = () =>
    createPrefixCommand('warn').addAliases('w').setCooldown('1h').addParam('user', 'member', { required: true }).addParam('reason', 'string', { rest: true })
      .setExecute((m, { user, reason }) => m.reply(`${user.id} ${reason}`));

  it('reads mentions and the rest of the message, by name or alias', async () => {
    const d = setup([warnCommand()]);
    d.say(d.client, `!W <@${OTHER}> being  very "loud"`);
    expect(text(await d.answer())).toBe(`${OTHER} being  very "loud"`);
  });

  it('explains mistakes, and a mistake does not start the cooldown', async () => {
    const d = setup([warnCommand()]);
    d.say(d.client, '!warn'); expect(text(await d.answer(1))).toBe('`user` is missing. Use it like this: `!warn <user> [reason]`');
    d.say(d.client, '!warn bob'); expect(text(await d.answer(2))).toMatch(/`user` should be a @mention/);
    d.say(d.client, `!warn ${OTHER}`); expect(text(await d.answer(3))).toBe(`${OTHER} undefined`);
    d.say(d.client, `!warn ${OTHER}`); expect(text(await d.answer(4))).toMatch(/Slow down/);
  });

  it('reads numbers, choices, quotes and roles', async () => {
    const d = setup([
      createPrefixCommand('set').addParam('n', 'integer', { required: true, max: 10 }).addParam('mode', 'string', { required: true, choices: ['a b', 'c'] }).addParam('role', 'role')
        .setExecute((m, args) => m.reply(`${args.n + 1} ${args.mode} ${args.role?.name}`)),
    ]);
    d.say(d.client, '!set 4 "a b" staff'); expect(text(await d.answer(1))).toBe('5 a b Staff');
    d.say(d.client, '!set 11 c'); expect(text(await d.answer(2))).toMatch(/at most 10/);
    d.say(d.client, '!set 1 z'); expect(text(await d.answer(3))).toMatch(/must be one of/);
    d.say(d.client, '!set 1.5 c'); expect(text(await d.answer(4))).toMatch(/whole number/);
  });

  it('ignores normal chat', async () => {
    const d = setup([warnCommand()]);
    d.say(d.client, 'warn me'); d.say(d.client, '!'); d.say(d.client, '!unknown'); d.say(d.client, '! warn');
    await new Promise((r) => setTimeout(r, 30));
    expect(d.requests).toEqual([]);
  });
});

describe('more command features', () => {
  it('runs subcommands in groups', async () => {
    const add = createSubcommand('add').setDescription('x').addParam('n', 'integer', { required: true }).setExecute((i, { n }) => i.reply(`added ${n}`));
    const config = createCommand('config').setDescription('x')
      .addSubcommandGroup(createSubcommandGroup('roles').setDescription('x').addSubcommand(add))
      .addSubcommand(createSubcommand('add').setDescription('x').setExecute((i) => i.reply('other')));
    const d = setup([config]);
    d.command(d.client, 'config', [{ type: 2, name: 'roles', options: [{ type: 1, name: 'add', options: [{ type: 4, name: 'n', value: 2 }] }] }]);
    expect(text(await d.answer(1))).toBe('added 2');
    d.command(d.client, 'config', [{ type: 1, name: 'add', options: [] }]);
    expect(text(await d.answer(2))).toBe('other');
    expect(config.toJSON()).toMatchObject({ options: [{ type: 2, name: 'roles', options: [{ type: 1, name: 'add' }] }, { type: 1, name: 'add' }] });
  });

  it('sends every setting to Discord', () => {
    const json = createCommand('x').setDescription('x').setNSFW().setUserInstall().setTranslations({ nl: { name: 'ix', description: 'iks' } })
      .addParam('c', 'string', { choices: [{ name: 'Red', value: 'r' }, 'b'] }).addParam('where', 'channel', { channelTypes: ['GuildText'] }).toJSON();
    expect(json).toMatchObject({
      nsfw: true, contexts: [0, 1, 2], integration_types: [0, 1], name_localizations: { nl: 'ix' }, description_localizations: { nl: 'iks' },
      options: [{ choices: [{ name: 'Red', value: 'r' }, { name: 'b', value: 'b' }] }, { channel_types: [0] }],
    });
  });

  it('runs prefix subcommands, with their own usage and labelled choices', async () => {
    const d = setup([
      createPrefixCommand('role').setCooldown('1h').addSubcommand(
        createPrefixCommand('give').addAliases('g').addParam('colour', 'string', { required: true, choices: [{ name: 'Red', value: '#f00' }] }).setExecute((m, { colour }) => m.reply(colour)),
      ),
    ]);
    d.say(d.client, '!role'); expect(text(await d.answer(1))).toBe('Use it like this: `!role <give>`');
    d.say(d.client, '!role give'); expect(text(await d.answer(2))).toMatch(/`!role give <colour>`/);
    d.say(d.client, '!role G red'); expect(text(await d.answer(3))).toBe('#f00');
    d.say(d.client, '!role g red'); expect(text(await d.answer(4))).toMatch(/Slow down/);
  });

  it('shares cooldowns and allows several uses', async () => {
    const d = setup([createCommand('x').setDescription('x').setCooldown('1h', { per: 'server', uses: 2 }).setExecute((i) => i.reply('ran'))]);
    const seen = [];
    for (const [n, user] of [USER, OTHER, USER].entries()) { d.command(d.client, 'x', [], { user }); seen.push(text(await d.answer(n + 1))); }
    expect(seen.slice(0, 2)).toEqual(['ran', 'ran']);
    expect(seen[2]).toMatch(/Slow down/);
  });

  it('offers to buy premium features', async () => {
    const d = setup([createCommand('x').setDescription('x').setPremium('100000000000000055').setExecute((i) => i.reply('ran'))]);
    d.command(d.client, 'x');
    expect((await d.answer()).body.data.components[0].components[0]).toEqual({ type: 2, style: 6, sku_id: '100000000000000055' });
  });

  it('runs the before and after hooks', async () => {
    const after = vi.fn();
    const make = (n: string) => createCommand(n).setDescription('x').setExecute((i) => i.reply('ran'));
    const d = setup([make('ok'), make('no')], undefined, { before: (_, info) => info.name !== '/no', after: (_, info) => after(info) });
    d.command(d.client, 'ok'); expect(text(await d.answer(1))).toBe('ran');
    d.command(d.client, 'no'); expect(text(await d.answer(2))).toMatch(/can't use this right now/);
    expect(after.mock.calls.map(([info]) => [info.name, info.ok])).toEqual([['/ok', true], ['/no', false]]);
  });
});

describe('mistakes in the code', () => {
  const cases: [string, () => unknown, RegExp][] = [
    ['uppercase name', () => createCommand('Ban'), /must be lowercase. Try "ban"/],
    ['space in name', () => createCommand('my command'), /no spaces/],
    ['no description', () => createCommand('a').setExecute(() => {}).validate(), /needs a description/],
    ['no execute', () => createCommand('a').setDescription('x').validate(), /does nothing yet/],
    ['param order', () => createCommand('a').addParam('x', 'string').addParam('y', 'string', { required: true }), /required params first/],
    ['bad cooldown', () => createCommand('a').setCooldown('5 seconds'), /'30s', '5m'/],
    ['rest not last', () => createPrefixCommand('a').addParam('x', 'string', { rest: true }).addParam('y', 'string'), /must be the last/],
    ['wrong subcommand', () => createCommand('a').addSubcommand(createCommand('b')), /createSubcommand\('b'\)/],
    ['six fields', () => { let m: any = createModal('m').setTitle('t').setExecute(() => {}); for (let i = 0; i < 6; i++) m = m.addField(`f${i}`, 'text', { label: 'x' }); m.validate(); }, /1 to 5/],
    ['same field and param', () => createModal('m').addParam('x').addField('x', 'text', { label: 'x' }), /"x" twice/],
    ['same name', () => { const r = new Registry(); const e = () => createButton('b').setExecute(() => {}); r.add(e(), 'one.ts'); r.add(e(), 'two.ts'); }, /called "b" in one.ts/],
  ];
  it.each(cases)('%s', (_, run, message) => expect(run).toThrow(message));

  it('an event needs setExecute', () => expect(() => createEvent('clientReady').validate()).toThrow(/does nothing yet/));
});
