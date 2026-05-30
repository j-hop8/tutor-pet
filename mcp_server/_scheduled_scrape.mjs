#!/usr/bin/env node
/**
 * Scheduled scrape helper — outputs JSON for each article to be processed.
 * Usage: node _scheduled_scrape.mjs
 *
 * Exits with code 0 on success, 1 on fatal error.
 * Prints a JSON array to stdout: [{ lang, title, url, body, translateLang }]
 */

import { getUserLanguages, getSetting, checkUrlExists } from "./db.js";
import { getArticleLinks, scrapeArticle } from "./scraper.js";

const MAX_ARTICLES_PER_RUN_PER_LANG = 3; // cap per scheduled run

async function main() {
  const langs = getUserLanguages();
  if (langs.length === 0) {
    console.error("No languages configured.");
    process.exit(0);
  }

  const results = [];

  for (const lang of langs) {
    if (lang.capacity_reached) {
      console.error(`[${lang.id}] Daily limit reached (${lang.articles_today}/${lang.max_articles_per_day}), skipping.`);
      continue;
    }

    const newsUrl = getSetting(`${lang.id}_news_url`);
    if (!newsUrl) {
      console.error(`[${lang.id}] No news_url configured, skipping.`);
      continue;
    }

    const translateLang = getSetting(`${lang.id}_translate_language`) ?? "auto";
    const cap = Math.min(lang.remaining, MAX_ARTICLES_PER_RUN_PER_LANG);

    console.error(`[${lang.id}] Fetching article links from ${newsUrl} (can import ${cap} more today)...`);

    let links;
    try {
      links = await getArticleLinks(newsUrl);
    } catch (e) {
      console.error(`[${lang.id}] ERROR getting links: ${e.message}`);
      continue;
    }

    console.error(`[${lang.id}] Found ${links.length} links.`);

    let imported = 0;
    for (const link of links) {
      if (imported >= cap) break;

      if (checkUrlExists(link.url)) {
        console.error(`[${lang.id}] Skip (already imported): ${link.url}`);
        continue;
      }

      console.error(`[${lang.id}] Scraping: ${link.url}`);
      try {
        const { title, body } = await scrapeArticle(link.url);
        results.push({ lang: lang.id, title, url: link.url, body, translateLang });
        imported++;
        console.error(`[${lang.id}] Scraped "${title}" (${body.length} chars)`);
      } catch (e) {
        console.error(`[${lang.id}] ERROR scraping ${link.url}: ${e.message}`);
      }
    }

    console.error(`[${lang.id}] Done. ${imported} new articles scraped.`);
  }

  process.stdout.write(JSON.stringify(results, null, 2));
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
