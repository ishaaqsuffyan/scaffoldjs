import { createCommand } from 'scaffoldjs';
import { getErlcServer } from 'scaffoldjs/erlc';

export default createCommand('erlc-message')
  .setDescription('Shows a message to everyone in the ER:LC server')
  .setUserPermissions('ManageMessages')
  .setCooldown('10s')
  .addParam('text', 'string', { description: 'What to say', required: true, max: 200 })
  .addParam('style', 'string', { description: 'How it looks', choices: ['hint', 'announcement'] })
  .setExecute(async (interaction, { text, style = 'hint' }) => {
    const server = getErlcServer();

    await interaction.deferReply();
    // :h shows a hint at the top, :m shows a message in the middle of the screen.
    await server.commands.execute(`${style === 'hint' ? ':h' : ':m'} ${text}`);
    await interaction.editReply(`Sent: ${text}`);
  });
