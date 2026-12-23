import { Events } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot, type BotOptions } from '../src/bot.js';
import { createErlcEvent, erlc, getErlcPlayer, getErlcServer, suggestErlcPlayers } from '../src/erlc/index.js';
import { loadFolder } from '../src/loader.js';
import { fakeDiscord, GUILD } from './discord.js';

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});
vi.spyOn(console, 'log').mockImplementation(() => {});
beforeEach(() => { warn.mockClear(); error.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('loading files', () => {
  it('finds everything that is exported, and joins subcommands', async () => {
    const found = await loadFolder('test/fixtures/good');
    expect([...found.commands.keys()]).toEqual(['ticket']);
    expect(found.commands.get('ticket')!.subcommands.map((s) => s.name)).toEqual(['close']);
    expect([...found.buttons.keys()]).toEqual(['yes', 'no']);
    expect(found.events.map((e) => e.name)).toEqual(['guildMemberAdd']);
  });

  it('lists every mistake at once, with the file', async () => {
    const message = await loadFolder('test/fixtures/bad').catch((e: Error) => e.message);
    expect(message).toMatch(/3 problems/);
    expect(message).toMatch(/commands\/a\.ts: nothing is exported. Write "export default"/);
    expect(message).toMatch(/commands\/b\.ts: Command "b" needs a description/);
    expect(message).toMatch(/components\/c\.ts: .*missing\.js/);
    await expect(loadFolder('test/fixtures/lost')).rejects.toThrow(/"alone" isn't used/);
  });
});

describe('starting', () => {
  async function online(options: BotOptions = {}) {
    const discord = fakeDiscord();
    const bot = new Bot({ folder: 'test/fixtures/good', intents: ['GuildMembers'], clientOptions: discord.clientOptions, ...options });
    await bot.load();
    discord.fill(bot.client);
    const { ClientApplication } = await import('discord.js');
    (bot.client as any).application = Reflect.construct(ClientApplication as any, [bot.client, { id: '100000000000000007' }]);
    bot.client.emit(Events.ClientReady, bot.client as any);
    return { ...discord, bot };
  }

  it('adds commands to the test server, or everywhere', async () => {
    const one = await online({ guildId: GUILD });
    await vi.waitFor(() => expect(one.requests.some((r) => r.method === 'PUT')).toBe(true));
    const put = one.requests.find((r) => r.method === 'PUT')!;
    expect(put.path).toBe(`/applications/100000000000000007/guilds/${GUILD}/commands`);
    expect(put.body[0]).toMatchObject({ name: 'ticket', options: [{ type: 1, name: 'close' }] });
    vi.stubEnv('DISCORD_GUILD_ID', '');
    const all = await online();
    await vi.waitFor(() => expect(all.requests.find((r) => r.method === 'PUT')?.path).toBe('/applications/100000000000000007/commands'));
  });

  it('gives an invite link when the bot is not in the server', async () => {
    const { requests } = await online({ guildId: '100000000000009999' });
    await vi.waitFor(() => expect(warn.mock.calls.flat().join()).toMatch(/oauth2\/authorize\?client_id=/));
    expect(requests.some((r) => r.method === 'PUT')).toBe(false);
  });

  it('stops when an intent is missing', async () => {
    await expect(new Bot({ folder: 'test/fixtures/good' }).load()).rejects.toThrow(/"guildMemberAdd" event never happens without the GuildMembers intent/);
  });

  it('keeps running when a module breaks', async () => {
    const start = vi.fn();
    await online({ modules: [{ name: 'broken', start: () => { throw new Error('x'); } }, { name: 'fine', start }] });
    await vi.waitFor(() => expect(start).toHaveBeenCalled());
    expect(error.mock.calls.flat().join()).toMatch(/Module "broken" couldn't start/);
  });
});

describe('ER:LC', () => {
  const player = (name: string, id: number) => ({
    Player: `${name}:${id}`, Permission: 'Normal', Callsign: '', Team: 'Civilian', WantedStars: 0,
    Location: { LocationX: 0, LocationZ: 0, PostalCode: '1', StreetName: 'Main', BuildingNumber: '1' },
  });
  const server = (players: object[]) => ({
    Name: 'My server', OwnerId: 1, CoOwnerIds: [], CurrentPlayers: players.length, MaxPlayers: 40, JoinKey: 'abc', AccVerifiedReq: 'Disabled', TeamBalance: false,
    Players: players, Staff: { Admins: {}, Mods: {}, Helpers: {} }, JoinLogs: [], Queue: [], KillLogs: [], CommandLogs: [], ModCalls: [], EmergencyCalls: [], Vehicles: [],
  });

  it('says it is not set up without a key, and the bot keeps working', async () => {
    vi.stubEnv('ERLC_SERVER_KEY', '');
    await erlc().start({} as any, []);
    expect(warn.mock.calls.flat().join()).toMatch(/ER:LC is off/);
    expect(() => getErlcServer()).toThrow(/isn't set up/);
    expect(suggestErlcPlayers('')).toEqual([]);
  });

  it('connects with the real erlc.js client, runs events and finds players', async () => {
    let players = [player('Builderman', 156)];
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(server(players))));
    vi.stubEnv('ERLC_SERVER_KEY', 'abcdefghijklmnop-ServerId123');
    const joined = vi.fn();
    const setup = vi.fn();
    const module = erlc({ pollingRateMs: 500, setup });
    await module.start({} as any, [createErlcEvent('playerJoin').setExecute((p) => joined(p.username))]);
    expect(setup).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(getErlcServer().info?.name).toBe('My server'), 5_000);
    players = [...players, player('Roblox', 1)];
    await vi.waitFor(() => expect(joined).toHaveBeenCalledWith('Roblox'), 5_000);
    expect(getErlcPlayer('BUILDERMAN ').id).toBe(156);
    expect(() => getErlcPlayer('nobody')).toThrow(/\*\*nobody\*\* isn't in the ER:LC server/);
    expect(suggestErlcPlayers('b')).toEqual(['Builderman', 'Roblox']);
    await module.stop!();
    expect(() => getErlcServer()).toThrow(/isn't set up/);
  });

  it('rejects unknown events', () => {
    expect(() => createErlcEvent('playerJump' as any)).toThrow(/no event called "playerJump"/);
  });
});
