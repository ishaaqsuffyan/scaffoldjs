import '../env.js';
import { loadFolder } from '../loader.js';

// `scaffoldjs doctor` runs this inside your bot, to load its files without going online.
try {
  const found = await loadFolder(process.argv[2]!);
  const counts = {
    'command(s)': found.commands.size + new Set(found.prefixCommands.values()).size + found.contextMenus.size,
    'component(s)': found.buttons.size + found.selects.size + found.modals.size,
    'task(s)': found.tasks.size + found.timers.size,
    'event(s)': found.events.length + found.other.length,
  };
  console.log(Object.entries(counts).map(([name, count]) => `${count} ${name}`).join(', '));
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
