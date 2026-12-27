import { createErlcEvent, sendErlcLog } from 'scaffoldjs/erlc';

export default createErlcEvent('emergencyCallAdd')
  .setExecute(async (call) => {
    await sendErlcLog(`Emergency call: ${call.description} (${call.positionDescriptor})`);
  });
