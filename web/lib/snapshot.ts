import "server-only";
import type { FeedVideo } from "./feed";

/**
 * Everything the site shows, read from the daily snapshot that scripts/sync-data.mjs downloads at
 * build time. No page ever talks to the database, so visitors can't use up its free allowance and
 * an outage can't break the site. The files are bundled with the server code.
 */

const SHARDS = 64; // must match scripts/sync-data.mjs

async function load<T>(name: string): Promise<T> {
  return (await import(`@/generated/data/${name}.json`)).default as T;
}

type Site = { meta: SnapshotMeta; sections: Record<string, unknown[]> };

export interface SnapshotMeta {
  data_through: string; // last complete chart day
  captured_at: string; // when that chart was pulled from YouTube
  generated_at: string;
  live_days: number;
}

export interface Video extends FeedVideo {
  published_at: string;
  last_chart_date: string;
  first_streak_days: number;
  n_streaks: number;
  left_truncated: boolean;
  first_day_views: number | null;
  engagement: number | null;
}

export interface VideoExtras {
  description: string | null;
  days: { day: string; position: number | null; views: number | null }[];
  prediction: { probability: number; in_sample: boolean } | null;
}

export async function meta(): Promise<SnapshotMeta> {
  return (await load<Site>("site")).meta;
}

/** Rows of one db/site/<id>.sql query. */
export async function rows<T>(id: string): Promise<T[]> {
  const section = (await load<Site>("site")).sections[id];
  if (!section) throw new Error(`snapshot has no section "${id}"`);
  return section as T[];
}

/** Every charted video, longest run first. */
export function allVideos(): Promise<Video[]> {
  return load<Video[]>("videos");
}

let byId: Promise<Map<string, Video>> | undefined;
export async function findVideo(id: string): Promise<Video | undefined> {
  byId ??= allVideos().then((list) => new Map(list.map((v) => [v.video_id, v])));
  return (await byId).get(id);
}

export function shardOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % SHARDS;
}

export async function videoExtras(id: string): Promise<VideoExtras> {
  const shard = await load<Record<string, VideoExtras>>(`v-${shardOf(id)}`);
  return shard[id] ?? { description: null, days: [], prediction: null };
}

let channels: Promise<Map<string, { channel_id: string }>> | undefined;
export async function findChannel<T>(id: string): Promise<T | undefined> {
  channels ??= load<{ channel_id: string }[]>("channels").then((list) => new Map(list.map((c) => [c.channel_id, c])));
  return (await channels).get(id) as T | undefined;
}
