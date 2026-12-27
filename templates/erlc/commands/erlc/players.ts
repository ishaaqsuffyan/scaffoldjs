import { EmbedBuilder } from 'discord.js';
import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcServer } from '@ishaaq/scaffoldjs/erlc';

export default createCommand('erlc-players')
  .setDescription('Lists who is in the ER:LC server')
  .setExecute(async (interaction) => {
    const players = [...getErlcServer().players.cache.values()];
    const lines = players.map((player) => `**${player.username}** (${player.team})`);

    const embed = new EmbedBuilder()
      .setTitle(`${players.length} players online`)
      .setColor('Blurple')
      // 40 players fit easily in one embed.
      .setDescription(lines.slice(0, 40).join('\n') || 'Nobody is online.');
    await interaction.reply({ embeds: [embed] });
  });
