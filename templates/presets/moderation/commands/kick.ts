import { MessageFlags } from 'discord.js';
import { createCommand, UserError } from '@ishaaq/scaffoldjs';

export default createCommand('kick')
  .setDescription('Kick a member from the server')
  .addParam('member', 'member', { description: 'Who to kick', required: true })
  .addParam('reason', 'string', { description: 'Why', max: 400 })
  .setUserPermissions('KickMembers')
  .setBotPermissions('KickMembers')
  .setExecute(async (interaction, { member, reason }) => {
    if (member.id === interaction.user.id) throw new UserError("You can't kick yourself.");
    // The bot may outrank someone you don't, so check your own roles too.
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    if (!isOwner && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
      throw new UserError("You can't kick someone with a role equal to or above yours.");
    }
    if (!member.kickable) throw new UserError("I can't kick that member. My role needs to be above theirs.");

    await member.kick(reason);
    await interaction.reply({ content: `Kicked ${member.user.tag}.`, flags: MessageFlags.Ephemeral });
  });
