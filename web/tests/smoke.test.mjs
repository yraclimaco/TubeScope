// Serves the production build with no database configured and checks every page.
// Run `npm run build` first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";

const PORT = 3177;
const BASE = `http://127.0.0.1:${PORT}`;
const data = (name) => JSON.parse(readFileSync(new URL(`../generated/data/${name}.json`, import.meta.url)));
const videos = data("videos");
const site = data("site");
let server;

before(async () => {
  const env = { ...process.env, DATABASE_URL: "", PREDICT_API_URL: "" };
  server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${BASE}/robots.txt`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not start");
});
after(() => server.kill());

const get = async (path) => {
  const response = await fetch(BASE + path, { redirect: "manual" });
  return { status: response.status, html: await response.text(), cache: response.headers.get("cache-control") ?? "" };
};
const linked = (html) => new Set([...html.matchAll(/href="\/videos\/([^"]+)"/g)].map((m) => m[1]));

const last = videos.at(-1); // not pre-rendered
const pages = ["/", "/categories", "/channels", "/model", "/simulator", "/sql", `/videos/${videos[0].video_id}`, `/videos/${last.video_id}`,
  "/?category=Music", "/?q=the", "/?sort=views", `/?channel=${videos[0].channel_id}`, "/?n=96"];

for (const path of pages) {
  test(`${path} works without a database or Vercel's image service`, async () => {
    const { status, html } = await get(path);
    assert.equal(status, 200);
    assert.ok(!html.includes("/_next/image"), "no optimized images");
    assert.ok(html.includes("TubeScope"));
  });
}

test("the home page leads with the longest run", async () => {
  const { html } = await get("/");
  const shown = linked(html);
  assert.equal(shown.size, Math.min(48, videos.length));
  assert.ok(shown.has(videos[0].video_id));
  assert.ok(html.includes("i.ytimg.com/vi/"));
});

test("filters change what is shown", async () => {
  const music = new Set(videos.filter((v) => v.category === "Music").map((v) => v.video_id));
  const shown = linked((await get("/?category=Music")).html);
  assert.ok(shown.size > 0 && [...shown].every((id) => music.has(id)));
  const byViews = [...videos].sort((a, b) => (b.peak_views ?? -1) - (a.peak_views ?? -1));
  assert.equal([...linked((await get("/?sort=views")).html)][0], byViews[0].video_id);
  assert.equal(linked((await get("/?n=96")).html).size, Math.min(96, videos.length));
  assert.match((await get("/?q=zzzz-no-such-video")).html, /No videos match/);
});

test("a video page shows its own numbers and is cached after the first visit", async () => {
  const { html, cache } = await get(`/videos/${last.video_id}`);
  assert.ok(html.includes(last.channel_title.replace(/&/g, "&amp;").replace(/'/g, "&#x27;")));
  assert.match(cache, /s-maxage/);
  assert.equal((await get("/videos/doesnotexist")).status, 404);
});

test("the page says how old its data is, and the SQL lab shows the snapshot queries", async () => {
  const [year, month, day] = site.meta.data_through.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  assert.ok((await get("/")).html.replace(/<!-- -->/g, "").includes(`through ${date}`));
  assert.match((await get("/sql")).html, /Every charted video/);
});

test("crawlers are kept off the thousands of data pages", async () => {
  const { html } = await get("/robots.txt");
  for (const rule of ["/videos/", "/*?"]) assert.ok(html.includes(`Disallow: ${rule}`));
});
