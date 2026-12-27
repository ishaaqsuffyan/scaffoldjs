import { MessageFlags } from 'discord.js';
import { createModal, log } from '@ishaaq/scaffoldjs';

export default createModal('feedback')
  .setTitle('Feedback')
  .addField('topic', 'select', { label: 'What is it about?', options: ['Bug', 'Idea', 'Other'] })
  .addField('summary', 'text', { label: 'Summary', max: 100 })
  .addField('details', 'paragraph', { label: 'Details', required: false, max: 1000 })
  .setExecute(async (interaction, { topic, summary, details }) => {
    // This only prints to your console. Save it or send it to a channel if you want to keep it.
    log.info(`Feedback from ${interaction.user.tag} (${topic[0]}): ${summary} ${details}`);
    await interaction.reply({ content: 'Thanks for your feedback!', flags: MessageFlags.Ephemeral });
  });
