import { createPrefixCommand } from '@ishaaq/scaffoldjs';

// Typed as a normal message, like !ping. Turn it on with createBot({ prefix: '!' }).
export default createPrefixCommand('ping')
  .setDescription('Check that the bot is awake')
  .setExecute(async (message) => {
    const sent = await message.reply('Pinging...');
    await sent.edit(`Pong! That took ${sent.createdTimestamp - message.createdTimestamp}ms.`);
  });
