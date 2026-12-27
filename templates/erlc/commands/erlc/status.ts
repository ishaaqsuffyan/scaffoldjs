import { EmbedBuilder } from 'discord.js';
import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcServer } from '@ishaaq/scaffoldjs/erlc';

export default createCommand('erlc-status')
  .setDescription('Shows how busy the ER:LC server is')
  .setExecute(async (interaction) => {
    const { info } = getErlcServer();
    if (!info) {
      await interaction.reply('Still connecting to the server. Try again in a few seconds.');
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(info.name)
      .setColor('Blurple')
      .addFields(
        { name: 'Players', value: `${info.currentPlayers}/${info.maxPlayers}`, inline: true },
        { name: 'Queue', value: `${info.queue.length}`, inline: true },
        { name: 'Join code', value: info.joinKey, inline: true },
      );
    await interaction.reply({ embeds: [embed] });
  });
