#!/usr/bin/env node
/**
 * Tutor Pet Vocabulary MCP Server
 *
 * Tools:
 *   get_user_languages   - list languages + capacity before scraping
 *   get_article_links    - discover articles from a homepage URL
 *   scrape_article       - scrape one article and return its text
 *   insert_vocabulary    - store Claude-extracted vocabulary into SQLite
 *   list_article_groups  - show per-article progress from the database
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import {
  checkUrlExists,
  countArticlesToday,
  getArticleGroups,
  getSetting,
  getUserLanguages,
  insertVocabBatch,
} from "./db.js";
import { getArticleLinks, scrapeArticle } from "./scraper.js";

const server = new Server(
  { name: "tutor-pet-vocab", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "get_user_languages",
      description:
        "Returns all languages the user is studying, with their translation target, " +
        "today's article count vs the per-day article limit, and whether the daily limit is reached. " +
        "Call this FIRST before any scraping to check which languages still have room today. " +
        "Capacity is based ONLY on how many articles were imported today — the number of " +
        "pending/unreviewed words does NOT block importing.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "get_article_links",
      description:
        "Scrapes a URL (homepage or section page) and returns up to 20 article links found. " +
        "Use this when given a homepage URL to discover individual articles before scraping them.",
      inputSchema: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "The homepage or section URL to scan for article links.",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "scrape_article",
      description:
        "Scrapes a single article URL and returns its title and body text. " +
        "Automatically handles JavaScript-rendered pages using a headless browser. " +
        "Returns already_imported=true if this URL is already in the database.",
      inputSchema: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "The direct article URL to scrape.",
          },
          language_id: {
            type: "string",
            description:
              "The language id (e.g. 'japanese', 'english') this article is for. " +
              "Used to look up the correct translation target. Defaults to active_language if omitted.",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "insert_vocabulary",
      description:
        "Inserts vocabulary items (extracted by Claude Code from the article text) " +
        "into the Tutor Pet database. Returns the number of items inserted.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string", description: "The article's original URL." },
          title: { type: "string", description: "The article title." },
          language_id: {
            type: "string",
            description:
              "The language id (e.g. 'japanese', 'english') to tag this vocabulary under. " +
              "Defaults to active_language if omitted.",
          },
          items: {
            type: "array",
            description: "Vocabulary items to insert.",
            items: {
              type: "object",
              properties: {
                word: { type: "string" },
                reading: {
                  type: ["string", "null"],
                  description:
                    "Phonetic guide for the word. Use the format appropriate for the language:\n" +
                    "  - japanese: hiragana (e.g. 'けいざい')\n" +
                    "  - chinese_traditional: Bopomofo (e.g. 'ㄐㄧㄥ ㄐㄧˋ')\n" +
                    "  - korean: Revised Romanization (e.g. 'gyeongje')\n" +
                    "  - english / french / italian / spanish / german / portuguese: IPA in /slashes/ (e.g. '/ˈwɔːtər/')\n" +
                    "  - null if genuinely not helpful (e.g. the word is already fully phonetic).",
                },
                example_sentence: {
                  type: "string",
                  description:
                    "Verbatim sentence from the article containing the word.",
                },
                translation: {
                  type: "string",
                  description: "Translation or meaning of the word.",
                },
                sentence_translation: {
                  type: ["string", "null"],
                  description: "Translation of the full example sentence.",
                },
              },
              required: ["word", "example_sentence", "translation"],
            },
          },
        },
        required: ["url", "title", "items"],
      },
    },
    {
      name: "list_article_groups",
      description:
        "Lists all article groups in the Tutor Pet database with progress (reviewed/total) " +
        "and import date. An article is complete when reviewed == total.",
      inputSchema: {
        type: "object",
        properties: {
          date_filter: {
            type: "string",
            enum: ["today", "week", "all"],
            description:
              "Filter groups by import date. Omit or 'all' for everything.",
          },
        },
        required: [],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  function ok(text) {
    return { content: [{ type: "text", text: String(text) }] };
  }
  function err(text) {
    return { content: [{ type: "text", text: String(text) }], isError: true };
  }

  if (name === "get_user_languages") {
    try {
      const langs = getUserLanguages();
      if (langs.length === 0) {
        return ok("No languages configured. Set up languages in the Tutor Pet app first.");
      }
      const lines = [`User Languages (${langs.length}):\n`];
      for (const l of langs) {
        const status = l.capacity_reached
          ? `FULL (${l.articles_today}/${l.max_articles_per_day} articles imported today — daily limit reached)`
          : `${l.articles_today}/${l.max_articles_per_day} articles today — room for ${l.remaining} more today`;
        lines.push(
          `${l.flag} ${l.label} (id: ${l.id})\n` +
          `  translate_into: ${l.translate_language}\n` +
          `  capacity: ${status}\n` +
          `  (${l.pending_count} words pending review — informational only, does NOT block importing)`
        );
      }
      const allFull = langs.every((l) => l.capacity_reached);
      if (allFull) {
        lines.push("\nAll languages have reached today's article limit. No scraping needed — try again tomorrow or raise the limit in Settings → Import.");
      }
      return ok(lines.join("\n"));
    } catch (e) {
      return err(`ERROR reading user languages: ${e.message}`);
    }
  }

  if (name === "get_article_links") {
    const { url } = args;
    try {
      const links = await getArticleLinks(url);
      if (links.length === 0) {
        return ok(
          `No article links found at ${url}. Try passing a direct article URL instead.`
        );
      }
      const lang = getSetting("active_language") ?? "japanese";
      const maxPerDay = parseInt(
        getSetting(`${lang}_max_articles_per_day`) ?? "5",
        10
      );
      const articlesToday = countArticlesToday(lang);
      const remaining = Math.max(0, maxPerDay - articlesToday);
      const lines = [
        `Found ${links.length} article links at ${url}.`,
        `Daily quota for ${lang}: ${articlesToday}/${maxPerDay} imported today — ` +
          `import up to ${remaining} more new article(s) now (ignore the pending-word backlog).\n`,
      ];
      links.forEach((link, i) => {
        const already = checkUrlExists(link.url) ? " [already imported]" : "";
        lines.push(`${i + 1}. ${link.title}${already}\n   ${link.url}`);
      });
      return ok(lines.join("\n"));
    } catch (e) {
      return err(`ERROR discovering links from ${url}: ${e.message}`);
    }
  }

  if (name === "scrape_article") {
    const { url, language_id } = args;

    const lang = language_id ?? getSetting("active_language") ?? "japanese";
    const maxPerDay = parseInt(
      getSetting(`${lang}_max_articles_per_day`) ?? "5",
      10
    );
    const articlesToday = countArticlesToday(lang);
    if (articlesToday >= maxPerDay) {
      return ok(
        `daily_limit_reached=true\n` +
          `Daily article limit reached for ${lang}: ` +
          `${articlesToday}/${maxPerDay} articles already imported today. ` +
          "Stop importing for this language — try again tomorrow or raise the limit in Settings → Import."
      );
    }

    if (checkUrlExists(url)) {
      return ok(
        `already_imported=true\n` +
          `This URL has already been imported: ${url}\n` +
          "Skip it or delete the existing entries to re-import."
      );
    }

    try {
      const { title, body } = await scrapeArticle(url);

      const translateLang =
        getSetting(`${lang}_translate_language`) ?? "auto";
      const langNote =
        translateLang === "auto"
          ? "Let Claude decide the best translation language based on the article."
          : `Translate vocabulary into: ${translateLang}`;

      return ok(
        `title: ${title}\n` +
          `url: ${url}\n` +
          `language_id: ${lang}\n` +
          `translation_language: ${translateLang} (${langNote})\n` +
          `body_length: ${body.length} chars\n` +
          `\n---ARTICLE BODY---\n${body}`
      );
    } catch (e) {
      return err(`ERROR scraping ${url}: ${e.message}`);
    }
  }

  if (name === "insert_vocabulary") {
    const { url, title, language_id, items: rawItems = [] } = args;

    const items = rawItems
      .map((item) => ({
        word: (item.word ?? "").trim(),
        reading: item.reading ?? null,
        example_sentence: (item.example_sentence ?? "").trim(),
        translation: (item.translation ?? "").trim(),
        sentence_translation: item.sentence_translation ?? null,
        url,
        title,
      }))
      .filter((item) => item.word && item.example_sentence);

    if (items.length === 0) {
      return err("No valid vocabulary items provided.");
    }

    try {
      const count = insertVocabBatch(items, language_id ?? null);
      const words = items.map((i) => i.word).join(", ");
      const langTag = language_id ? ` [${language_id}]` : "";
      return ok(`Inserted ${count} vocabulary items for '${title}'${langTag}.\nWords: ${words}`);
    } catch (e) {
      return err(`ERROR inserting into database: ${e.message}`);
    }
  }

  if (name === "list_article_groups") {
    const dateFilter =
      args.date_filter === "all" ? null : args.date_filter ?? null;
    const groups = getArticleGroups(dateFilter);

    if (groups.length === 0) {
      const label = dateFilter ? ` (${dateFilter})` : "";
      return ok(`No article groups found${label}.`);
    }

    const lines = [`Article Groups (${groups.length} total):\n`];
    for (const g of groups) {
      const complete = g.reviewed === g.total && g.total > 0;
      const status = complete ? "COMPLETE" : `${g.reviewed}/${g.total} reviewed`;
      const date = (g.created_at ?? "").slice(0, 10);
      lines.push(
        `[${date}] ${g.title ?? "(untitled)"} — ${status}\n  ${g.url ?? "(no url)"}`
      );
    }
    return ok(lines.join("\n"));
  }

  return err(`Unknown tool: ${name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);
