import { EmbedBuilder, MessageFlags } from 'discord.js';
import { createCommand, row, UserError } from '@ishaaq/scaffoldjs';
import openTicket from '../components/openTicket.js';

export default createCommand('ticket-panel')
  .setDescription('Post the button people use to open a ticket')
  .setUserPermissions('ManageChannels')
  .setBotPermissions('ViewChannel', 'SendMessages', 'EmbedLinks')
  .addParam('staff', 'role', { description: 'Who answers the tickets', required: true })
  .setExecute(async (interaction, { staff }) => {
    if (!interaction.channel) throw new UserError("I can't post here.");
    const embed = new EmbedBuilder()
      .setTitle('Need help?')
      .setDescription('Press the button to open a private ticket.')
      .setColor('Blurple');

    await interaction.channel.send({ embeds: [embed], components: [row(openTicket.create({ staffId: staff.id }))] });
    await interaction.reply({ content: 'Panel posted.', flags: MessageFlags.Ephemeral });
  });
