import { createErlcEvent, sendErlcLog } from 'scaffoldjs/erlc';

export default createErlcEvent('kill')
  .setExecute(async (kill) => {
    await sendErlcLog(`**${kill.killerUsername}** killed **${kill.killedUsername}**.`);
  });
