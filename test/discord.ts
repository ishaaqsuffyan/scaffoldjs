import { type Client, PermissionsBitField, type ClientOptions } from 'discord.js';

/*
 * A real discord.js client that never touches the network. We feed it the raw data Discord would
 * send, and record the HTTP requests it makes in answer.
 */
export const GUILD = '100000000000000001';
export const CHANNEL = '100000000000000002';
export const USER = '100000000000000003';
export const BOT = '100000000000000004';
export const OTHER = '100000000000000005';
export const ROLE = '100000000000000006';
export const APP = '100000000000000007';

export interface Request {
  method: string;
  path: string;
  body: any;
}

let lastId = 200000000000000000n;
const newId = () => String(++lastId);
const allPermissions = String(PermissionsBitField.All);
const rawUser = (id: string, name: string, bot = false) => ({ id, username: name, discriminator: '0', global_name: null, avatar: null, bot });
const rawMember = (id: string, name: string, roles: string[] = []) => ({
  user: rawUser(id, name, id === BOT),
  roles,
  nick: null,
  joined_at: '2024-01-01T00:00:00.000Z',
  deaf: false,
  mute: false,
  flags: 0,
});
const withoutUser = ({ user: _, ...member }: ReturnType<typeof rawMember>) => member;
const rawMessage = (content: string, author = USER) => ({
  id: newId(), channel_id: CHANNEL, guild_id: GUILD, author: rawUser(author, author === USER ? 'ishy' : 'bot', author === BOT),
  member: withoutUser(rawMember(author, 'x')), content, timestamp: new Date().toISOString(), edited_timestamp: null, tts: false,
  mention_everyone: false, mentions: [], mention_roles: [], attachments: [], embeds: [], pinned: false, type: 0, components: [],
});

export function fakeDiscord() {
  const requests: Request[] = [];
  let lastMessage = '';
  let failNext: { status: number; code: number; message: string } | undefined;

  const makeRequest = async (url: string, init: any) => {
    const { pathname } = new URL(url);
    const path = pathname.replace(/^\/api\/v\d+/, '');
    let body: any;
    if (typeof init.body === 'string') body = JSON.parse(init.body);
    requests.push({ method: init.method, path, body });
    if (failNext) {
      const { status, ...error } = failNext;
      failNext = undefined;
      return Response.json(error, { status });
    }
    if (/^\/interactions\/.*callback$/.test(path) && url.includes('with_response=true')) {
      const message = rawMessage(body.data.content, BOT);
      lastMessage = message.id;
      return Response.json({ interaction: { id: '1', type: 2 }, resource: { type: 4, message } });
    }
    if (/^\/webhooks\//.test(path) && init.method !== 'DELETE') return Response.json({ ...rawMessage(body?.content ?? '', BOT), id: lastMessage || newId() });
    const user = path.match(/^\/users\/(\d+)$/);
    if (user) return Response.json(rawUser(user[1]!, 'someone'));
    const member = path.match(/^\/guilds\/\d+\/members\/(\d+)$/);
    if (member) return member[1] === '999999999999999999' ? Response.json({ code: 10007, message: 'Unknown Member' }, { status: 404 }) : Response.json(rawMember(member[1]!, 'someone'));
    if (/^\/channels\/\d+\/messages/.test(path)) return Response.json(rawMessage(body?.content ?? '', BOT));
    if (/^\/applications\/@me/.test(path)) return Response.json({ id: APP, name: 'app', owner: rawUser(USER, 'ishy') });
    if (/\/commands$/.test(path)) return Response.json(body.map((c: any) => ({ ...c, id: newId(), application_id: APP, version: newId() })));
    return new Response(null, { status: 204 });
  };

  const clientOptions: Partial<ClientOptions> = { rest: { makeRequest: makeRequest as never, retries: 0 } };

  /** Puts a server, a channel and some people in the client's cache. */
  function fill(client: Client) {
    const c = client as any;
    client.token = 'fake';
    client.rest.setToken('fake');
    c.user = c.users._add(rawUser(BOT, 'bot', true));
    c.guilds._add({
      id: GUILD, name: 'Test server', owner_id: OTHER, unavailable: false, member_count: 3,
      roles: [
        { id: GUILD, name: '@everyone', permissions: '0', position: 0, color: 0, hoist: false, managed: false, mentionable: false },
        { id: ROLE, name: 'Staff', permissions: '0', position: 1, color: 0, hoist: false, managed: false, mentionable: false },
      ],
      channels: [{ id: CHANNEL, type: 0, name: 'general', position: 0, permission_overwrites: [] }],
      members: [rawMember(USER, 'ishy'), rawMember(BOT, 'bot'), rawMember(OTHER, 'other')],
      emojis: [], stickers: [], features: [],
    });
  }

  /** Sends an interaction to the client, as if someone clicked or typed. */
  function interact(client: Client, type: number, data: object, extra: { user?: string; permissions?: string; botPermissions?: string; roles?: string[]; dm?: boolean; messageId?: string } = {}) {
    const user = extra.user ?? USER;
    const person = extra.dm
      ? { user: rawUser(user, 'ishy') }
      : { guild_id: GUILD, guild: { id: GUILD, features: [], locale: 'en-US' }, member: { ...rawMember(user, 'ishy', extra.roles), permissions: extra.permissions ?? '0' } };
    (client as any).actions.InteractionCreate.handle({
      id: newId(), application_id: APP, token: 'token', version: 1, type, data, channel_id: CHANNEL,
      channel: { id: CHANNEL, type: extra.dm ? 1 : 0, name: 'general' }, locale: 'en-US', guild_locale: 'en-US',
      app_permissions: extra.botPermissions ?? allPermissions, entitlements: [], authorizing_integration_owners: {}, context: 0,
      attachment_size_limit: 1e7,
      ...person,
      ...(type === 3 ? { message: { ...rawMessage('a message', BOT), ...(extra.messageId && { id: extra.messageId }) } } : {}),
    });
  }

  return {
    requests,
    lastMessageId: () => lastMessage,
    clientOptions,
    fill,
    fail: (status: number, code: number, message: string) => (failNext = { status, code, message }),
    command: (client: Client, name: string, options: object[] = [], extra?: Parameters<typeof interact>[3], resolved?: object) =>
      interact(client, 2, { id: newId(), name, type: 1, options, resolved }, extra),
    menu: (client: Client, name: string, target: string) =>
      interact(client, 2, { id: newId(), name, type: 2, target_id: target, resolved: { users: { [target]: rawUser(target, 'target') } } }),
    autocomplete: (client: Client, name: string, option: string, value: string) =>
      interact(client, 4, { id: newId(), name, type: 1, options: [{ type: 3, name: option, value, focused: true }] }),
    click: (client: Client, customId: string, extra?: Parameters<typeof interact>[3]) =>
      interact(client, 3, { custom_id: customId, component_type: 2 }, extra),
    pick: (client: Client, customId: string, componentType: number, values: string[], resolved?: object) =>
      interact(client, 3, { custom_id: customId, component_type: componentType, values, resolved }),
    submit: (client: Client, customId: string, components: object[], resolved?: object) =>
      interact(client, 5, { custom_id: customId, components, resolved }),
    say: (client: Client, content: string) => (client as any).actions.MessageCreate.handle(rawMessage(content)),
    rawUser,
    rawMember,
    withoutUser,
  };
}

export const permission = (name: keyof typeof PermissionsBitField.Flags) => String(PermissionsBitField.Flags[name]);

