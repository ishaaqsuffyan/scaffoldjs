import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcPlayer, suggestErlcPlayers } from '@ishaaq/scaffoldjs/erlc';

export default createCommand('erlc-kick')
  .setDescription('Kicks a player from the ER:LC server')
  .setUserPermissions('KickMembers')
  .addParam('name', 'string', { description: 'Roblox username', required: true })
  .addParam('reason', 'string', { description: 'Shown to the player', max: 150 })
  .setAutocomplete('name', suggestErlcPlayers)
  .setExecute(async (interaction, { name, reason = 'No reason given' }) => {
    const player = getErlcPlayer(name);

    // Talking to ER:LC can take longer than the 3 seconds Discord gives us.
    await interaction.deferReply();
    await player.kick(reason);
    await interaction.editReply(`Kicked **${player.username}**: ${reason}`);
  });
