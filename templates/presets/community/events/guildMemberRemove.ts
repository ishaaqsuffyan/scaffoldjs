import { createEvent } from '@ishaaq/scaffoldjs';

// Needs createBot({ intents: ['GuildMembers'] }), also switched on in the Developer Portal.
export default createEvent('guildMemberRemove').setExecute(async (member) => {
  await member.guild.systemChannel?.send(`${member.user.username} left the server.`);
});
