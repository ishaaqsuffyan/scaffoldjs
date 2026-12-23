import { createCommand } from '../../../../src/index.js'; import close from './ticket/close.js'; export default createCommand('ticket').setDescription('x').addSubcommand(close);
