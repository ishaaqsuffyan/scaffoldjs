import { MessageFlags } from 'discord.js';
import { createCommand, parseDuration, UserError } from '@ishaaq/scaffoldjs';

const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000; // Discord allows 28 days

export default createCommand('timeout')
  .setDescription('Stop a member from talking for a while')
  .addParam('member', 'member', { description: 'Who to time out', required: true })
  .addParam('duration', 'string', { description: 'How long, like 10m, 2h or 7d', required: true })
  .addParam('reason', 'string', { description: 'Why', max: 400 })
  .setUserPermissions('ModerateMembers')
  .setBotPermissions('ModerateMembers')
  .setExecute(async (interaction, { member, duration, reason }) => {
    const time = parseDuration(duration);
    if (!time) throw new UserError('Write the duration like 10m, 2h or 7d.');
    if (time > MAX_TIMEOUT) throw new UserError('A timeout can be 28 days at most.');

    if (member.id === interaction.user.id) throw new UserError("You can't time out yourself.");
    const isOwner = interaction.guild.ownerId === interaction.user.id;
    if (!isOwner && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
      throw new UserError("You can't time out someone with a role equal to or above yours.");
    }
    if (!member.moderatable) throw new UserError("I can't time out that member. They may be an admin or have a role above mine.");

    await member.timeout(time, reason);
    await interaction.reply({ content: `Timed out ${member.user.tag} for ${duration}.`, flags: MessageFlags.Ephemeral });
  });
