import { createCommand } from '@ishaaq/scaffoldjs';
import feedbackForm from '../components/feedbackForm.js';

export default createCommand('feedback')
  .setDescription('Tell us what you think')
  .setExecute(async (interaction) => {
    await interaction.showModal(feedbackForm.create());
  });
