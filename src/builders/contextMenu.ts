import {
  ApplicationCommandType,
  type CacheType,
  type Message,
  type MessageContextMenuCommandInteraction,
  type RESTPostAPIApplicationCommandsJSONBody,
  type User,
  type UserContextMenuCommandInteraction,
} from 'discord.js';
import { SetupError } from '../errors.js';
import { AppCommand } from './appCommand.js';

export interface Targets<Where extends CacheType = 'cached'> {
  user: { interaction: UserContextMenuCommandInteraction<Where>; target: User };
  message: { interaction: MessageContextMenuCommandInteraction<Where>; target: Message<Where extends 'cached' ? true : boolean> };
}

export class ContextMenu<Type extends keyof Targets = keyof Targets, Where extends CacheType = 'cached'> extends AppCommand {
  readonly kind = 'context menu';

  constructor(readonly name: string, readonly type: Type) {
    super();
    if (name.length < 1 || name.length > 32) throw new SetupError(`Context menu "${name}" needs a name of 1 to 32 characters.`);
  }

  /** Also works in DMs. `interaction.guild` and `interaction.member` can be missing there. */
  setAllowDMs(): ContextMenu<Type, CacheType> {
    this.allowDMs = true;
    return this as any;
  }

  /** Lets people add the bot to their own account and use this anywhere. Turn on "User Install" in the developer portal. */
  setUserInstall(): ContextMenu<Type, CacheType> {
    this.userInstall = true;
    return this.setAllowDMs();
  }

  /** What to do when someone picks it. `target` is the user or message they right-clicked. */
  setExecute(run: (interaction: Targets<Where>[Type]['interaction'], target: Targets<Where>[Type]['target']) => unknown): this {
    this.execute = run;
    return this;
  }

  toJSON(): RESTPostAPIApplicationCommandsJSONBody {
    return {
      type: this.type === 'user' ? ApplicationCommandType.User : ApplicationCommandType.Message,
      name: this.name,
      ...this.sharedJSON(),
    };
  }
}

/** Adds an item under Apps when you right-click a user. */
export const createUserContextMenu = (name: string) => new ContextMenu(name, 'user');
/** Adds an item under Apps when you right-click a message. */
export const createMessageContextMenu = (name: string) => new ContextMenu(name, 'message');
