import { parse } from "node-html-parser";
import { URL } from "url";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
};

const MAX_BODY_CHARS = 8000;
const MIN_PARAGRAPH_CHARS = 15;
const JS_FALLBACK_THRESHOLD = 50;

function extractContent(html) {
  const root = parse(html);

  // Remove noise
  for (const tag of root.querySelectorAll(
    "script,style,nav,header,footer,aside,figure,iframe,noscript"
  )) {
    tag.remove();
  }

  // Title
  let title = "";
  const titleEl = root.querySelector("title");
  const h1El = root.querySelector("h1");
  if (titleEl) title = titleEl.text.trim();
  else if (h1El) title = h1El.text.trim();

  // Prefer article/main container
  const container =
    root.querySelector("article") ||
    root.querySelector("main") ||
    root.querySelector("body");

  if (!container) return { title, body: "" };

  const paragraphs = container
    .querySelectorAll("p")
    .map((p) => p.text.replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= MIN_PARAGRAPH_CHARS);

  let body = paragraphs.join("\n\n");
  if (body.length > MAX_BODY_CHARS) {
    body = body.slice(0, MAX_BODY_CHARS) + "\n[...truncated]";
  }

  return { title, body };
}

async function scrapeWithFetch(url) {
  const resp = await fetch(url, { headers: HEADERS });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const html = await resp.text();
  return extractContent(html);
}

async function scrapeWithPlaywright(url) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setExtraHTTPHeaders(HEADERS);
    await page.goto(url, { waitUntil: "load", timeout: 30000 });
    await page.waitForTimeout(3000);
    const html = await page.content();
    return extractContent(html);
  } finally {
    await browser.close();
  }
}

export async function scrapeArticle(url) {
  let result = { title: "", body: "" };

  try {
    result = await scrapeWithFetch(url);
  } catch (_) {
    // fall through to playwright
  }

  if (result.body.length < JS_FALLBACK_THRESHOLD) {
    result = await scrapeWithPlaywright(url);
  }

  if (result.body.length < JS_FALLBACK_THRESHOLD) {
    throw new Error(
      `Article body too short (${result.body.length} chars). ` +
        "The page may require login or use an unsupported rendering technique."
    );
  }

  return result;
}

export async function getArticleLinks(pageUrl) {
  const base = new URL(pageUrl);

  function extractLinks(html) {
    const root = parse(html);

    // Remove noise
    for (const tag of root.querySelectorAll(
      "script,style,nav,header,footer,aside"
    )) {
      tag.remove();
    }

    const container =
      root.querySelector("article") ||
      root.querySelector("main") ||
      root.querySelector("body");

    if (!container) return [];

    const seen = new Set();
    const links = [];

    for (const a of container.querySelectorAll("a[href]")) {
      const text = a.text.replace(/\s+/g, " ").trim();
      if (text.length < 20) continue;

      let href;
      try {
        href = new URL(a.getAttribute("href"), pageUrl);
      } catch {
        continue;
      }

      // Remap NHK app-internal routes to the canonical domain
      if (href.hostname === "www3.nhk.or.jp" && href.pathname.startsWith("/newsweb/")) {
        href = new URL(`https://news.web.nhk${href.pathname}`);
      }

      // Same domain only (after any remapping), also allow news.web.nhk for NHK
      if (href.hostname !== base.hostname && href.hostname !== "news.web.nhk") continue;

      // Clean URL (no fragment)
      const clean = `${href.protocol}//${href.host}${href.pathname}`;
      if (clean === pageUrl || seen.has(clean)) continue;

      seen.add(clean);
      links.push({ title: text.slice(0, 120), url: clean });

      if (links.length >= 20) break;
    }

    return links;
  }

  // Try fetch first
  let links = [];
  try {
    const resp = await fetch(pageUrl, { headers: HEADERS });
    if (resp.ok) {
      const html = await resp.text();
      links = extractLinks(html);
    }
  } catch (_) {}

  // Playwright fallback if no links found
  if (links.length === 0) {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setExtraHTTPHeaders(HEADERS);
      await page.goto(pageUrl, { waitUntil: "load", timeout: 30000 });
      await page.waitForTimeout(3000);
      const html = await page.content();
      links = extractLinks(html);
    } finally {
      await browser.close();
    }
  }

  return links;
}
