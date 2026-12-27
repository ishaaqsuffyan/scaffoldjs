import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('modCall')
  .setExecute(async (call) => {
    await sendErlcLog(`**${call.callerUsername}** called a moderator.`);
  });
