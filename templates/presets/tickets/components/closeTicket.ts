import { setTimeout } from 'node:timers/promises';
import { ChannelType } from 'discord.js';
import { createButton, UserError } from '@ishaaq/scaffoldjs';

export default createButton('close-ticket')
  .setLabel('Close ticket')
  .setStyle('Danger')
  .setBotPermissions('ManageChannels')
  .setExecute(async (interaction) => {
    const channel = interaction.channel;
    if (channel?.type !== ChannelType.GuildText || !channel.topic?.startsWith('ticket:')) {
      throw new UserError('This is not a ticket channel.');
    }
    // Only the person who opened it and staff can see this channel, so everyone here may close it.

    // Remove the button so it can't be pressed twice.
    await interaction.update({ components: [] });
    await interaction.followUp('This ticket will close in 5 seconds.');
    await setTimeout(5000);
    await channel.delete();
  });
