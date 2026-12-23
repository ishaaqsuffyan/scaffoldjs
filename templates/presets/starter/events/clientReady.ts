import { createEvent, log } from 'scaffoldjs';

export default createEvent('clientReady')
  .setOnce()
  .setExecute((client) => {
    log.info(`Ready! Logged in as ${client.user.tag}.`);
  });
