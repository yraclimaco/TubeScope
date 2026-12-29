import type { MetadataRoute } from "next";

/** Let search engines index the main pages, not every filter combination and video. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/videos/", "/*?"] } };
}
