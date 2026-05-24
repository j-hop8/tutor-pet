#!/usr/bin/env python3
"""
Tutor Pet Vocabulary MCP Server

Tools:
  get_article_links      - discover articles from a homepage URL (uses saved default if no URL given)
  scrape_article         - scrape a single article and return its text + vocab extraction directive
  insert_vocabulary      - store Claude-extracted vocabulary items into SQLite
  list_article_groups    - show per-article progress from the database
  set_translate_language - save the target translation language preference
  set_news_url           - save the default news homepage URL
  set_max_vocab_count    - set the maximum vocabulary items Claude extracts per article
"""

import asyncio
import json

from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types

import db
import scraper

app = Server("tutor-pet-vocab")


@app.list_tools()
async def list_tools() -> list[types.Tool]:
    return [
        types.Tool(
            name="get_article_links",
            description=(
                "Scrapes a URL (homepage or section page) and returns up to 20 "
                "article links found on the page. Use this to discover individual "
                "articles before scraping them. If no URL is provided, uses the "
                "default news_url stored in Tutor Pet settings."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The homepage or section URL to scan. Omit to use the saved default URL.",
                    }
                },
                "required": [],
            },
        ),
        types.Tool(
            name="scrape_article",
            description=(
                "Scrapes a single article URL and returns its title and full body text. "
                "Automatically handles JavaScript-rendered pages using a headless browser. "
                "Returns already_imported=true if this URL is already in the database."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The direct article URL to scrape.",
                    }
                },
                "required": ["url"],
            },
        ),
        types.Tool(
            name="insert_vocabulary",
            description=(
                "Inserts vocabulary items (extracted by Claude Code from article text) "
                "into the Tutor Pet database. Returns the number of items inserted."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "The article's original URL."},
                    "title": {"type": "string", "description": "The article title."},
                    "language": {
                        "type": "string",
                        "description": "The language of the vocabulary items (e.g. 'japanese', 'english'). Defaults to active_language setting.",
                    },
                    "items": {
                        "type": "array",
                        "description": "Vocabulary items to insert.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "word": {"type": "string"},
                                "reading": {
                                    "type": ["string", "null"],
                                    "description": "Phonetic guide (hiragana/pinyin/etc.), null if not applicable.",
                                },
                                "example_sentence": {
                                    "type": "string",
                                    "description": "Verbatim sentence from the article containing the word.",
                                },
                                "translation": {
                                    "type": "string",
                                    "description": "Translation/meaning of the word or sentence.",
                                },
                            },
                            "required": ["word", "example_sentence", "translation"],
                        },
                    },
                },
                "required": ["url", "title", "items"],
            },
        ),
        types.Tool(
            name="list_article_groups",
            description=(
                "Lists all article groups in the Tutor Pet database, showing title, URL, "
                "review progress (reviewed/total), and import date. "
                "An article is complete when reviewed == total."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "date_filter": {
                        "type": "string",
                        "enum": ["today", "week", "all"],
                        "description": "Filter groups by import date. Omit or use 'all' for all time.",
                    }
                },
                "required": [],
            },
        ),
        types.Tool(
            name="set_translate_language",
            description=(
                "Sets the default translation target language stored in Tutor Pet settings. "
                "This is read when you prompt Claude to extract vocabulary. "
                "Use 'auto' to let Claude decide based on the article language."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "language": {
                        "type": "string",
                        "description": "Language name, e.g. 'English', 'Traditional Chinese', 'Japanese', or 'auto'.",
                    }
                },
                "required": ["language"],
            },
        ),
        types.Tool(
            name="set_news_url",
            description=(
                "Saves a default news website URL to Tutor Pet settings. "
                "Once set, get_article_links will use this URL automatically "
                "so you don't need to pass it each time."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The homepage or section URL to save as default, e.g. 'https://news.web.nhk.or.jp/'.",
                    }
                },
                "required": ["url"],
            },
        ),
        types.Tool(
            name="set_max_vocab_count",
            description=(
                "Sets the maximum number of vocabulary items Claude should extract per article. "
                "Claude will decide the exact count based on article richness, up to this limit. "
                "Default is 20. Accepted range: 1–50."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "max_count": {
                        "type": "integer",
                        "description": "Maximum vocabulary items per article (1–50).",
                        "minimum": 1,
                        "maximum": 50,
                    }
                },
                "required": ["max_count"],
            },
        ),
    ]


