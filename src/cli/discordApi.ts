/** The few Discord requests the CLI needs. */
const API = 'https://discord.com/api/v10';

export interface BotInfo {
  id: string;
  name: string;
  servers: { id: string; name: string }[];
  /** Privileged intents that are switched on in the developer portal. */
  intents: { GuildMembers: boolean; MessageContent: boolean };
}
export type TokenCheck = { ok: true; bot: BotInfo } | { ok: false; reason: 'wrong token' | 'no connection' };

export async function checkToken(token: string): Promise<TokenCheck> {
  const get = (path: string) => fetch(API + path, { headers: { Authorization: `Bot ${token}` }, signal: AbortSignal.timeout(10_000) });
  try {
    const [app, servers] = await Promise.all([get('/applications/@me'), get('/users/@me/guilds')]);
    if (app.status === 401) return { ok: false, reason: 'wrong token' };
    if (!app.ok || !servers.ok) return { ok: false, reason: 'no connection' };
    const { id, name, flags = 0 } = (await app.json()) as { id: string; name: string; flags?: number };
    return {
      ok: true,
      bot: {
        id,
        name,
        servers: ((await servers.json()) as { id: string; name: string }[]).map((s) => ({ id: s.id, name: s.name })),
        // Each intent has two flags: one for big verified bots, one for small bots.
        intents: { GuildMembers: (flags & (3 << 14)) !== 0, MessageContent: (flags & (3 << 18)) !== 0 },
      },
    };
  } catch {
    return { ok: false, reason: 'no connection' };
  }
}

export const inviteUrl = (botId: string) => `https://discord.com/oauth2/authorize?client_id=${botId}&scope=bot+applications.commands&permissions=8`;
export const portalUrl = (botId: string) => `https://discord.com/developers/applications/${botId}/bot`;
export const isDiscordId = (text: string) => /^\d{17,20}$/.test(text.trim());
