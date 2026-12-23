import type { ComponentLimits, ComponentParam, ComponentParamType } from '../customId.js';
import { buildCustomId } from '../customId.js';
import { SetupError } from '../errors.js';
import { UsableDefinition } from './definition.js';

export interface ComponentParamValues {
  string: string;
  number: number;
  boolean: boolean;
}

/** `create(params, options)`, or just `create(options)` when there are no params. */
export type CreateArgs<Params, Options> = keyof Params extends never ? [options?: Options] : [params: Params, options?: Options];

/** What buttons, menus and forms have in common: a name, and params that travel inside the custom ID. */
export abstract class ComponentDefinition extends UsableDefinition {
  readonly params: ComponentParam[] = [];

  constructor(readonly name: string) {
    super();
    if (!/^[\w-]{1,40}$/.test(name)) throw new SetupError(`"${name}" isn't a valid name here. Use up to 40 letters, numbers, - or _.`);
  }

  protected pushParam(name: string, type: ComponentParamType): void {
    if (this.params.some((p) => p.name === name)) throw new SetupError(`${this.kind} "${this.name}" has two params called "${name}".`);
    this.params.push({ name, type });
  }

  /** Splits what was given to `create` into params and options. */
  protected readCreateArgs<Options>(args: readonly unknown[]): { params: unknown; options?: Options } {
    const [params, options] = this.params.length ? args : [{}, args[0]];
    return { params, options: options as Options | undefined };
  }

  protected customId(values: unknown, limits: ComponentLimits | undefined): string {
    return buildCustomId(this.name, this.params, values as Record<string, unknown> | undefined, limits);
  }
}
