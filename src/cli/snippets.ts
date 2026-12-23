import { quote } from './ui.js';

/** The kinds of files `scaffoldjs add` can make. */
export const KINDS = {
  command: { label: 'Slash command', hint: '/hello', folder: 'commands' },
  prefix: { label: 'Prefix command', hint: '!hello', folder: 'commands/prefix' },
  button: { label: 'Button', hint: 'runs code when clicked', folder: 'components' },
  select: { label: 'Select menu', hint: 'a dropdown', folder: 'components' },
  modal: { label: 'Form', hint: 'a pop-up with fields', folder: 'components' },
  event: { label: 'Event', hint: 'like someone joining', folder: 'events' },
  'user-menu': { label: 'User menu', hint: 'right-click a user > Apps', folder: 'commands' },
  'message-menu': { label: 'Message menu', hint: 'right-click a message > Apps', folder: 'commands' },
} as const;
export type Kind = keyof typeof KINDS;

/** 'confirmBan' or 'Confirm ban' -> ['confirm', 'ban'] */
const words = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[\s_-]+/).filter(Boolean);
const title = (name: string) => words(name).join(' ').replace(/^./, (c) => c.toUpperCase());

export function snippet(kind: Kind, name: string): string {
  const dashed = quote(words(name).join('-'));
  const snake = quote(words(name).join('_'));
  switch (kind) {
    case 'command': return `import { createCommand } from 'scaffoldjs';

export default createCommand(${dashed})
  .setDescription('Says hello to someone')
  .addParam('user', 'user', { description: 'Who to greet', required: true })
  .setExecute(async (interaction, { user }) => {
    await interaction.reply(\`Hello \${user}!\`);
  });
`;
    case 'prefix': return `import { createPrefixCommand } from 'scaffoldjs';

export default createPrefixCommand(${dashed})
  .setDescription('Repeats what you say')
  .addParam('text', 'string', { required: true, rest: true })
  .setExecute(async (message, { text }) => {
    await message.reply(text);
  });
`;
    case 'button': return `import { createButton } from 'scaffoldjs';

// Send it from a command:
//   await interaction.reply({ content: 'Click me', components: [row(button.create())] });
export default createButton(${snake})
  .setLabel(${quote(title(name))})
  .setStyle('Primary')
  .setExecute(async (interaction) => {
    await interaction.reply('You clicked the button!');
  });
`;
    case 'select': return `import { createSelect } from 'scaffoldjs';

// Send it from a command:
//   await interaction.reply({ content: 'Pick one', components: [row(menu.create())] });
export default createSelect(${snake})
  .setPlaceholder('Pick a colour')
  .setOptions('Red', 'Green', 'Blue')
  .setExecute(async (interaction, { values }) => {
    await interaction.reply(\`You picked \${values.join(', ')}\`);
  });
`;
    case 'modal': return `import { createModal } from 'scaffoldjs';

// Open it from a command or button:
//   await interaction.showModal(form.create());
export default createModal(${snake})
  .setTitle(${quote(title(name).slice(0, 45))})
  .addField('name', 'text', { label: 'Your name' })
  .addField('about', 'paragraph', { label: 'About you', required: false })
  .setExecute(async (interaction, { name, about }) => {
    await interaction.reply(\`Thanks \${name}! \${about}\`);
  });
`;
    case 'event': return `import { createEvent } from 'scaffoldjs';

export default createEvent(${quote(name)})
  .setExecute(async (${EVENT_ARGS[name] ?? '...args'}) => {
    console.log(${quote(`${name} happened`)});
  });
`;
    case 'user-menu': return `import { createUserContextMenu } from 'scaffoldjs';

export default createUserContextMenu(${quote(title(name))})
  .setExecute(async (interaction, user) => {
    await interaction.reply(\`You picked \${user}\`);
  });
`;
    case 'message-menu': return `import { createMessageContextMenu } from 'scaffoldjs';

export default createMessageContextMenu(${quote(title(name))})
  .setExecute(async (interaction, message) => {
    await interaction.reply(\`That message has \${message.content.length} characters.\`);
  });
`;
  }
}

/** Common events, and good names for what you get. */
export const EVENT_ARGS: Record<string, string> = {
  clientReady: 'client',
  guildMemberAdd: 'member',
  guildMemberRemove: 'member',
  messageCreate: 'message',
  messageDelete: 'message',
  messageUpdate: 'oldMessage, newMessage',
  messageReactionAdd: 'reaction, user',
  voiceStateUpdate: 'oldState, newState',
  guildCreate: 'guild',
  channelCreate: 'channel',
};
