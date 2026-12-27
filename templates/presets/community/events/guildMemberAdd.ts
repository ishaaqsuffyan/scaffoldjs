import { createEvent } from '@ishaaq/scaffoldjs';

// Needs createBot({ intents: ['GuildMembers'] }), also switched on in the Developer Portal.
export default createEvent('guildMemberAdd').setExecute(async (member) => {
  await member.guild.systemChannel?.send(`Welcome to the server, ${member}!`);
});
