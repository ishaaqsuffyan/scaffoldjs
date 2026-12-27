import { ChannelType } from 'discord.js';
import { createButton, UserError } from '@ishaaq/scaffoldjs';
import ticketForm from './ticketForm.js';

export default createButton('open-ticket')
  .setLabel('Open ticket')
  .addParam('staffId')
  .setExecute(async (interaction, { staffId }) => {
    // Each ticket channel has its owner's ID in the topic.
    const existing = interaction.guild.channels.cache.find(
      (channel) => channel.type === ChannelType.GuildText && channel.topic === `ticket:${interaction.user.id}`,
    );
    if (existing) throw new UserError(`You already have a ticket: ${existing}`);

    await interaction.showModal(ticketForm.create({ staffId }));
  });
