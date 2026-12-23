import type { GuildMember, Role } from 'discord.js';
import { expectTypeOf, it } from 'vitest';
import { createButton, createCommand, createModal, createPrefixCommand, createSelect } from '../src/index.js';

it('handlers know their arguments', () => {
  createCommand('a')
    .addParam('who', 'member', { required: true })
    .addParam('len', 'string', { required: true, choices: ['1d', '7d'] })
    .addParam('rule', 'string')
    .setAutocomplete('rule', (query, interaction) => { expectTypeOf(query).toBeString(); expectTypeOf(interaction.guild.id).toBeString(); return []; })
    // @ts-expect-error not a param
    .setAutocomplete.bind(null, 'nope');
  createCommand('b').addParam('who', 'member', { required: true }).addParam('len', 'integer', { choices: [1, 7] }).setCooldown('1s').setExecute((interaction, args) => {
    expectTypeOf(args).toEqualTypeOf<{ who: GuildMember; len: 1 | 7 | undefined }>();
    expectTypeOf(interaction.guild.name).toBeString();
    // @ts-expect-error not a param
    args.nope;
  });
  createPrefixCommand('c').addParam('text', 'string', { rest: true }).setExecute((message, args) => {
    expectTypeOf(args.text).toEqualTypeOf<string | undefined>();
    expectTypeOf(message.guild.name).toBeString();
  });
  createSelect('d', 'role').addParam('id').setExecute((_, args) => expectTypeOf(args).toEqualTypeOf<{ values: Role[]; id: string }>());
  createModal('e').addParam('n', 'number').addField('t', 'text', { label: 'T' }).addField('r', 'radio', { label: 'R', options: ['x'], required: false })
    .setExecute((_, args) => expectTypeOf(args).toEqualTypeOf<{ n: number; t: string; r: string | undefined }>());
  const button = createButton('f').addParam('id').addParam('n', 'number');
  expectTypeOf(button.create).parameter(0).toEqualTypeOf<{ id: string; n: number }>();
});
