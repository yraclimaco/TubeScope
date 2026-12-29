import { FeedPage, type FeedParams } from "@/components/feed-page";

/**
 * Rendered per request because it reads the query string, but only from the in-memory snapshot
 * (about 10 ms). Don't make `/` static and rewrite the filters elsewhere: the client router then
 * reuses the static page for /?category=... and the filters appear to do nothing.
 */
export default async function Home({ searchParams }: { searchParams: Promise<FeedParams> }) {
  return <FeedPage params={await searchParams} />;
}
