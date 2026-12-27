import { createButton, UserError } from '@ishaaq/scaffoldjs';

export default createButton('confirm-ban')
  .setLabel('Ban')
  .setStyle('Danger')
  .addParam('userId')
  .setUserPermissions('BanMembers')
  .setBotPermissions('BanMembers')
  .setExecute(async (interaction, { userId }) => {
    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    if (!member) throw new UserError('That member is no longer in the server.');

    // Roles may have changed since the button was sent, so check again.
    if (member.id === interaction.user.id) throw new UserError("You can't ban yourself.");
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    if (!isOwner && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
      throw new UserError("You can't ban someone with a role equal to or above yours.");
    }
    if (!member.bannable) throw new UserError("I can't ban that member. My role needs to be above theirs.");

    await member.ban({ reason: `Banned by ${interaction.user.tag}` });
    await interaction.update({ content: `Banned ${member.user.tag}.`, components: [] });
  });
