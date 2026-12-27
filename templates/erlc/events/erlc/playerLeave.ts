import { createErlcEvent, sendErlcLog } from 'scaffoldjs/erlc';

export default createErlcEvent('playerLeave')
  .setExecute(async (player) => {
    await sendErlcLog(`**${player.username}** left the server.`);
  });
