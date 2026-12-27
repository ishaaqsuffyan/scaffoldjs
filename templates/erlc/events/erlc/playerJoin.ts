import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('playerJoin')
  .setExecute(async (player) => {
    await sendErlcLog(`**${player.username}** joined the server.`);
  });