@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[types.TextContent]:
    def text(s: str) -> list[types.TextContent]:
        return [types.TextContent(type="text", text=s)]

    if name == "get_article_links":
        active_lang = db.get_setting("active_language") or "japanese"
        url = arguments.get("url") or db.get_setting(f"{active_lang}_news_url") or ""
        if not url:
            return text(
                "ERROR: No URL provided and no default news_url is saved in settings. "
                "Pass a URL or set one via set_news_url or in the Tutor Pet Settings → Import tab."
            )
        try:
            links = scraper.get_article_links(url)
        except Exception as e:
            return text(f"ERROR discovering links from {url}: {e}")

        if not links:
            return text(f"No article links found at {url}. Try passing a direct article URL instead.")

        lines = [f"Found {len(links)} article links at {url}:\n"]
        for i, link in enumerate(links, 1):
            if db.check_url_scraped_today(link["url"]):
                tag = " [already scraped today — skip]"
            elif db.check_url_exists(link["url"]):
                tag = " [already imported]"
            else:
                tag = ""
            lines.append(f"{i}. {link['title']}{tag}\n   {link['url']}")
        return text("\n".join(lines))

    elif name == "scrape_article":
        url = arguments["url"]

        if db.check_url_scraped_today(url):
            return text(
                f"already_imported=true\n"
                f"This URL was already scraped today: {url}\n"
                "Skipping to avoid duplicate data for the same date."
            )

        if db.check_url_exists(url):
            return text(
                f"already_imported=true\n"
                f"This URL has already been imported (on a previous date): {url}\n"
                "Skip it or delete the existing entries if you want to re-import."
            )

        try:
            title, body = scraper.scrape_article(url)
        except Exception as e:
            return text(f"ERROR scraping {url}: {e}")

        active_lang = db.get_setting("active_language") or "japanese"
        src_lang = db.get_setting(f"{active_lang}_source_language") or "auto"
        tgt_lang = db.get_setting(f"{active_lang}_translate_language") or "auto"
        max_vocab = int(db.get_setting(f"{active_lang}_max_vocab_count") or "20")

        src_note = (
            "Auto-detect the article language."
            if src_lang == "auto"
            else f"Article is written in: {src_lang}"
        )
        tgt_note = (
            "Let Claude decide the best translation language based on the article."
            if tgt_lang == "auto"
            else f"Translate vocabulary into: {tgt_lang}"
        )

        return text(
            f"title: {title}\n"
            f"url: {url}\n"
            f"language: {active_lang}\n"
            f"source_language: {src_lang} ({src_note})\n"
            f"translation_language: {tgt_lang} ({tgt_note})\n"
            f"max_vocab_count: {max_vocab} "
            f"(extract up to {max_vocab} vocabulary items; let article richness determine the exact count — "
            f"aim for genuinely useful words, do not pad with trivial or already-common vocabulary)\n"
            f"body_length: {len(body)} chars\n"
            f"\n---ARTICLE BODY---\n{body}"
        )

    elif name == "insert_vocabulary":
        url = arguments["url"]
        title = arguments["title"]
        raw_items = arguments.get("items", [])
        active_lang = db.get_setting("active_language") or "japanese"
        item_lang = arguments.get("language") or active_lang

        items = []
        for item in raw_items:
            word = (item.get("word") or "").strip()
            sentence = (item.get("example_sentence") or "").strip()
            if not word or not sentence:
                continue
            items.append({
                "word": word,
                "reading": item.get("reading") or None,
                "example_sentence": sentence,
                "translation": (item.get("translation") or "").strip(),
                "url": url,
                "title": title,
                "language": item_lang,
            })

        if not items:
            return text("ERROR: No valid vocabulary items provided.")

        try:
            count = db.insert_vocab_batch(items)
        except Exception as e:
            return text(f"ERROR inserting into database: {e}")

        words = ", ".join(i["word"] for i in items)
        return text(
            f"Inserted {count} vocabulary items for '{title}'.\n"
            f"Words: {words}"
        )

    elif name == "list_article_groups":
        date_filter = arguments.get("date_filter")
        if date_filter == "all":
            date_filter = None

        groups = db.get_article_groups(date_filter)
        if not groups:
            label = f" ({date_filter})" if date_filter else ""
            return text(f"No article groups found{label}.")

        lines = [f"Article Groups ({len(groups)} total):\n"]
        for g in groups:
            complete = g["reviewed"] == g["total"] and g["total"] > 0
            status = "COMPLETE" if complete else f"{g['reviewed']}/{g['total']} reviewed"
            date_str = (g["created_at"] or "")[:10]
            lines.append(
                f"[{date_str}] {g['title'] or '(untitled)'} — {status}\n"
                f"  {g['url'] or '(no url)'}"
            )
        return text("\n".join(lines))

    elif name == "set_translate_language":
        language = arguments["language"]
        active_lang = db.get_setting("active_language") or "japanese"
        db.set_setting(f"{active_lang}_translate_language", language)
        return text(f"Translation language for {active_lang} set to '{language}'.")

    elif name == "set_news_url":
        url = arguments["url"]
        active_lang = db.get_setting("active_language") or "japanese"
        db.set_setting(f"{active_lang}_news_url", url)
        return text(f"Default news URL for {active_lang} set to '{url}'.")

    elif name == "set_max_vocab_count":
        max_count = max(1, min(50, int(arguments["max_count"])))
        active_lang = db.get_setting("active_language") or "japanese"
        db.set_setting(f"{active_lang}_max_vocab_count", str(max_count))
        return text(f"Max vocabulary per article for {active_lang} set to {max_count}.")

    else:
        return text(f"Unknown tool: {name}")


async def main():
    async with stdio_server() as (read_stream, write_stream):
        await app.run(
            read_stream, write_stream, app.create_initialization_options()
        )


if __name__ == "__main__":
    asyncio.run(main())
