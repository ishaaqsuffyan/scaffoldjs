import { intro, log, outro } from '@clack/prompts';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { checkToken, inviteUrl, isDiscordId, portalUrl } from './discordApi.js';
import { findProject, packageManager } from './project.js';

/** Looks for the usual reasons a bot doesn't work. */
export async function doctor(): Promise<void> {
  const { root, lang } = findProject();
  let problems = 0;
  const bad = (message: string) => {
    problems++;
    log.error(message);
  };
  intro('Checking your bot');

  const [major, minor] = process.versions.node.split('.').map(Number) as [number, number];
  if (major < 22 || (major === 22 && minor < 13)) bad(`Node ${process.versions.node} is too old. Install version 22.13 or newer from https://nodejs.org`);
  else log.success(`Node ${process.versions.node}`);

  const envPath = join(root, '.env');
  const env = { ...(existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {}), ...process.env };
  const index = join(root, 'src', `index.${lang}`);
  const code = existsSync(index) ? readFileSync(index, 'utf8') : '';

  const installed = join(root, 'node_modules', '@ishaaq', 'scaffoldjs', 'dist', 'cli', 'checkFiles.js');
  if (!existsSync(installed) || !existsSync(join(root, 'node_modules', 'discord.js'))) {
    bad(`Packages are missing. Run: ${packageManager()} install`);
  } else {
    // Uses the bot's own copy of scaffoldjs, and tsx so it can read TypeScript.
    const args = [...(lang === 'ts' ? ['--import', 'tsx'] : []), installed, join(root, 'src')];
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 30_000 });
    if (result.status === 0) log.success(`Your files are fine: ${result.stdout.trim().split('\n').at(-1)}`);
    else bad(result.stderr.trim() || 'Your files took too long to load. Is something running outside of setExecute?');
  }

  if (!env.DISCORD_TOKEN) bad('DISCORD_TOKEN is empty in .env. Get it at https://discord.com/developers/applications > your app > Bot');
  else {
    const check = await checkToken(env.DISCORD_TOKEN);
    if (!check.ok) bad(check.reason === 'wrong token' ? "Discord doesn't accept your DISCORD_TOKEN. Reset it and copy the new one." : "Couldn't reach Discord to check your token.");
    else {
      const { bot } = check;
      log.success(`The token works: ${bot.name}`);
      const guildId = env.DISCORD_GUILD_ID;
      if (guildId && !isDiscordId(guildId)) bad('DISCORD_GUILD_ID in .env is not a server ID.');
      // Discord sends at most 200 servers at a time.
      else if (guildId && bot.servers.length < 200 && !bot.servers.some((server) => server.id === guildId)) bad(`The bot isn't in server ${guildId}. Invite it: ${inviteUrl(bot.id)}`);
      else if (!bot.servers.length) bad(`The bot isn't in any server. Invite it: ${inviteUrl(bot.id)}`);
      if (/['"]GuildMembers['"]/.test(code) && !bot.intents.GuildMembers) bad(`Turn on "Server Members Intent": ${portalUrl(bot.id)}`);
      if (/^\s*prefix:|['"]MessageContent['"]/m.test(code) && !bot.intents.MessageContent) bad(`Turn on "Message Content Intent": ${portalUrl(bot.id)}`);
    }
  }
  const packages = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies ?? {};
  if (packages['ffmpeg-static']) {
    // The package is only a downloader, so check that the real program is there.
    const folder = join(root, 'node_modules', 'ffmpeg-static');
    if (!existsSync(folder) || !readdirSync(folder).some((file) => /^ffmpeg(\.exe)?$/.test(file))) bad('ffmpeg was not downloaded, so voice stays silent. Run: npm rebuild ffmpeg-static');
    if (code && !code.includes('GuildVoiceStates')) bad(`Voice needs 'GuildVoiceStates' in the intents in src/index.${lang}.`);
  }
  if (existsSync(join(root, 'src', `erlc.${lang}`)) && !env.ERLC_SERVER_KEY) bad('ERLC_SERVER_KEY is empty in .env, so ER:LC is off.');

  outro(problems ? `Found ${problems} problem(s)` : 'Everything looks good!');
  process.exitCode = problems ? 1 : 0;
}
