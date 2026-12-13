import type { MetadataRoute } from "next";

const site = process.env.NEXT_PUBLIC_SITE_URL || "https://openagentswarms.com";

/**
 * Everything is for people and search but what isn't a page, or multiplies without end: the index's JSON API (/v1)
 * and the site's own routes behind its pages (/api), and a repository at each of its commits, every file of it, and
 * each commit's own page, which cost the index a read apiece and say what the head's pages and a task's change review
 * say. The head's code views, a declaration's page and a file's life card stay open: the longer rule wins, as RFC 9309
 * and the major crawlers read them, and the code pages a crawler can't fetch are noindex as well, in case one is linked
 * from elsewhere.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/s/*/code/*/head", "/s/*/code/*/decl/", "/s/*/code/*/life-card/"],
      disallow: ["/v1/", "/api/", "/s/*/code/*/"],
    },
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
