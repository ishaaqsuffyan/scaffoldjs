import { createModal } from '@ishaaq/scaffoldjs';
import { getErlcPlayer } from '@ishaaq/scaffoldjs/erlc';

export default createModal('erlc_ban')
  .setTitle('Ban a player')
  .setUserPermissions('BanMembers')
  .addParam('username')
  .addField('reason', 'text', { label: 'Reason', max: 150 })
  .setExecute(async (interaction, { username, reason }) => {
    const player = getErlcPlayer(username);

    await interaction.deferReply();
    await player.ban(reason);
    await interaction.editReply(`Banned **${username}**: ${reason}`);
  });
