import { MessageFlags, PermissionsBitField } from 'discord.js';
import { createSelect, row, UserError } from '@ishaaq/scaffoldjs';

// Nobody should be able to give themselves any of these.
const STAFF_PERMISSIONS = new PermissionsBitField([
  'Administrator',
  'ManageGuild',
  'ManageRoles',
  'ManageChannels',
  'ManageMessages',
  'ManageThreads',
  'ManageWebhooks',
  'ManageNicknames',
  'ManageEvents',
  'ManageGuildExpressions',
  'KickMembers',
  'BanMembers',
  'ModerateMembers',
  'MuteMembers',
  'DeafenMembers',
  'MoveMembers',
  'MentionEveryone',
  'ViewAuditLog',
]);

// The menu members use.
const roleMenu = createSelect('role-menu')
  .setPlaceholder('Pick a role to add or remove')
  .setBotPermissions('ManageRoles')
  .setExecute(async (interaction, { values }) => {
    const role = interaction.guild.roles.cache.get(values[0] ?? '');
    // Check every time, because the role may have changed since the menu was posted.
    // editable means the role is below my highest role and not managed by an integration.
    if (!role || role.id === interaction.guild.id || !role.editable || role.permissions.any(STAFF_PERMISSIONS)) {
      throw new UserError("That role can't be picked any more.");
    }

    const had = interaction.member.roles.cache.has(role.id);
    if (had) await interaction.member.roles.remove(role);
    else await interaction.member.roles.add(role);

    await interaction.reply({
      content: had ? `Removed ${role}.` : `You now have ${role}.`,
      flags: MessageFlags.Ephemeral,
    });
    // Resets the menu so the same role can be picked again.
    await interaction.message.edit({ components: interaction.message.components });
  });

export default roleMenu;

// The menu an admin uses to choose which roles go in the menu above.
export const roleMenuSetup = createSelect('role-menu-setup', 'role')
  .setPlaceholder('Choose roles')
  .setAmount(1, 10)
  .setUserPermissions('ManageRoles')
  .setBotPermissions('ViewChannel', 'SendMessages', 'ManageRoles')
  .setExecute(async (interaction, { values }) => {
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    for (const role of values) {
      // The @everyone role has the same ID as the server.
      if (role.id === interaction.guild.id || !role.editable || role.permissions.any(STAFF_PERMISSIONS)) {
        throw new UserError(`${role} can't be used. It has staff permissions, is above my role, or is managed by Discord.`);
      }
      if (!isOwner && interaction.member.roles.highest.comparePositionTo(role) <= 0) {
        throw new UserError(`You can only add roles below your own, and ${role} is not.`);
      }
    }
    if (!interaction.channel) throw new UserError("I can't post here.");

    const options = values.map((role) => ({ label: role.name, value: role.id }));
    const menu = roleMenu.create({ options });
    await interaction.channel.send({ content: 'Choose your roles:', components: [row(menu)] });
    await interaction.update({ content: 'Role menu posted.', components: [] });
  });
