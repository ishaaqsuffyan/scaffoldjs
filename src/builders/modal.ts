import {
  ChannelSelectMenuBuilder,
  CheckboxBuilder,
  CheckboxGroupBuilder,
  FileUploadBuilder,
  LabelBuilder,
  ModalBuilder,
  RadioGroupBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  type Attachment,
  type CacheType,
  type GuildBasedChannel,
  type ModalSubmitInteraction,
  type Role,
  type User,
} from 'discord.js';
import type { ComponentLimits, ComponentParamType } from '../customId.js';
import { SetupError } from '../errors.js';
import { ComponentDefinition, type ComponentParamValues, type CreateArgs } from './component.js';
import type { Tidy } from './definition.js';
import { toChoice, type Choice } from './select.js';

/** What you get in your handler for each type of field. */
export interface FieldValues {
  /** One line of text. Empty text if they left it blank. */
  text: string;
  /** Several lines of text. */
  paragraph: string;
  /** A dropdown with your own options. */
  select: string[];
  /** Pick exactly one. */
  radio: string;
  /** A single box to tick. */
  checkbox: boolean;
  /** Pick any number of boxes. */
  checkboxes: string[];
  file: Attachment[];
  user: User[];
  role: Role[];
  channel: GuildBasedChannel[];
}
export type FieldType = keyof FieldValues;

export interface FieldOptions {
  label: string;
  /** Small text under the label. */
  description?: string;
  /** Fields are required unless you set this to false. */
  required?: boolean;
  placeholder?: string;
  /** Text already filled in. */
  value?: string;
  /** For 'select', 'radio' and 'checkboxes'. */
  options?: readonly (string | Choice)[];
  /** Shortest text, or fewest things picked. */
  min?: number;
  /** Longest text, or most things picked. */
  max?: number;
}
export interface Field extends FieldOptions {
  name: string;
  type: FieldType;
}
type FieldArg<T extends FieldType, O> = T extends 'radio' ? (O extends { required: false } ? string | undefined : string) : FieldValues[T];

export interface ModalOptions extends ComponentLimits {
  title?: string;
  /** Text to fill in beforehand, by field name. */
  values?: Record<string, string>;
}

export class Modal<Params = {}, Fields = {}, Where extends CacheType = 'cached'> extends ComponentDefinition {
  readonly kind = 'modal';
  title = '';
  /** Fields and plain text (a string), in the order they are shown. */
  readonly parts: (Field | string)[] = [];

  setTitle(title: string): this {
    this.title = title;
    return this;
  }

  /** Adds something to fill in. It arrives in the second argument of `setExecute`. */
  addField<const K extends string, T extends FieldType, const O extends FieldOptions>(
    name: K,
    type: T,
    options: O,
  ): Modal<Params, Tidy<Fields & { [P in K]: FieldArg<T, O> }>, Where> {
    this.checkUnique(name);
    if ((type === 'select' || type === 'radio' || type === 'checkboxes') && !options.options?.length) {
      throw new SetupError(`Modal "${this.name}": the ${type} field "${name}" needs options: ['One', 'Two'].`);
    }
    this.parts.push({ ...options, name, type });
    return this as any;
  }

  /** Adds text to read between the fields. */
  addText(text: string): this {
    this.parts.push(text);
    return this;
  }

  /** Something the form remembers, like a user ID. Give its value in `create`. */
  addParam<const K extends string, T extends ComponentParamType = 'string'>(
    name: K,
    type?: T,
  ): Modal<Tidy<Params & { [P in K]: ComponentParamValues[T] }>, Fields, Where> {
    this.checkUnique(name);
    this.pushParam(name, type ?? 'string');
    return this as any;
  }

  /** Also works in DMs. `interaction.guild` and `interaction.member` can be missing there. */
  setAllowDMs(): Modal<Params, Fields, CacheType> {
    this.allowDMs = true;
    return this as any;
  }

  /** What to do when someone submits the form. You get the fields and the params together. */
  setExecute(run: (interaction: ModalSubmitInteraction<Where>, args: Tidy<Fields & Params>) => unknown): this {
    this.execute = run;
    return this;
  }

