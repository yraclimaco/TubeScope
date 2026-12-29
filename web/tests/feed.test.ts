import assert from "node:assert/strict";
import { test } from "node:test";
import { filterFeed, upNext, type FeedVideo } from "../lib/feed.ts";
import { age, isDelayed } from "../lib/freshness.ts";
import { decodeHero, encodeHero } from "../lib/hero.ts";

const video = (id: string, over: Partial<FeedVideo> = {}): FeedVideo => ({
  video_id: id, title: `Video ${id}`, channel_id: "c1", channel_title: "Channel One", category: "Music",
  first_chart_date: "2026-12-01", days: 1, peak_views: 100, duration_sec: 60, label_observable: true,
  is_multiday: false, ...over,
});

// Snapshot order: longest run first.
const list = [
  video("a", { days: 9, peak_views: 50, category: "Gaming", first_chart_date: "2026-12-02" }),
  video("b", { days: 5, peak_views: 900, title: "Minecraft Finale" }),
  video("c", { days: 5, peak_views: null, channel_id: "c2", channel_title: "MINECRAFT Daily" }),
  video("d", { days: 1, peak_views: 500, category: "Gaming", first_chart_date: "2026-12-09" }),
  video("e", { days: 1, peak_views: 10, category: null, channel_id: "c3" }),
];
const ids = (rows: FeedVideo[]) => rows.map((v) => v.video_id).join("");

test("filters by category, channel and text (title or channel, any case)", () => {
  assert.equal(ids(filterFeed(list, {}, 10)), "abcde");
  assert.equal(ids(filterFeed(list, { category: "Gaming" }, 10)), "ad");
  assert.equal(ids(filterFeed(list, { channel: "c2" }, 10)), "c");
  assert.equal(ids(filterFeed(list, { q: "minecraft" }, 10)), "bc");
  assert.equal(ids(filterFeed(list, { q: "minecraft", channel: "c1" }, 10)), "b");
});

test("sorts by views (unknown last) and by newest, keeping longest-run order for ties", () => {
  assert.equal(ids(filterFeed(list, { sort: "views" }, 10)), "bdaec");
  assert.equal(ids(filterFeed(list, { sort: "recent" }, 10)), "dabce");
  assert.equal(ids(list), "abcde", "the shared catalogue is not reordered");
  assert.equal(ids(filterFeed(list, {}, 2)), "ab");
});

test("up next: same channel, then same category, never the video itself", () => {
  assert.equal(ids(upNext(list, list[2]!)), "b");
  assert.equal(ids(upNext(list, list[1]!)), "adc");
  assert.equal(ids(upNext(list, list[4]!)), "", "no category means no category matches");
  assert.equal(ids(upNext(list, list[1]!, 1)), "a");
});

test("data is delayed after 36 hours", () => {
  const captured = "2026-12-27T21:27:56.000Z";
  const at = (hours: number) => Date.parse(captured) + hours * 3_600_000;
  assert.equal(isDelayed(captured, at(35.9)), false);
  assert.equal(isDelayed(captured, at(36.1)), true);
  assert.equal(age(captured, at(0.5)), "less than an hour ago");
  assert.equal(age(captured, at(1)), "1 hour ago");
  assert.equal(age(captured, at(50)), "2 days ago");
});

test("banner points survive encoding, and long runs are capped rather than corrupted", () => {
  const points = [
    { day: 0, lane: 0, days: 1, stayed: false },
    { day: 455, lane: 4, days: 22, stayed: true },
  ];
  assert.deepEqual(decodeHero(encodeHero(points)), points);
  assert.deepEqual(decodeHero(encodeHero([{ day: 9999, lane: 2, days: 80, stayed: true }])), [
    { day: 1295, lane: 2, days: 35, stayed: true },
  ]);
});
