import { EmbedBuilder } from 'discord.js';
import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcPlayer, suggestErlcPlayers } from '@ishaaq/scaffoldjs/erlc';

export default createCommand('erlc-player')
  .setDescription('Shows details about a player in the ER:LC server')
  .setUserPermissions('ModerateMembers')
  .addParam('name', 'string', { description: 'Roblox username', required: true })
  .setAutocomplete('name', suggestErlcPlayers)
  .setExecute(async (interaction, { name }) => {
    const player = getErlcPlayer(name);

    const embed = new EmbedBuilder()
      .setTitle(player.username)
      .setURL(`https://www.roblox.com/users/${player.id}/profile`)
      .setColor('Blurple')
      .addFields(
        { name: 'Team', value: player.team, inline: true },
        { name: 'Callsign', value: player.callsign || 'None', inline: true },
        { name: 'Wanted', value: `${player.wantedLevel} stars`, inline: true },
        { name: 'Rank', value: player.permission, inline: true },
        { name: 'Vehicle', value: player.vehicles.map((vehicle) => vehicle.name).join(', ') || 'None', inline: true },
      );
    await interaction.reply({ embeds: [embed] });
  });
