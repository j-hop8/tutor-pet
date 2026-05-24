from urllib.parse import urljoin, urlparse, urlunparse

import requests
from bs4 import BeautifulSoup

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
    )
}

MAX_BODY_CHARS = 8000
MIN_PARAGRAPH_CHARS = 40
JS_FALLBACK_THRESHOLD = 300


def _extract_body(soup: BeautifulSoup) -> tuple[str, str]:
    """Returns (title, body_text) from a BeautifulSoup document."""
    title = ""
    if soup.title and soup.title.string:
        title = soup.title.string.strip()
    elif soup.find("h1"):
        title = soup.find("h1").get_text(strip=True)

    for tag in soup(["script", "style", "nav", "header", "footer",
                     "aside", "figure", "iframe", "noscript"]):
        tag.decompose()

    container = soup.find("article") or soup.find("main") or soup.body
    if not container:
        return title, ""

    paragraphs = [
        p.get_text(separator=" ", strip=True)
        for p in container.find_all("p")
        if len(p.get_text(strip=True)) >= MIN_PARAGRAPH_CHARS
    ]

    body = "\n\n".join(paragraphs)
    if len(body) > MAX_BODY_CHARS:
        body = body[:MAX_BODY_CHARS] + "\n[...truncated]"

    return title, body


def _scrape_with_requests(url: str) -> tuple[str, str]:
    resp = requests.get(url, headers=HEADERS, timeout=15)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    return _extract_body(soup)


def _scrape_with_playwright(url: str) -> tuple[str, str]:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.set_extra_http_headers({"User-Agent": HEADERS["User-Agent"]})
        page.goto(url, wait_until="load", timeout=30000)
        page.wait_for_timeout(3000)
        html = page.content()
        browser.close()

    soup = BeautifulSoup(html, "html.parser")
    return _extract_body(soup)


def scrape_article(url: str) -> tuple[str, str]:
    """
    Returns (title, body_text). Tries requests first; falls back to Playwright
    for JS-rendered pages when the extracted body is too short.
    """
    try:
        title, body = _scrape_with_requests(url)
    except Exception:
        title, body = "", ""

    if len(body) < JS_FALLBACK_THRESHOLD:
        title, body = _scrape_with_playwright(url)

    if len(body) < JS_FALLBACK_THRESHOLD:
        raise ValueError(
            f"Article body too short ({len(body)} chars). "
            "The page may require login or use an unsupported rendering technique."
        )

    return title, body


def get_article_links(url: str) -> list[dict]:
    """
    Scrapes a URL and returns up to 20 article links {title, url}.
    Uses Playwright as fallback for JS-rendered homepages.
    Only returns same-domain links with link text > 20 chars.
    """
    base = f"{urlparse(url).scheme}://{urlparse(url).netloc}"

    def _extract_links(soup: BeautifulSoup) -> list[dict]:
        container = soup.find("article") or soup.find("main") or soup.body
        if not container:
            return []

        seen_urls: set[str] = set()
        links: list[dict] = []

        for a in container.find_all("a", href=True):
            text = a.get_text(strip=True)
            if len(text) < 20:
                continue

            href = urljoin(url, a["href"])
            parsed = urlparse(href)

            # Remap NHK app-internal routes to the canonical domain
            if parsed.netloc == "www3.nhk.or.jp" and parsed.path.startswith("/newsweb/"):
                parsed = parsed._replace(netloc="news.web.nhk", scheme="https")

            # Same domain only (after any remapping), strip fragment
            href_clean = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
            base_netloc = urlparse(url).netloc
            if parsed.netloc not in (base_netloc, "news.web.nhk"):
                continue
            if href_clean == url or href_clean in seen_urls:
                continue

            seen_urls.add(href_clean)
            links.append({"title": text[:120], "url": href_clean})

            if len(links) >= 20:
                break

        return links

    # Try requests first
    try:
        resp = requests.get(url, headers=HEADERS, timeout=15)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        links = _extract_links(soup)
    except Exception:
        links = []

    # Fallback to Playwright if no links found
    if not links:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.set_extra_http_headers({"User-Agent": HEADERS["User-Agent"]})
            page.goto(url, wait_until="load", timeout=30000)
            page.wait_for_timeout(3000)
            html = page.content()
            browser.close()

        soup = BeautifulSoup(html, "html.parser")
        links = _extract_links(soup)

    return links
