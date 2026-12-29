/** Feed filtering and ordering over the snapshot. Pure functions: see tests/feed.test.ts. */

export interface FeedVideo {
  video_id: string;
  title: string;
  channel_id: string;
  channel_title: string;
  category: string | null;
  first_chart_date: string;
  days: number;
  peak_views: number | null;
  duration_sec: number | null;
  label_observable: boolean;
  is_multiday: boolean;
}

export interface FeedFilter {
  category?: string;
  q?: string;
  channel?: string;
  sort?: string;
}

/** Only the fields a card needs, so pages don't ship the rest to the browser. */
export function card(v: FeedVideo): FeedVideo {
  return {
    video_id: v.video_id, title: v.title, channel_id: v.channel_id, channel_title: v.channel_title,
    category: v.category, first_chart_date: v.first_chart_date, days: v.days, peak_views: v.peak_views,
    duration_sec: v.duration_sec, label_observable: v.label_observable, is_multiday: v.is_multiday,
  };
}

/** `videos` must already be in the snapshot's order (longest run first); sorts are stable. */
export function filterFeed<T extends FeedVideo>(videos: T[], f: FeedFilter, limit: number): T[] {
  const q = (f.q ?? "").toLowerCase();
  const hits = videos.filter(
    (v) =>
      (!f.category || v.category === f.category) &&
      (!f.channel || v.channel_id === f.channel) &&
      (!q || v.title.toLowerCase().includes(q) || v.channel_title.toLowerCase().includes(q)),
  );
  if (f.sort === "views") hits.sort((a, b) => (b.peak_views ?? -1) - (a.peak_views ?? -1));
  if (f.sort === "recent")
    hits.sort((a, b) => (a.first_chart_date < b.first_chart_date ? 1 : a.first_chart_date > b.first_chart_date ? -1 : 0));
  return hits.slice(0, limit);
}

/** Same channel first, then the same category; longest run first within each. */
export function upNext<T extends FeedVideo>(videos: T[], current: FeedVideo, limit = 14): T[] {
  const others = videos.filter((v) => v.video_id !== current.video_id);
  const same = others.filter((v) => v.channel_id === current.channel_id).slice(0, limit);
  const rest = others.filter((v) => v.channel_id !== current.channel_id && current.category != null && v.category === current.category);
  return [...same, ...rest.slice(0, limit - same.length)];
}
