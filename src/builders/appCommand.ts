import { PermissionsBitField, type LocaleString, type RESTPostAPIApplicationCommandsJSONBody } from 'discord.js';
import { SetupError } from '../errors.js';
import { UsableDefinition } from './definition.js';

export type CommandTranslations = Partial<Record<LocaleString, { name?: string; description?: string }>>;

/** What slash commands and right-click menus have in common: Discord keeps a list of them. */
export abstract class AppCommand extends UsableDefinition {
  userInstall = false;
  nsfw = false;
  readonly servers: string[] = [];
  protected translations: CommandTranslations = {};

  /** The command in the shape Discord's API wants. */
  abstract toJSON(): RESTPostAPIApplicationCommandsJSONBody;

  /** Only works in channels marked as age-restricted. */
  setNSFW(): this {
    this.nsfw = true;
    return this;
  }

  /** Only adds the command to these server IDs. */
  setServers(...serverIds: string[]): this {
    this.servers.push(...serverIds);
    return this;
  }

  /** The name and description in other languages: `{ nl: { name: 'hallo', description: 'Zegt hallo' } }`. */
  setTranslations(translations: CommandTranslations): this {
    this.translations = translations;
    return this;
  }

  override validate(): void {
    super.validate();
    this.checkServers();
  }

  protected checkServers(): void {
    if (this.servers.length && this.allowDMs) throw new SetupError(`${this.kind} "${this.name}" can't use setServers and work in DMs.`);
  }

  protected translationsJSON() {
    const pick = (key: 'name' | 'description') =>
      Object.fromEntries(Object.entries(this.translations).flatMap(([locale, texts]) => (texts?.[key] ? [[locale, texts[key]]] : [])));
    return { name_localizations: pick('name'), description_localizations: pick('description') };
  }

  protected sharedJSON() {
    return {
      name_localizations: this.translationsJSON().name_localizations,
      nsfw: this.nsfw,
      // Hides the command from people who can't use it.
      default_member_permissions: this.userPermissions.length ? PermissionsBitField.resolve(this.userPermissions).toString() : null,
      // 0: servers, 1: DMs with the bot, 2: other DMs
      contexts: this.userInstall ? [0, 1, 2] : this.allowDMs ? [0, 1] : [0],
      // 0: added to a server, 1: added to someone's account
      integration_types: this.userInstall ? [0, 1] : [0],
    };
  }
}
