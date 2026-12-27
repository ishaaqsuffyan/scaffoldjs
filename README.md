<img src="assets/icon.svg" width="64" height="64" alt="">

# scaffolDJS

Make Discord bots with [discord.js](https://discord.js.org), one small file at a time.

```bash
npx @ishaaq/scaffoldjs create my-bot
cd my-bot
npm run dev
```

You need [Node.js](https://nodejs.org) 22.13 or newer. The first command asks a few questions, including your bot token, and makes a bot that works right away.

- **One file per thing.** Put a command in `src/commands` and it exists. No lists to update.
- **Real discord.js.** You get the normal `interaction` and `message`, so every discord.js guide still applies.
- **Mistakes explain themselves.** For example: `Command "ban" needs a description. Add .setDescription('What it does').`

## Learn it step by step

1. [Your first command](#1-your-first-command)
2. [Asking for input](#2-asking-for-input)
3. [Who can use it](#3-who-can-use-it)
4. [When something goes wrong](#4-when-something-goes-wrong)
5. [Events](#5-events)
6. [Buttons](#6-buttons)
7. [Menus](#7-menus)
8. [Forms](#8-forms)
9. [Subcommands](#9-subcommands)
10. [Prefix commands](#10-prefix-commands)
11. [Right-click menus](#11-right-click-menus)
12. [Saving data](#12-saving-data)
13. [Pages and questions](#13-pages-and-questions)
14. [Things that happen by themselves](#14-things-that-happen-by-themselves)
15. [Beautiful messages](#15-beautiful-messages)
16. [A help command](#16-a-help-command)
17. [Commands outside servers](#17-commands-outside-servers)
18. [Other languages](#18-other-languages)
19. [Voice](#19-voice)
20. [The whole bot](#20-the-whole-bot)
21. [ER:LC](#21-erlc)

### 1. Your first command

```js
// src/commands/hello.js
import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('hello')
  .setDescription('Says hello')
  .setExecute(async (interaction) => {
    await interaction.reply('Hello!');
  });
```

Save the file, and `/hello` works. Don't forget `export default`: that is how the bot finds it.

Discord wants an answer within 3 seconds. If your code needs longer, call `await interaction.deferReply()` first and `await interaction.editReply('Done!')` at the end.

### 2. Asking for input

```js
// src/commands/roll.js
import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('roll')
  .setDescription('Rolls a dice')
  .addParam('sides', 'integer', { description: 'How many sides', required: true, min: 2, max: 100 })
  .addParam('reason', 'string')
  .setExecute(async (interaction, { sides, reason }) => {
    const number = Math.ceil(Math.random() * sides);
    await interaction.reply(`You rolled ${number}! ${reason ?? ''}`);
  });
```

Params are optional unless you write `required: true`. An optional param nobody filled in is `undefined`.

| Type | You get |
| --- | --- |
| `'string'` | Text |
| `'integer'`, `'number'` | A whole number, or any number |
| `'boolean'` | `true` or `false` |
| `'user'` | A Discord user |
| `'member'` | Someone in this server, with their roles |
| `'role'`, `'channel'` | A role or channel |
| `'mentionable'` | A user or a role |
| `'attachment'` | A file |

Use `choices: ['Red', 'Blue']` for a fixed list, or `{ name: 'Red', value: '#ff0000' }` to get something else than what people see. With `channelTypes: ['GuildText']` they can only pick text channels. For suggestions while typing, use autocomplete:

```js
// src/commands/fruit.js
import { createCommand } from '@ishaaq/scaffoldjs';

const fruits = ['Apple', 'Banana', 'Cherry'];

export default createCommand('fruit')
  .setDescription('Picks a fruit')
  .addParam('name', 'string', { required: true })
  .setAutocomplete('name', (typed) => fruits.filter((fruit) => fruit.toLowerCase().includes(typed.toLowerCase())))
  .setExecute(async (interaction, { name }) => {
    await interaction.reply(`Yum, ${name}!`);
  });
```

### 3. Who can use it

These work on commands, buttons, menus and forms:

| | |
| --- | --- |
| `.setUserPermissions('BanMembers')` | The user needs this permission |
| `.setBotPermissions('BanMembers')` | The bot needs this permission |
| `.setRequiredRoles('123...', '456...')` | The user needs one of these roles |
| `.setOwnerOnly()` | Only you |
| `.setPremium('123...')` | They need to buy this first |
| `.setCooldown('10s')` | Each user waits before using it again |

Cooldowns have options: `.setCooldown('1d', { per: 'server', uses: 3, save: true })` means 3 times a day for the whole server, and the bot remembers it after a restart. `per` can be `user`, `server`, `channel` or `everyone`.

Commands also have `.setNSFW()` and `.setServers('123...')`, which adds them to only those servers.

**Put the rules on the button too.** A button in a channel can be clicked by anyone who sees it, not only by the person who used the command.

### 4. When something goes wrong

Throw a `UserError` to tell the user what they did wrong. Only they see it.

```js
// src/commands/slap.js
import { createCommand, UserError } from '@ishaaq/scaffoldjs';

export default createCommand('slap')
  .setDescription('Slaps someone')
  .addParam('user', 'user', { required: true })
  .setExecute(async (interaction, { user }) => {
    if (user.id === interaction.user.id) throw new UserError("You can't slap yourself.");
    await interaction.reply(`${interaction.user} slapped ${user}`);
  });
```

Any other error is printed in your console, often with how to fix it, and the user sees "Something went wrong". Bot doesn't start or respond? Run `npx scaffoldjs doctor`.

### 5. Events

```js
// src/events/guildMemberAdd.js
import { createEvent } from '@ishaaq/scaffoldjs';

export default createEvent('guildMemberAdd')
  .setExecute(async (member) => {
    await member.guild.systemChannel?.send(`Welcome, ${member}!`);
  });
```

Discord only tells you about things you ask for, called intents. You list them in `src/index.js`, and the bot tells you if one is missing:

```js
// src/index.js
import { createBot } from '@ishaaq/scaffoldjs';

createBot({ intents: ['GuildMembers'] }).start();
```

`GuildMembers`, `MessageContent` and `GuildPresences` must also be turned on at [discord.com/developers](https://discord.com/developers/applications) > your app > Bot.

### 6. Buttons

A button gets its own file. It can remember things with `addParam`:

```js
// src/components/greet.js
import { createButton } from '@ishaaq/scaffoldjs';

export default createButton('greet')
  .setLabel('Say hi')
  .setStyle('Success')
  .addParam('userId')
  .setExecute(async (interaction, { userId }) => {
    await interaction.reply(`Hi <@${userId}>!`);
  });
```

Make one with `create` and put it in a `row`:

```js
// src/commands/greet.js
import { createCommand, row } from '@ishaaq/scaffoldjs';
import greet from '../components/greet.js';

export default createCommand('greet')
  .setDescription('Greets someone')
  .addParam('user', 'user', { required: true })
  .setExecute(async (interaction, { user }) => {
    const button = greet.create({ userId: user.id }, { expiresIn: '5m', onlyFor: interaction.user.id });
    await interaction.reply({ content: 'Ready?', components: [row(button)] });
  });
```

`expiresIn` and `onlyFor` are optional. Don't forget the `.js` at the end of an import.

<details>
<summary>How does the button remember?</summary>

Every button has a custom ID that Discord sends back when it is clicked. We write the params in it: `greet:123456789`. That is why buttons still work after a restart. It also means there is room for only 100 characters, so pass IDs, not long text. And it isn't secret, so never put a password in it.

</details>

### 7. Menus

```js
// src/components/colour.js
import { createSelect } from '@ishaaq/scaffoldjs';

export default createSelect('colour')
  .setPlaceholder('Pick a colour')
  .setOptions('Red', 'Green', 'Blue')
  .setExecute(async (interaction, { values }) => {
    await interaction.reply(`You picked ${values.join(', ')}`);
  });
```

Send it just like a button: `components: [row(colour.create())]`. To let people pick users, roles or channels, write `createSelect('name', 'user')`, `'role'`, `'mentionable'` or `'channel'`. `.setAmount(1, 3)` lets them pick up to three.

### 8. Forms

```js
// src/components/report.js
import { createModal } from '@ishaaq/scaffoldjs';

export default createModal('report')
  .setTitle('Report a problem')
  .addField('where', 'select', { label: 'Where?', options: ['Chat', 'Voice'] })
  .addField('details', 'paragraph', { label: 'What happened?', max: 500 })
  .addField('proof', 'file', { label: 'Screenshot', required: false })
  .setExecute(async (interaction, { where, details, proof }) => {
    await interaction.reply(`${where[0]}: ${details} (${proof.length} files)`);
  });
```

Open it with `await interaction.showModal(report.create())`, as the first thing you do. Fields are required unless you write `required: false`. The types are `text`, `paragraph`, `select`, `radio`, `checkbox`, `checkboxes`, `file`, `user`, `role` and `channel`, with at most 5 per form.

### 9. Subcommands

```js
// src/commands/coin.js
import { createCommand, createSubcommand } from '@ishaaq/scaffoldjs';

const flip = createSubcommand('flip')
  .setDescription('Flips a coin')
  .setExecute((interaction) => interaction.reply(Math.random() < 0.5 ? 'Heads' : 'Tails'));

const about = createSubcommand('about')
  .setDescription('Explains the coin')
  .setExecute((interaction) => interaction.reply('It has two sides.'));

export default createCommand('coin')
  .setDescription('Everything about coins')
  .addSubcommand(flip)
  .addSubcommand(about);
```

This makes `/coin flip` and `/coin about`. Rules on the main command count for all of them. For three words, like `/config roles add`, put subcommands in a `createSubcommandGroup('roles')` and add that with `.addSubcommandGroup(...)`.

### 10. Prefix commands

Commands people type as a message, like `!say hello`. Turn them on with `createBot({ prefix: '!' })`.

```js
// src/commands/prefix/say.js
import { createPrefixCommand } from '@ishaaq/scaffoldjs';

export default createPrefixCommand('say')
  .addAliases('repeat')
  .addParam('text', 'string', { required: true, rest: true })
  .setExecute(async (message, { text }) => {
    await message.reply(text);
  });
```

`rest: true` takes the whole rest of the message instead of one word. You get `message` here instead of `interaction`, because nobody used a slash command. For `!ticket close`, add one prefix command to another with `.addSubcommand(...)`.

### 11. Right-click menus

```js
// src/commands/avatar.js
import { createUserContextMenu } from '@ishaaq/scaffoldjs';

export default createUserContextMenu('Show avatar')
  .setExecute(async (interaction, user) => {
    await interaction.reply(user.displayAvatarURL({ size: 1024 }));
  });
```

Right-click someone > Apps > Show avatar. For messages, use `createMessageContextMenu`.

### 12. Saving data

Variables are forgotten when the bot restarts. A store isn't.

```js
// src/commands/cookie.js
import { createCommand, createStore } from '@ishaaq/scaffoldjs';

const cookies = createStore('cookies', 0);

export default createCommand('cookie')
  .setDescription('Gives someone a cookie')
  .addParam('user', 'user', { required: true })
  .setExecute(async (interaction, { user }) => {
    const total = cookies.add(user.id, 1);
    await interaction.reply(`${user} now has ${total} cookies!`);
  });
```

The `0` is what everyone starts with. It can be anything: a number, text, a list or an object.

| | |
| --- | --- |
| `store.get(id)` | The saved value |
| `store.set(id, value)` | Saves it |
| `store.update(id, (old) => ...)` | Changes it |
| `store.add(id, 5)` | Adds to a number. `-5` takes away |
| `store.top(10)` | The highest numbers, for a leaderboard |
| `store.has(id)`, `store.delete(id)`, `store.entries()` | The rest |

To keep servers apart, use both IDs: `` `${interaction.guildId}:${user.id}` ``. Everything is in one file, `data/bot.db`. It is a real SQLite database, so when you know SQL, `getDatabase()` lets you use it.

### 13. Pages and questions

```js
// src/commands/reset.js
import { confirm, createCommand, createStore } from '@ishaaq/scaffoldjs';

const cookies = createStore('cookies', 0);

export default createCommand('reset')
  .setDescription('Eats all your cookies')
  .setExecute(async (interaction) => {
    if (!(await confirm(interaction, 'Eat all your cookies?'))) return;
    cookies.delete(interaction.user.id);
    await interaction.editReply('All gone.');
  });
```

```js
// src/commands/alphabet.js
import { chunk, createCommand, paginate } from '@ishaaq/scaffoldjs';

export default createCommand('alphabet')
  .setDescription('Shows the alphabet')
  .setExecute(async (interaction) => {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const pages = chunk(letters, 5).map((some) => some.join('\n'));
    await paginate(interaction, pages);
  });
```

Pages can be text or embeds. Both also work with a `message`. To let someone type an answer, use `await waitForMessage(interaction.channel, interaction.user.id, '1m')`. It gives you `undefined` if they take too long, and needs the `GuildMessages` and `MessageContent` intents.

### 14. Things that happen by themselves

A **task** repeats:

```js
// src/tasks/morning.js
import { createTask } from '@ishaaq/scaffoldjs';

export default createTask('morning')
  .setDaily('09:00', 'Europe/London')
  .setExecute(async (client) => {
    const channel = await client.channels.fetch('123456789012345678');
    if (channel?.isSendable()) await channel.send('Good morning!');
  });
```

You can also use `.setEvery('10m')` and `.setWeekly('Monday', '09:00')`.

A **timer** happens once, later. It is saved, so it still works if the bot restarts in between:

```js
// src/tasks/reminder.js
import { createTimer } from '@ishaaq/scaffoldjs';

export default createTimer('reminder')
  .addParam('userId')
  .addParam('text')
  .setExecute(async (client, { userId, text }) => {
    const user = await client.users.fetch(userId);
    await user.send(`Don't forget: ${text}`);
  });
```

Start it from a command with `reminder.start('10m', { userId: interaction.user.id, text })`. That gives you an ID for `reminder.cancel(id)`.

### 15. Beautiful messages

```js
// src/commands/profile.js
import { box, createCommand, layout, line, linkButton, section } from '@ishaaq/scaffoldjs';

export default createCommand('profile')
  .setDescription('Shows your profile')
  .setExecute(async (interaction) => {
    const { user } = interaction;
    await interaction.reply(layout(
      box({ color: 'Blurple' },
        section(`# ${user.username}\nWelcome to your profile.`, user.displayAvatarURL()),
        line(),
        section('Want to know more?', linkButton('Read the docs', 'https://discord.js.org')),
      ),
    ));
  });
```

Stack `box`, `section`, `line`, `gallery`, `file` and `row(button)`. Plain text works too, with markdown. `privateLayout` shows it to only the user. These messages can't also have `content` or `embeds`. Discord calls this Components V2.

### 16. A help command

```js
// src/commands/help.js
import { createHelpCommand } from '@ishaaq/scaffoldjs';

export default createHelpCommand();
```

That's all. It finds your commands by itself, and people only see what they can use. The headings are your folder names, so `commands/fun/joke.js` goes under "Fun". Or choose one with `.setCategory('Games')`.

### 17. Commands outside servers

```js
// src/commands/whoami.js
import { createCommand } from '@ishaaq/scaffoldjs';

export default createCommand('whoami')
  .setDescription('Tells you who you are')
  .setAllowDMs()
  .setExecute(async (interaction) => {
    await interaction.reply(`You are ${interaction.user.username}.`);
  });
```

There is no server in a DM, so `interaction.guild` and `interaction.member` can be `null`. Buttons, menus and forms have `.setAllowDMs()` too. With `.setUserInstall()`, people can add the bot to their own account and use the command everywhere. Turn on "User Install" in the developer portal for that.

### 18. Other languages

```js
// src/commands/greeting.js
import { createCommand, createTranslator } from '@ishaaq/scaffoldjs';

const t = createTranslator({
  en: { hi: 'Hello {name}!' },
  nl: { hi: 'Hallo {name}!' },
});

export default createCommand('greeting')
  .setDescription('Greets you')
  .setTranslations({ nl: { name: 'begroeting', description: 'Begroet je' } })
  .setExecute(async (interaction) => {
    await interaction.reply(t(interaction, 'hi', { name: interaction.user.username }));
  });
```

Everyone sees their own language. If it's missing, they see the first one.

### 19. Voice

Run `npx scaffoldjs add voice`, and add the `GuildVoiceStates` intent.

```js
// src/commands/airhorn.js
import { createCommand } from '@ishaaq/scaffoldjs';
import { joinVoice } from '@ishaaq/scaffoldjs/voice';

export default createCommand('airhorn')
  .setDescription('Makes a lot of noise')
  .setExecute(async (interaction) => {
    await interaction.deferReply();
    const player = await joinVoice(interaction.member);
    player.play({ title: 'Airhorn', source: 'sounds/airhorn.mp3' });
    await interaction.editReply('Cover your ears!');
  });
```

If something is already playing, it goes in the queue. In other commands, `getVoice(interaction.guildId)` gives you the player: `skip()`, `pause()`, `resume()`, `stop()`, `leave()`, `current` and `queue`. A source is your own file, or a direct link to a sound file or radio stream. Don't let users type any link they like, because your bot would open it.

### 20. The whole bot

```js
// src/index.js
import { createBot, log } from '@ishaaq/scaffoldjs';

createBot({
  intents: ['GuildMembers'],
  prefix: '!',
  status: 'online',
  activity: ['Need help? /help', { type: 'Watching', name: 'over your server' }],

  // Runs before everything. Return false to stop it.
  before: (used, info) => info.name !== '/broken',
  // Runs after everything.
  after: (used, info) => log.info(`${info.name} took ${info.ms} ms`),
  // Runs when your code has an error.
  onError: (error, where) => log.warn(`Something broke in ${where}`),
}).start();
```

Everything is optional. Is your bot in over 2,000 servers? Then make `src/shards.js` with `createShards('src/index.js').start()` and run that instead.

### 21. ER:LC

An optional add-on for Emergency Response: Liberty County servers, made with [erlc.js](https://erlcjs.xyz).

```bash
npx scaffoldjs add erlc
```

It adds commands to see, kick, ban and message players, and can set up automatic rules like detecting RDM. Put your server key in `.env` as `ERLC_SERVER_KEY`. Then make your own:

```js
// src/events/erlc/playerJoin.js
import { createErlcEvent, sendErlcLog } from '@ishaaq/scaffoldjs/erlc';

export default createErlcEvent('playerJoin')
  .setExecute(async (player) => {
    await player.message('Welcome! Please read the rules.');
    await sendErlcLog(`${player.username} joined.`); // goes to ERLC_LOG_CHANNEL_ID
  });
```

`getErlcServer()` gives you the server and `getErlcPlayer('name')` someone who is online. From there, everything in the [erlc.js guide](https://erlcjs.xyz/docs/guides/) works.

## The command line

| Command | What it does |
| --- | --- |
| `npx @ishaaq/scaffoldjs create my-bot` | Makes a new bot. Start empty, or with moderation, tickets or community examples |
| `npx scaffoldjs add` | Asks what to add |
| `npx scaffoldjs add button confirm` | Adds a `command`, `subcommand`, `prefix`, `button`, `select`, `modal`, `event`, `task`, `timer`, `help`, `user-menu`, `message-menu`, `erlc` or `voice` |
| `npx scaffoldjs doctor` | Finds out why your bot doesn't work |

## Good to know

- **TypeScript** works too. Pick it in `create`. The code is the same, only the files end in `.ts` (imports still end in `.js`).
- **Slash commands show up twice?** You used the bot with and without `DISCORD_GUILD_ID`. Clear it in `.env` when your bot is finished, set it while you are testing.
- **Files starting with `_`** are skipped. Handy for switching something off. Other code can go in any other folder, like `src/helpers`.
- **Bigger bots** can use `src/features/tickets/...` to keep everything about one feature together.
- **`@everyone`** is never pinged by accident. To allow it, pass `allowedMentions` with that message.
- **Your own add-on** is an object with a `name` and a `start(client)` function: `createBot({ modules: [myAddOn] })`.

## Working on scaffolDJS itself

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
```

The code is small enough to read. Start with `src/bot.ts`, then `src/loader.ts` (finds your files) and `src/handle.ts` (runs them). A [Roblox add-on](docs/roblox-plan.md) is planned.

Inspired by djs-kit and adjskit.
