import { EmbedBuilder, time } from 'discord.js';
import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('serverinfo')
  .setDescription('Show information about this server')
  .setExecute(async (interaction) => {
    const { guild } = interaction;
    const embed = new EmbedBuilder()
      .setTitle(guild.name)
      .setThumbnail(guild.iconURL())
      .setColor('Blurple')
      .addFields(
        { name: 'Owner', value: `<@${guild.ownerId}>`, inline: true },
        { name: 'Members', value: `${guild.memberCount}`, inline: true },
        { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true },
        { name: 'Created', value: time(guild.createdAt, 'D'), inline: true },
      );
    await interaction.reply({ embeds: [embed] });
  });
