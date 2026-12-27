import { createErlcEvent, sendErlcLog } from 'scaffoldjs/erlc';

export default createErlcEvent('playerJoin')
  .setExecute(async (player) => {
    await sendErlcLog(`**${player.username}** joined the server.`);
  });
