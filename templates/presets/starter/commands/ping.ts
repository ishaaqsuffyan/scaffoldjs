import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('ping')
  .setDescription('Check that the bot is awake')
  .setExecute(async (interaction) => {
    const response = await interaction.reply({ content: 'Pinging...', withResponse: true });
    const sent = response.resource?.message;
    const latency = sent ? sent.createdTimestamp - interaction.createdTimestamp : interaction.client.ws.ping;
    await interaction.editReply(`Pong! That took ${latency}ms.`);
  });
