import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('emergencyCallAdd')
  .setExecute(async (call) => {
    await sendErlcLog(`Emergency call: ${call.description} (${call.positionDescriptor})`);
  });
