import { MessageFlags } from 'discord.js';
import { createCommand, row } from '@ishaaq/scaffoldjs';
import { roleMenuSetup } from '../components/roleMenu.js';

export default createCommand('role-menu')
  .setDescription('Post a menu where members can pick roles')
  .setUserPermissions('ManageRoles')
  .setBotPermissions('ManageRoles')
  .setExecute(async (interaction) => {
    const menu = roleMenuSetup.create({ expiresIn: '5m', onlyFor: interaction.user.id });
    await interaction.reply({
      content: 'Which roles should members be able to pick?',
      components: [row(menu)],
      flags: MessageFlags.Ephemeral,
    });
  });
