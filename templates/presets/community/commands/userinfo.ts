import { EmbedBuilder, time } from 'discord.js';
import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('userinfo')
  .setDescription('Show information about a user')
  .addParam('user', 'user', { description: 'Who to look up' })
  .setExecute(async (interaction, args) => {
    const user = args.user ?? interaction.user;
    // They might not be in this server.
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setTitle(user.tag)
      .setThumbnail(user.displayAvatarURL())
      .setColor('Blurple')
      .addFields({ name: 'Account created', value: time(user.createdAt, 'D'), inline: true });
    if (member?.joinedAt) embed.addFields({ name: 'Joined server', value: time(member.joinedAt, 'D'), inline: true });

    await interaction.reply({ embeds: [embed] });
  });
