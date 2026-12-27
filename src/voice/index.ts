import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  VoiceConnectionStatus,
  type VoiceConnection,
} from '@discordjs/voice';
import { GatewayIntentBits, type Guild, type GuildMember, type VoiceBasedChannel } from 'discord.js';
import { existsSync } from 'node:fs';
import { SetupError, UserError } from '../errors.js';
import { log } from '../log.js';

/*
 * Plays sound in voice channels. Needs three packages: npx scaffoldjs add voice
 */

export interface Track {
  title: string;
  /** A file on your computer, like 'sounds/airhorn.mp3', or a direct link to a sound file or radio stream. */
  source: string;
}

const LEAVE_AFTER = 5 * 60_000;
const players = new Map<string, VoicePlayer>();

/** Plays a queue of tracks in one server. */
export class VoicePlayer {
  /** What is playing now. */
  current?: Track;
  /** What comes after it. */
  readonly queue: Track[] = [];
  private readonly audio = createAudioPlayer();
  private leaving?: NodeJS.Timeout;

  constructor(readonly guild: Guild, private readonly connection: VoiceConnection) {
    connection.subscribe(this.audio);
    // Also happens after an error, so one broken file doesn't stop the queue.
    this.audio.on(AudioPlayerStatus.Idle, () => this.next());
    this.audio.on('error', (error) => log.error(`Couldn't play "${this.current?.title}". Is ffmpeg installed?`, error));
    connection.on('error', (error) => log.error('Voice connection error:', error));
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // Being moved to another channel looks like a disconnect, but reconnects by itself.
        await Promise.race([entersState(connection, VoiceConnectionStatus.Signalling, 5_000), entersState(connection, VoiceConnectionStatus.Connecting, 5_000)]);
      } catch {
        this.leave();
      }
    });
    this.leaveSoon();
  }

  get isPaused(): boolean {
    return this.audio.state.status === AudioPlayerStatus.Paused;
  }

  /** Plays it now, or adds it to the queue. Returns its place in the queue: 0 means it plays now. */
  play(track: Track): number {
    if (/^[a-z][a-z\d+.-]+:/i.test(track.source)) {
      if (!/^https?:\/\//i.test(track.source)) throw new SetupError('A track must be a file, or a link that starts with http:// or https://.');
    } else if (!existsSync(track.source)) {
      throw new SetupError(`There is no file called "${track.source}".`);
    }
    this.queue.push(track);
    if (this.current) return this.queue.length;
    this.next();
    return 0;
  }

  /** Stops this track and starts the next one. Returns what was skipped. */
  skip(): Track | undefined {
    const skipped = this.current;
    this.audio.stop(true);
    return skipped;
  }

  pause(): boolean {
    return this.audio.pause();
  }

  resume(): boolean {
    return this.audio.unpause();
  }

  /** Empties the queue and goes silent, but stays in the channel. */
  stop(): void {
    this.queue.length = 0;
    this.audio.stop(true);
  }

  /** Leaves the voice channel. */
  leave(): void {
    clearTimeout(this.leaving);
    if (players.get(this.guild.id) === this) players.delete(this.guild.id);
    this.queue.length = 0;
    this.audio.removeAllListeners(AudioPlayerStatus.Idle);
    this.audio.stop(true);
    if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) this.connection.destroy();
  }

  private next(): void {
    this.current = this.queue.shift();
    if (!this.current) return this.leaveSoon();
    clearTimeout(this.leaving);
    this.audio.play(createAudioResource(this.current.source));
  }

  /** Nobody likes a bot that sits in a channel forever. */
  private leaveSoon(): void {
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => this.leave(), LEAVE_AFTER);
  }
}

/** Joins the voice channel this person is in, and returns the player. Tells them if they aren't in one. */
export async function joinVoice(member: GuildMember): Promise<VoicePlayer> {
  const { guild, client } = member;
  if (!client.options.intents.has(GatewayIntentBits.GuildVoiceStates)) {
    throw new SetupError("Voice needs the GuildVoiceStates intent. Add it: createBot({ intents: ['GuildVoiceStates'] }).");
  }
  const channel: VoiceBasedChannel | null = member.voice.channel;
  if (!channel) throw new UserError('Join a voice channel first.');

  const existing = players.get(guild.id);
  if (existing) {
    if (guild.members.me?.voice.channelId !== channel.id) throw new UserError("I'm already in another voice channel.");
    return existing;
  }
  if (!channel.joinable) throw new UserError("I can't join your voice channel. Check my permissions, and if it's full.");

  const connection = joinVoiceChannel({ channelId: channel.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator });
  const player = new VoicePlayer(guild, connection);
  players.set(guild.id, player);
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
  } catch {
    player.leave();
    throw new UserError("I couldn't connect to your voice channel. Try again.");
  }
  return player;
}

/** The player in this server. Tells the user if the bot isn't playing anything. */
export function getVoice(guildId: string): VoicePlayer {
  const player = players.get(guildId);
  if (!player) throw new UserError("I'm not in a voice channel.");
  return player;
}
