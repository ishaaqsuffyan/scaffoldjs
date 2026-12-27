import { ShardingManager } from 'discord.js';
import { env } from './env.js';
import { SetupError } from './errors.js';
import { log } from './log.js';

/**
 * Splits a big bot into several processes. Discord requires it from 2,500 servers, and before
 * that you don't need it. Make src/shards.js with `createShards('src/index.js').start()` and run that.
 */
export function createShards(file: string, options: { amount?: number | 'auto'; token?: string } = {}) {
  return {
    async start(): Promise<void> {
      const token = options.token ?? env('DISCORD_TOKEN');
      if (!token) throw new SetupError('There is no bot token. Add DISCORD_TOKEN=your-token to your .env file.');
      const manager = new ShardingManager(file, { token, totalShards: options.amount ?? 'auto', execArgv: process.execArgv });
      manager.on('shardCreate', (shard) => {
        log.info(`Starting part ${shard.id + 1} of the bot`);
        shard.on('error', (error) => log.error(`Part ${shard.id + 1} failed:`, error));
      });
      await manager.spawn();
    },
  };
}
