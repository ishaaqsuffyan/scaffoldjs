import { ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { createModal, row, UserError } from '@ishaaq/scaffoldjs';
import closeTicket from './closeTicket.js';

// People whose ticket is being made right now, so a double submit can't make two.
const opening = new Set();

export default createModal('ticket-form')
  .setTitle('Open a ticket')
  .addParam('staffId')
  .addField('subject', 'text', { label: 'Subject', max: 100 })
  .addField('details', 'paragraph', { label: 'How can we help?', max: 1000 })
  .setBotPermissions('ViewChannel', 'SendMessages', 'ReadMessageHistory', 'EmbedLinks', 'ManageChannels')
  .setExecute(async (interaction, { staffId, subject, details }) => {
    const { guild, user, client } = interaction;
    const topic = `ticket:${user.id}`;
    const existing = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildText && channel.topic === topic);
    if (existing) throw new UserError(`You already have a ticket: ${existing}`);
    if (opening.has(user.id)) throw new UserError('Your ticket is already being made.');

    if (!guild.roles.cache.has(staffId)) throw new UserError('The staff role was deleted. Ask an admin for a new ticket panel.');

    opening.add(user.id);
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const allow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory];
      const channel = await guild.channels.create({
        name: `ticket-${user.username}`,
        type: ChannelType.GuildText,
        topic,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: user.id, allow },
          { id: staffId, allow },
          { id: client.user.id, allow: [...allow, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ManageChannels] },
        ],
      });

      // Text inside an embed never pings anyone.
      const embed = new EmbedBuilder().setTitle(subject).setDescription(details).setColor('Blurple');
      await channel.send({ content: `${user}, this is your ticket. <@&${staffId}> will help you soon.`, embeds: [embed], components: [row(closeTicket.create())] });
      await interaction.editReply(`Your ticket is ready: ${channel}`);
    } finally {
      opening.delete(user.id);
    }
  });
