import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('playerLeave')
  .setExecute(async (player) => {
    await sendErlcLog(`**${player.username}** left the server.`);
  });
