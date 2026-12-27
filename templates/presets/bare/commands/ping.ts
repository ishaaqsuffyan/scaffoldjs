import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('ping')
  .setDescription('Checks if the bot is awake')
  .setExecute(async (interaction) => {
    await interaction.reply('Pong!');
  });
