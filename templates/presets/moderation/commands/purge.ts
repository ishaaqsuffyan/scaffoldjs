import { MessageFlags } from 'discord.js';
import { createCommand, UserError } from '@ishaaq/scaffoldjs';

export default createCommand('purge')
  .setDescription('Delete recent messages in this channel')
  .addParam('amount', 'integer', { description: 'How many messages', required: true, min: 1, max: 100 })
  .setUserPermissions('ManageMessages')
  .setBotPermissions('ViewChannel', 'ReadMessageHistory', 'ManageMessages')
  .setExecute(async (interaction, { amount }) => {
    if (!interaction.channel) throw new UserError("I can't delete messages here.");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // true skips messages older than 14 days, which Discord can't delete in bulk.
    const deleted = await interaction.channel.bulkDelete(amount, true);
    await interaction.editReply(`Deleted messages: ${deleted.size}`);
  });
