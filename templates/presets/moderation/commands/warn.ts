import { DiscordAPIError, MessageFlags, RESTJSONErrorCodes } from 'discord.js';
import { createCommand, UserError } from '@ishaaq/scaffoldjs';

export default createCommand('warn')
  .setDescription('Send a member a warning')
  .addParam('member', 'member', { description: 'Who to warn', required: true })
  .addParam('reason', 'string', { description: 'Why', required: true, max: 1000 })
  .setUserPermissions('ModerateMembers')
  .setExecute(async (interaction, { member, reason }) => {
    if (member.id === interaction.user.id) throw new UserError("You can't warn yourself.");
    if (member.user.bot) throw new UserError("You can't warn a bot.");
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    if (!isOwner && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
      throw new UserError("You can't warn someone with a role equal to or above yours.");
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      await member.send(`You were warned in ${interaction.guild.name}: ${reason}`);
    } catch (error) {
      // Only handle closed DMs. Anything else is a real error.
      if (!(error instanceof DiscordAPIError) || error.code !== RESTJSONErrorCodes.CannotSendMessagesToThisUser) throw error;
      await interaction.editReply(`I couldn't warn ${member.user.tag} because their DMs are closed.`);
      return;
    }
    await interaction.editReply(`Warned ${member.user.tag}.`);
  });
