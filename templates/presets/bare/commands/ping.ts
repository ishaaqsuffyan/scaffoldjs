import { createCommand } from 'scaffoldjs';

export default createCommand('ping')
  .setDescription('Checks if the bot is awake')
  .setExecute(async (interaction) => {
    await interaction.reply('Pong!');
  });
