# Tutor Pet

A vocabulary review desktop app that pops up flashcards at scheduled intervals while you work. Vocabulary is sourced from real articles you care about — scraped via a built-in MCP server that lets Claude Code extract and insert words directly into the database.

---

## Features

- **Floating vocab cards** — transparent, always-on-top cards appear at configurable intervals without interrupting your workflow
- **Active recall typing** — type the word to confirm you remembered it before dismissing
- **Article-based vocabulary** — words come from real articles with the original sentence as context
- **Practice mode** — drill all words from a single article, or let the app pick a random one
- **Multi-language** — Japanese, English, Korean, Chinese (Traditional), Spanish, French, German, Italian, Portuguese
- **Pet companion** — a pet image lives on every card; point it at a folder and it picks a random image each time
- **MCP server** — Claude Code can scrape articles, extract vocabulary with Claude, and insert everything into the database in one conversation
- **System tray** — runs quietly in the background; right-click the tray icon to show a card, open Settings, or pause

## Schedule modes

| Mode | Behavior |
|---|---|
| **Timed** | Show a card every N minutes for a set session length |
| **Nonstop** | Show the next card immediately after you dismiss the current one |

> **To pause:** simply close the VocabCard window. No new cards will appear until you re-open Settings and resume, or click **Show Card** from the tray icon.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop shell | Tauri 2 (Rust) |
| Frontend | React 18 + TypeScript + Vite |
| Styling | Tailwind CSS 3 |
| State | Zustand + TanStack Query |
| Database | SQLite (bundled via rusqlite) |
| MCP server | Node.js (MCP SDK) |

---

## Getting Started

**macOS**

1. Download the latest `.dmg` from the [Releases](../../releases) page.
2. Open the `.dmg` and drag **Tutor Pet** into your Applications folder.
3. Launch **Tutor Pet** — it will appear in your menu bar.

> **First launch on macOS:** if you see a security prompt, go to **System Settings → Privacy & Security** and click **Open Anyway**.

**Windows**

1. Download the latest `.exe` installer from the [Releases](../../releases) page.
2. Run the installer and follow the prompts.
3. Launch **Tutor Pet** — it runs in the system tray (bottom-right notification area).

> **First launch on Windows:** if Microsoft Defender SmartScreen warns about an unknown publisher, click **More info → Run anyway**.

---

## Building from Source

