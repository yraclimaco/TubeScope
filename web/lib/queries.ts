import queries from "@/generated/site-queries.json";

/**
 * The SQL behind each number, for the "SQL" buttons and the SQL lab. These are the exact files
 * (db/site) that `tubescope snapshot` runs to build the data this site shows.
 */
export interface SiteQuery {
  id: string;
  title: string;
  views: string[]; // analytics views it reads, for links into the SQL lab
  text: string;
}

export const ALL_QUERIES: SiteQuery[] = queries;

export function siteQuery(id: string): SiteQuery {
  const found = ALL_QUERIES.find((q) => q.id === id);
  if (!found) throw new Error(`no query db/site/${id}.sql`);
  return found;
}