  get fields(): Field[] {
    return this.parts.filter((part) => typeof part !== 'string');
  }

  override validate(): void {
    super.validate();
    if (!this.title) throw new SetupError(`Modal "${this.name}" needs a title. Add .setTitle('My form').`);
    if (this.parts.length < 1 || this.parts.length > 5) throw new SetupError(`Modal "${this.name}" has ${this.parts.length} fields. Discord allows 1 to 5.`);
  }

  /** Makes a real form. Open it with `interaction.showModal(...)`. */
  create(...args: CreateArgs<Params, ModalOptions>): ModalBuilder {
    const { params, options } = this.readCreateArgs<ModalOptions>(args);
    const modal = new ModalBuilder().setCustomId(this.customId(params, options)).setTitle(options?.title ?? this.title);
    for (const part of this.parts) {
      if (typeof part === 'string') modal.addTextDisplayComponents(new TextDisplayBuilder().setContent(part));
      else modal.addLabelComponents(buildField({ ...part, value: options?.values?.[part.name] ?? part.value }));
    }
    return modal;
  }

  private checkUnique(name: string): void {
    if (this.params.some((p) => p.name === name) || this.fields.some((f) => f.name === name)) {
      throw new SetupError(`Modal "${this.name}" uses the name "${name}" twice.`);
    }
  }
}

/** Discord wants every field wrapped in a label. */
function buildField(field: Field): LabelBuilder {
  const label = new LabelBuilder().setLabel(field.label);
  if (field.description) label.setDescription(field.description);
  const required = field.required ?? true;

  if (field.type === 'text' || field.type === 'paragraph') {
    const input = new TextInputBuilder()
      .setCustomId(field.name)
      .setStyle(field.type === 'text' ? TextInputStyle.Short : TextInputStyle.Paragraph)
      .setRequired(required);
    if (field.placeholder) input.setPlaceholder(field.placeholder);
    if (field.value) input.setValue(field.value);
    if (field.min !== undefined) input.setMinLength(field.min);
    if (field.max !== undefined) input.setMaxLength(field.max);
    return label.setTextInputComponent(input);
  }
  if (field.type === 'checkbox') return label.setCheckboxComponent(new CheckboxBuilder().setCustomId(field.name));
  if (field.type === 'radio' || field.type === 'checkboxes') {
    const options = field.options!.map(toChoice).map(({ emoji: _, ...option }) => option);
    if (field.type === 'checkboxes') {
      const group = new CheckboxGroupBuilder().setCustomId(field.name).setRequired(required).setOptions(options);
      return label.setCheckboxGroupComponent(group.setMinValues(field.min ?? (required ? 1 : 0)).setMaxValues(field.max ?? options.length));
    }
    return label.setRadioGroupComponent(new RadioGroupBuilder().setCustomId(field.name).setRequired(required).setOptions(options));
  }

  const min = field.min ?? (required ? 1 : 0);
  const max = field.max ?? 1;
  if (field.type === 'file') {
    return label.setFileUploadComponent(new FileUploadBuilder().setCustomId(field.name).setRequired(required).setMinValues(min).setMaxValues(max));
  }
  const setUp = <M extends StringSelectMenuBuilder | UserSelectMenuBuilder | RoleSelectMenuBuilder | ChannelSelectMenuBuilder>(menu: M): M => {
    menu.setCustomId(field.name).setRequired(required).setMinValues(min).setMaxValues(max);
    if (field.placeholder) menu.setPlaceholder(field.placeholder);
    return menu;
  };
  if (field.type === 'user') return label.setUserSelectMenuComponent(setUp(new UserSelectMenuBuilder()));
  if (field.type === 'role') return label.setRoleSelectMenuComponent(setUp(new RoleSelectMenuBuilder()));
  if (field.type === 'channel') return label.setChannelSelectMenuComponent(setUp(new ChannelSelectMenuBuilder()));
  return label.setStringSelectMenuComponent(setUp(new StringSelectMenuBuilder().setOptions(field.options!.map(toChoice))));
}

/** Makes a pop-up form (Discord calls it a modal). */
export const createModal = (name: string) => new Modal(name);
