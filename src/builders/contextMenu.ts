import {
  ApplicationCommandType,
  PermissionsBitField,
  type Message,
  type MessageContextMenuCommandInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
  type User,
  type UserContextMenuCommandInteraction,
} from 'discord.js';
import { SetupError } from '../errors.js';
import { UsableDefinition } from './definition.js';

export interface Targets {
  user: { interaction: UserContextMenuCommandInteraction<'cached'>; target: User };
  message: { interaction: MessageContextMenuCommandInteraction<'cached'>; target: Message<true> };
}

export class ContextMenu<Type extends keyof Targets = keyof Targets> extends UsableDefinition {
  readonly kind = 'context menu';

  constructor(readonly name: string, readonly type: Type) {
    super();
    if (name.length < 1 || name.length > 32) throw new SetupError(`Context menu "${name}" needs a name of 1 to 32 characters.`);
  }

  /** What to do when someone picks it. `target` is the user or message they right-clicked. */
  setExecute(run: (interaction: Targets[Type]['interaction'], target: Targets[Type]['target']) => unknown): this {
    this.execute = run;
    return this;
  }

  toJSON(): RESTPostAPIApplicationCommandsJSONBody {
    return {
      type: this.type === 'user' ? ApplicationCommandType.User : ApplicationCommandType.Message,
      name: this.name,
      default_member_permissions: this.userPermissions.length ? PermissionsBitField.resolve(this.userPermissions).toString() : null,
      contexts: [0],
    };
  }
}

/** Adds an item under Apps when you right-click a user. */
export const createUserContextMenu = (name: string) => new ContextMenu(name, 'user');
/** Adds an item under Apps when you right-click a message. */
export const createMessageContextMenu = (name: string) => new ContextMenu(name, 'message');
