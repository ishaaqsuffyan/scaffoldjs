import './env.js'; // reads .env first

export { createBot, Bot, type BotOptions } from './bot.js';
export { createCommand, createSubcommand, type Suggestion } from './builders/command.js';
export { createPrefixCommand } from './builders/prefixCommand.js';
export { createButton, row, type ButtonOptions } from './builders/button.js';
export { createSelect, type SelectOptions } from './builders/select.js';
export { createModal, type ModalOptions } from './builders/modal.js';
export { createUserContextMenu, createMessageContextMenu } from './builders/contextMenu.js';
export { createEvent } from './builders/event.js';
export { Definition } from './builders/definition.js';
export { UserError, SetupError } from './errors.js';
export { parseDuration } from './duration.js';
export { log } from './log.js';
export type { BotModule } from './module.js';
