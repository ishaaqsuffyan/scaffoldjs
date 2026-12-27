import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('kill')
  .setExecute(async (kill) => {
    await sendErlcLog(`**${kill.killerUsername}** killed **${kill.killedUsername}**.`);
  });
