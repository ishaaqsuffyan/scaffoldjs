import { createCommand } from '@ishaaq/scaffoldjs';
import { getErlcPlayer, suggestErlcPlayers } from '@ishaaq/scaffoldjs/erlc';
import erlcBanForm from '../../components/erlcBanForm.js';

export default createCommand('erlc-ban')
  .setDescription('Bans a player from the ER:LC server')
  .setUserPermissions('BanMembers')
  .addParam('name', 'string', { description: 'Roblox username', required: true })
  .setAutocomplete('name', suggestErlcPlayers)
  .setExecute(async (interaction, { name }) => {
    const { username } = getErlcPlayer(name);

    // The form asks for a reason, and is a good moment to change your mind.
    await interaction.showModal(erlcBanForm.create({ username }, { title: `Ban ${username}?` }));
  });
