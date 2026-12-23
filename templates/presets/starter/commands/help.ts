import { EmbedBuilder, MessageFlags } from 'discord.js';
import { createCommand } from 'scaffoldjs';

export default createCommand('help')
  .setDescription('See what the bot can do')
  .setExecute(async (interaction) => {
    // Add your own commands to this list as you make them.
    const embed = new EmbedBuilder()
      .setTitle('Commands')
      .setColor('Blurple')
      .addFields(
        { name: '/ping', value: 'Check that the bot is awake' },
        { name: '/feedback', value: 'Tell us what you think' },
        { name: '/help', value: 'Show this list' },
      );
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  });