Requires Node.js 18+, Rust (via [rustup](https://rustup.rs)), and Tauri CLI (installed automatically with `npm install`).

```bash
npm install
npm run tauri dev    # development with hot-reload
npm run tauri build  # production .dmg / .exe
```

---

## MCP Server — Adding Vocabulary with Claude Code

Tutor Pet ships an MCP server that connects Claude Code to your local vocabulary database. Claude scrapes an article, extracts key vocabulary, and inserts everything — no extra API cost beyond your normal Claude Code usage.

### Setup

Add the server to your Claude Code MCP config (`.mcp.json` in the project root or your global config):

```json
{
  "mcpServers": {
    "tutor-pet-vocab": {
      "command": "node",
      "args": ["/path/to/tutor_pet/mcp_server/index.js"]
    }
  }
}
```

### Available tools

| Tool | Description |
|---|---|
| `get_user_languages` | List configured languages and today's import quota |
| `get_article_links` | Discover article links from a homepage or section URL |
| `scrape_article` | Scrape a single article and return its full text |
| `insert_vocabulary` | Insert Claude-extracted vocabulary into the database |
| `list_article_groups` | Show all imported articles with review progress |

### Typical workflow

1. Open Claude Code inside the project
2. Give Claude a news site URL: *"Add 5 Japanese words from this article: …"*
3. Claude calls `get_user_languages` → checks quota, then `scrape_article` → reads the page, then `insert_vocabulary` → writes words + sentences to SQLite
4. Tutor Pet picks them up on the next popup

Per-language daily article limits and translation targets are configurable in **Settings → Import**.

### Automating with a Routine Agent

Once the one-off workflow is working, you can automate it with a **routine agent** — a saved Claude Code prompt that runs on a schedule, so fresh vocabulary imports itself every day without any manual prompting.

**Set up a daily routine**

1. Open Claude Code (with the MCP config loaded).
2. Type `/schedule` and describe the task in plain English:
   > *"Every day at 9 am, import 5 Japanese words from https://www3.nhk.or.jp/news/ into Tutor Pet."*
3. Claude Code saves the routine. It runs unattended, calls the MCP tools, and writes words straight into the database.
4. Check or remove saved routines any time with `/schedule list`.

**Run a one-off headless import (no schedule)**

You can also trigger a single import from the terminal without opening the Claude Code UI:

```bash
claude -p "Import 5 Japanese words from https://www3.nhk.or.jp/news/ using the tutor-pet-vocab tools"
```

**Other agent tools**

| Tool | When to use it |
|---|---|
| `/schedule` in Claude Code | Easiest way to set up a recurring import |
| `claude -p "…"` + system cron | More control — wire it into any shell-level schedule |
| [Anthropic Agents SDK](https://docs.anthropic.com) | Build a fully custom pipeline beyond what Claude Code provides |

---

## Project Structure

```
tutor_pet/
├── src/                  # React frontend
│   ├── windows/          # VocabCard and Settings windows
│   ├── components/       # UI components (card, settings panels)
│   ├── hooks/            # useVocabCard, useAudio
│   └── store/            # Zustand settings store
├── src-tauri/            # Rust backend
│   ├── src/
│   │   ├── commands/     # Tauri commands (vocab, audio, import, pets, settings)
│   │   ├── db/           # SQLite schema and queries
│   │   └── services/     # Background scheduler
│   └── tauri.conf.json
├── mcp_server/           # Node.js MCP server
│   ├── index.js          # Tool definitions and handlers
│   ├── scraper.js        # Playwright-based article scraper
│   └── db.js             # SQLite read/write helpers
└── assets/               # Tray icon, default pet image
```

---

## License

MIT

---

---

# Tutor Pet（中文 / 繁體中文）

一款在你工作時定時彈出單字卡的桌面單字複習應用程式。單字來自你真正感興趣的文章——透過內建的 MCP 伺服器，讓 Claude Code 直接爬取文章、萃取單字並寫入資料庫。

---

## 功能特色

- **浮動單字卡** — 透明、可置頂的卡片在設定的時間間隔彈出，不打斷你的工作流程
- **主動回想打字** — 輸入單字以確認記住後才關閉卡片
- **以文章為基礎的單字** — 單字來自真實文章，附上原文例句作為語境
- **練習模式** — 針對單篇文章複習所有單字，或讓應用程式隨機選擇
- **多語言支援** — 日文、英文、韓文、繁體中文、西班牙文、法文、德文、義大利文、葡萄牙文
- **寵物夥伴** — 每張卡片上都有一隻寵物圖片；指向一個資料夾，每次隨機選取圖片
- **MCP 伺服器** — Claude Code 可在一次對話中爬取文章、用 Claude 萃取單字，並全部寫入資料庫
- **系統列常駐** — 安靜在背景執行；右鍵點選系統列圖示可顯示卡片、開啟設定或暫停

## 排程模式

| 模式 | 行為 |
|---|---|
| **定時 (Timed)** | 每隔 N 分鐘在設定的使用期間內彈出一張卡片 |
| **不停歇 (Nonstop)** | 關閉目前卡片後立即顯示下一張 |

> **暫停方式：** 直接關閉 VocabCard 視窗即可。之後不會再有新卡片彈出，直到你重新開啟設定繼續，或從系統列圖示點選 **Show Card**。

---

## 技術

| 層級 | 技術 |
|---|---|
| 桌面框架 | Tauri 2（Rust） |
| 前端 | React 18 + TypeScript + Vite |
| 樣式 | Tailwind CSS 3 |
| 狀態管理 | Zustand + TanStack Query |
| 資料庫 | SQLite（透過 rusqlite 內建） |
| MCP 伺服器 | Node.js（MCP SDK） |

---

---

## 快速開始

**macOS**

1. 從 [Releases](../../releases) 頁面下載最新的 `.dmg`。
2. 開啟 `.dmg`，將 **Tutor Pet** 拖入 Applications 資料夾。
3. 啟動 **Tutor Pet** — 它會出現在選單列中。

> **macOS 首次啟動：** 若出現安全性提示，請前往 **系統設定 → 隱私權與安全性**，點選 **仍要打開**。

**Windows**

1. 從 [Releases](../../releases) 頁面下載最新的 `.exe` 安裝程式。
2. 執行安裝程式並依照提示完成安裝。
3. 啟動 **Tutor Pet** — 它會常駐在系統列（右下角通知區）。

> **Windows 首次啟動：** 若 Microsoft Defender SmartScreen 警告發行者不明，請點選 **其他資訊 → 仍要執行**。

---

## 從原始碼建置

需要 Node.js 18+、Rust（透過 [rustup](https://rustup.rs)）及 Tauri CLI（執行 `npm install` 時自動安裝）。

```bash
npm install
npm run tauri dev    # 開發模式（熱重載）
npm run tauri build  # 建置正式版 .dmg / .exe
```

---

## MCP 伺服器 — 用 Claude Code 新增單字

Tutor Pet 附帶一個 MCP 伺服器，將 Claude Code 與你的本地單字資料庫連接起來。Claude 爬取文章、萃取關鍵單字並全部寫入——除了正常的 Claude Code 用量外，不產生額外的 API 費用。

### 設定方式

將伺服器加入 Claude Code 的 MCP 設定（專案根目錄的 `.mcp.json` 或全域設定）：

```json
{
  "mcpServers": {
    "tutor-pet-vocab": {
      "command": "node",
      "args": ["/path/to/tutor_pet/mcp_server/index.js"]
    }
  }
}
```

### 可用工具

| 工具 | 說明 |
|---|---|
| `get_user_languages` | 列出已設定的語言及今日匯入配額 |
| `get_article_links` | 從首頁或欄目頁發現文章連結 |
| `scrape_article` | 爬取單篇文章並返回全文 |
| `insert_vocabulary` | 將 Claude 萃取的單字寫入資料庫 |
| `list_article_groups` | 顯示所有已匯入文章及其複習進度 |

### 典型工作流程

1. 在專案中開啟 Claude Code
2. 給 Claude 一個新聞網站的 URL：*「從這篇文章新增 5 個日文單字：…」*
3. Claude 呼叫 `get_user_languages` 確認配額 → `scrape_article` 讀取頁面 → `insert_vocabulary` 將單字和例句寫入 SQLite
4. Tutor Pet 在下次彈出時自動讀取這些單字

每個語言的每日文章上限和翻譯目標語言可在 **設定 → 匯入** 中設定。

### 設定自動例行代理（Routine Agent）

單次工作流程確認可用後，你可以進一步設定**例行代理**——一個排定時間自動執行的 Claude Code 任務，讓新單字每天自動匯入，不需要手動提示。

**建立每日例行任務**

1. 開啟 Claude Code（確保已載入 MCP 設定）。
2. 輸入 `/schedule`，用自然語言描述任務，例如：
   > *「每天早上 9 點，從 https://www3.nhk.or.jp/news/ 匯入 5 個日文單字到 Tutor Pet。」*
3. Claude Code 儲存例行任務後會自動執行，呼叫 MCP 工具並將單字寫入資料庫。
4. 隨時用 `/schedule list` 查看或刪除已儲存的例行任務。

**一次性無介面匯入（不設排程）**

也可以直接在終端機觸發單次匯入，不需開啟 Claude Code 介面：

```bash
claude -p "使用 tutor-pet-vocab 工具，從 https://www3.nhk.or.jp/news/ 匯入 5 個日文單字"
```

**其他代理工具**

| 工具 | 適用情境 |
|---|---|
| Claude Code 的 `/schedule` | 最簡單的定期匯入設定方式 |
| `claude -p "…"` + 系統 cron | 更細緻的控制，可整合進任何 shell 排程 |
| [Anthropic Agents SDK](https://docs.anthropic.com) | 打造超越 Claude Code 的全客製化匯入流程 |

---

## 專案結構

```
tutor_pet/
├── src/                  # React 前端
│   ├── windows/          # VocabCard 和 Settings 視窗
│   ├── components/       # UI 元件（卡片、設定面板）
│   ├── hooks/            # useVocabCard、useAudio
│   └── store/            # Zustand 設定 store
├── src-tauri/            # Rust 後端
│   ├── src/
│   │   ├── commands/     # Tauri 指令（單字、音訊、匯入、寵物、設定）
│   │   ├── db/           # SQLite schema 和查詢
│   │   └── services/     # 背景排程器
│   └── tauri.conf.json
├── mcp_server/           # Node.js MCP 伺服器
│   ├── index.js          # 工具定義與處理器
│   ├── scraper.js        # 基於 Playwright 的文章爬蟲
│   └── db.js             # SQLite 讀寫輔助函式
└── assets/               # 系統列圖示、預設寵物圖片
```

---

## 授權

MIT
