import { MessageFlags } from 'discord.js';
import { createCommand, row, UserError } from '@ishaaq/scaffoldjs';
import confirmBan from '../components/confirmBan.js';

export default createCommand('ban')
  .setDescription('Ban a member from the server')
  .addParam('member', 'member', { description: 'Who to ban', required: true })
  .setUserPermissions('BanMembers')
  .setBotPermissions('BanMembers')
  .setExecute(async (interaction, { member }) => {
    if (member.id === interaction.user.id) throw new UserError("You can't ban yourself.");
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    if (!isOwner && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
      throw new UserError("You can't ban someone with a role equal to or above yours.");
    }
    if (!member.bannable) throw new UserError("I can't ban that member. My role needs to be above theirs.");

    const button = confirmBan.create({ userId: member.id }, { expiresIn: '1m', onlyFor: interaction.user.id });
    await interaction.reply({
      content: `Are you sure you want to ban ${member}?`,
      components: [row(button)],
      flags: MessageFlags.Ephemeral,
    });
  });
