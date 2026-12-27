#!/usr/bin/env node
import { Command } from 'commander';
import pc from 'picocolors';
import { add } from './add.js';
import { create, STARTERS } from './create.js';
import { doctor } from './doctor.js';
import { ownPackage } from './project.js';
import { KINDS } from './snippets.js';
import { CliError } from './ui.js';

const program = new Command('scaffoldjs').description('Make Discord bots with discord.js').version(ownPackage.version);

program
  .command('create [name]')
  .description('make a new bot')
  .option('-y, --yes', "don't ask anything, use the options below")
  .option('--lang <js|ts>', 'JavaScript (default) or TypeScript')
  .option('--template <name>', `what to start with: ${Object.keys(STARTERS).join(', ')}`)
  .option('--prefix <prefix>', 'turn on typed commands, like !ping')
  .option('--guild-id <id>', 'the server you test in')
  .option('--erlc', 'add ER:LC')
  .option('--no-install', "don't install packages")
  .action(create);

program
  .command('add [kind] [name]')
  .description('add a file to your bot')
  .addHelpText('after', `\nKinds: ${[...Object.keys(KINDS), 'erlc', 'voice'].join(', ')}\n\n  scaffoldjs add command moderation/ban\n  scaffoldjs add event guildMemberAdd\n  scaffoldjs add task backup\n  scaffoldjs add erlc`)
  .action((kind, name) => add(kind, name));

program.command('doctor').description("find out why your bot doesn't work").action(doctor);

try {
  await program.parseAsync();
} catch (error) {
  if (!(error instanceof CliError)) throw error;
  console.error(pc.red(error.message));
  process.exitCode = 1;
}
