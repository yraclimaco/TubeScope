// Prepares web/generated/ before a build:
//  - the day's data snapshot, downloaded once from the release that data/snapshot/manifest.json
//    pins and verified against its SHA-256 (or read from SNAPSHOT_FILE, for local data);
//  - the SQL view definitions, the site's queries and the model reports from this repository.
// Any problem fails the build, which leaves the currently deployed site up.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(web, "..");
const out = join(web, "generated");
mkdirSync(out, { recursive: true });

const viewsDir = join(repo, "db", "views");
if (!existsSync(viewsDir)) throw new Error(`missing ${viewsDir}`);
const views = readdirSync(viewsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((file) => {
    const sql = readFileSync(join(viewsDir, file), "utf8");
    const lines = sql.split("\n");
    const comment = [];
    for (const line of lines) {
      if (!line.startsWith("--")) break;
      comment.push(line.replace(/^--\s?/, ""));
    }
    const created = sql.match(/CREATE (?:OR REPLACE )?(VIEW|FUNCTION) (analytics\.\w+)/);
    return {
      file,
      kind: created?.[1]?.toLowerCase() ?? "sql",
      name: created?.[2] ?? file,
      description: comment.join(" ").replace(/\s+/g, " ").trim(),
      sql,
    };
  });
writeFileSync(join(out, "sql-views.json"), JSON.stringify(views, null, 2));

const modelsDir = join(repo, "ml", "models");
const reports = existsSync(modelsDir)
  ? readdirSync(modelsDir)
      .map((d) => join(modelsDir, d, "report.json"))
      .filter(existsSync)
      .map((p) => JSON.parse(readFileSync(p, "utf8")))
  : [];
const latest = {};
for (const r of reports) {
  if (!latest[r.feature_set] || r.trained_at > latest[r.feature_set].trained_at) {
    latest[r.feature_set] = r;
  }
}
writeFileSync(join(out, "models.json"), JSON.stringify(latest, null, 2));
const siteDir = join(repo, "db", "site");
const queries = readdirSync(siteDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((file) => {
    const [title, viewList, ...text] = readFileSync(join(siteDir, file), "utf8").trim().split("\n");
    return {
      id: file.replace(/\.sql$/, ""),
      title: title.replace("-- title: ", ""),
      views: viewList.replace(/^-- views:\s*/, "").split(", ").filter(Boolean),
      text: text.join("\n"),
    };
  });
writeFileSync(join(out, "site-queries.json"), JSON.stringify(queries, null, 2));

// --- data snapshot ---------------------------------------------------------------------------

const SCHEMA_VERSION = 1;
const SHARDS = 64; // must match lib/snapshot.ts
const SPLIT = ["videos", "video-days", "video-predictions", "video-descriptions", "channels"];

async function download({ url, sha256 }) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      const digest = createHash("sha256").update(body).digest("hex");
      if (digest !== sha256) throw new Error("checksum mismatch");
      return body;
    } catch (error) {
      if (attempt === 4) throw new Error(`could not download the snapshot: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

async function snapshotSource() {
  if (process.env.SNAPSHOT_FILE) {
    const body = readFileSync(process.env.SNAPSHOT_FILE);
    return { sha256: createHash("sha256").update(body).digest("hex"), body: async () => body };
  }
  const path = join(repo, "data", "snapshot", "manifest.json");
  if (!existsSync(path)) {
    throw new Error("no data/snapshot/manifest.json yet: run the Daily chart pull workflow, or set SNAPSHOT_FILE");
  }
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  return { sha256: manifest.sha256, body: () => download(manifest) };
}

const shardOf = (id) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % SHARDS;
};

function writeSnapshot(snapshot, dir) {
  if (snapshot.schema_version !== SCHEMA_VERSION) {
    throw new Error(`snapshot schema ${snapshot.schema_version}, this site needs ${SCHEMA_VERSION}`);
  }
  const records = (name) => {
    const { columns, rows } = snapshot.sections[name];
    return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
  };
  const save = (name, value) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(value));

  const sections = {};
  for (const name of Object.keys(snapshot.sections)) if (!SPLIT.includes(name)) sections[name] = records(name);
  const fresh = sections.freshness[0];
  save("site", {
    meta: {
      data_through: fresh.data_through,
      captured_at: new Date(fresh.latest_captured_at.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString(),
      generated_at: snapshot.generated_at,
      live_days: fresh.live_days_total,
    },
    sections,
  });
  const videos = records("videos");
  save("videos", videos);
  save("channels", records("channels"));

  // One file per group of videos, so a video page loads a small part of the details.
  const shards = Array.from({ length: SHARDS }, () => ({}));
  const extras = (id) => (shards[shardOf(id)][id] ??= { description: null, days: [], prediction: null });
  const known = new Set(videos.map((v) => v.video_id));
  for (const { video_id, ...day } of records("video-days")) if (known.has(video_id)) extras(video_id).days.push(day);
  for (const { video_id, ...p } of records("video-predictions")) if (known.has(video_id)) extras(video_id).prediction = p;
  for (const d of records("video-descriptions")) if (known.has(d.video_id)) extras(d.video_id).description = d.description;
  shards.forEach((shard, i) => save(`v-${i}`, shard));
  return { videos: videos.length, data_through: fresh.data_through };
}

const dataDir = join(out, "data");
const stamp = join(dataDir, ".source");
const source = await snapshotSource();
const key = `${SCHEMA_VERSION}:${source.sha256}`;
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== key) {
  mkdirSync(dataDir, { recursive: true });
  const done = writeSnapshot(JSON.parse(gunzipSync(await source.body())), dataDir);
  writeFileSync(stamp, key);
  console.log(`sync-data: snapshot through ${done.data_through}, ${done.videos} videos`);
}
console.log(`sync-data: ${views.length} SQL files, models: ${Object.keys(latest).join(", ") || "none"}`);
