import { EmbedBuilder, MessageFlags } from 'discord.js';
import { createUserContextMenu } from '@ishaaq/scaffoldjs';

// Right click a user, then pick Apps > Avatar.
export default createUserContextMenu('Avatar').setExecute(async (interaction, user) => {
  const embed = new EmbedBuilder()
    .setTitle(`Avatar of ${user.username}`)
    .setImage(user.displayAvatarURL({ size: 1024 }))
    .setColor('Blurple');
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
});
