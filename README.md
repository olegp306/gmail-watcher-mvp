# Gmail Watcher — AI inbox assistant

TypeScript service that polls Gmail, classifies messages with **heuristics + optional LLM**, and notifies via **log**, **Telegram** (with inline actions and bot commands), or **OpenClaw**.

## Features

- Gmail polling (unread inbox, last 2 days) with durable `data/state.json`
- Heuristic classification: VIP senders, keywords, category patterns (invoice, legal, HR, interview, newsletter, system, …)
- Optional OpenAI-compatible LLM for summary, importance, category, and draft reply (JSON-only responses)
- Hybrid merge: bulk/system/newsletter emails prefer heuristics; LLM refines normal mail
- Telegram: rich notifications + **inline buttons** (reply preview, ignore, archive, mark read, refresh summary)
- Telegram **commands**: watcher (`/help`, `/summary_today`, `/last_email`, …) plus **inbox assistant** (`/read_last`, `/from`, `/thread`, `/search`, `/reply_last_context`, `/reply_from`, and free-text intents)
- Gmail actions: mark read, archive (requires `gmail.modify` scope)
- Structured logging with levels; health fields for `/status`
- Graceful shutdown on `SIGINT` / `SIGTERM` (systemd-friendly)
- Extension types for future Gmail **draft** creation (`src/actions/gmailDraft.ts`)

## Requirements

- Node.js 22+
- Google Cloud project with **Gmail API** enabled
- OAuth client (`credentials.json`)
- For Telegram: bot token + your chat id
- For LLM: OpenAI-compatible endpoint with `/v1/chat/completions`
- For OpenClaw: `openclaw` CLI on `PATH`

## Quick setup

```bash
cp .env.example .env
cp credentials.json.example credentials.json
# Paste OAuth client JSON into credentials.json
npm install
npm run dev
```

First run without `data/token.json` opens the Google consent URL. Complete OAuth once; token is saved to `data/token.json`.

**Scope note:** This version requests `https://www.googleapis.com/auth/gmail.modify` (read + archive/mark read). If you had an older readonly token, delete `data/token.json` and re-authorize.

## Environment variables

| Variable | Description |
|----------|-------------|
| `GMAIL_POLL_INTERVAL_SEC` | Poll interval (seconds, min 10) |
| `VIP_SENDERS` | Comma-separated substrings (lowercased match) |
| `KEYWORDS` | Comma-separated substrings |
| `IMPORTANT_CATEGORIES` | Comma-separated categories that boost importance (default: `invoice,legal,hr,interview`) |
| `SUMMARY_MAX_EMAILS` | Cap for `/summary_today` (1–50) |
| `STATE_RECENT_IMPORTANT_CAP` | Max stored important snapshots (10–200) |
| `APP_TIMEZONE` | IANA timezone for “today” commands (empty = host default) |
| `NOTIFY_MODE` | `log` \| `telegram` \| `openclaw` |
| `TELEGRAM_BOT_TOKEN` | Required if `telegram` |
| `TELEGRAM_CHAT_ID` | Required if `telegram` |
| `OPENCLAW_NOTIFY_TARGET` | Required if `openclaw` |
| `LLM_ENABLED` | `true` / `false` |
| `LLM_BASE_URL` | OpenAI-compatible base (no trailing slash), required if LLM on |
| `LLM_API_KEY` | API key, required if LLM on |
| `LLM_MODEL` | Model name |
| `LLM_TIMEOUT_MS` | Request timeout (ms, min 1000) |
| `LOG_LEVEL` | `debug` \| `info` \| `warn` \| `error` |
| `REPLY_CONTEXT_MAX_TURNS` | Turns in reply context (4–12, default 6) |
| `HISTORY_BODY_MAX_CHARS` | Truncate body text in history/context (200–4000) |
| `TELEGRAM_LIST_DEFAULT_LIMIT` | Default list size for `/read_last` (1–20) |

### Example `.env`

```env
NOTIFY_MODE=telegram
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_chat_id
GMAIL_POLL_INTERVAL_SEC=120
LLM_ENABLED=true
LLM_BASE_URL=https://api.openai.com
LLM_API_KEY=sk-...
LLM_MODEL=gpt-4o-mini
LOG_LEVEL=info
IMPORTANT_CATEGORIES=invoice,legal,hr,interview
APP_TIMEZONE=Europe/Berlin
REPLY_CONTEXT_MAX_TURNS=6
HISTORY_BODY_MAX_CHARS=800
TELEGRAM_LIST_DEFAULT_LIMIT=5
```

## Gmail OAuth

1. Enable Gmail API in Google Cloud Console.
2. Create OAuth client (Desktop or Web) and download JSON → `credentials.json`.
3. Run the app once; open the printed URL; paste the code if prompted.

## Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather), get `TELEGRAM_BOT_TOKEN`.
2. Start a chat with your bot; get your numeric `TELEGRAM_CHAT_ID` (e.g. via `@userinfobot` or `getUpdates`).
3. Set `NOTIFY_MODE=telegram`.

### Inline buttons (on important emails)

| Button | Behavior |
|--------|----------|
| Reply | Sends the stored draft reply text to the chat |
| Ignore | Acknowledges only |
| Archive | Removes `INBOX` label (archive) |
| Mark read | Removes `UNREAD` |
| Refresh summary | Re-fetches the message, re-runs LLM/heuristic, sends a new notification |

Callback payloads are `action:messageId` (compact). Malformed callbacks are ignored and logged.

### Commands (watcher)

| Command | Description |
|---------|-------------|
| `/help` | Lists commands (watcher + inbox assistant) |
| `/summary_today` | Short summaries of important mail for today |
| `/last_email` | Last important email snapshot |
| `/reply_last` | Heuristic draft for last important email |
| `/important_today` | List important emails today |
| `/status` | Watcher health, poll times, LLM on/off, notify mode |

### Inbox assistant (read + search + contextual reply)

Slash commands:

| Command | Example |
|---------|---------|
| `/read_last` | `/read_last 5` — recent inbox messages (default count from `TELEGRAM_LIST_DEFAULT_LIMIT`); `/read_last 5 unread` |
| `/from` | `/from alice@example.com 3` — messages involving that address |
| `/thread` | `/thread recruiter@company.com` — full thread (latest match) |
| `/search` | `/search invoice` — Gmail search query |
| `/reply_last_context` | AI draft using **thread history + contact history** (needs `LLM_ENABLED=true` for full draft) |
| `/reply_from` | `/reply_from alice@example.com` — latest message with that contact, then contextual draft |

You can also send **plain English** (e.g. “read my last 5 emails”, “show 3 unread”, “search invoice”, “reply from bob@x.com”). If parsing fails, the bot sends short examples.

**Contextual reply** loads the target message, prefers messages in the same **thread**, then fills gaps with **inbox + sent** messages involving the same contact. The LLM returns JSON: `draftReply`, `tone`, `reasoningSummary`, `needsHumanReview`. If the LLM is off or fails, you still see the history preview and a clear note.

### Inline buttons (contextual reply preview)

| Button | Behavior |
|--------|----------|
| Regenerate | Regenerates contextual draft (same `messageId`) |
| More context | Deeper/wider history preview (no automatic LLM regeneration) |
| Mark read / Archive | Same as for important notifications |

Only updates from `TELEGRAM_CHAT_ID` are handled.

## LLM setup

- Compatible with any API that mirrors OpenAI **Chat Completions** (`POST /v1/chat/completions`).
- The model must return **strict JSON** (no markdown fences) with keys: `important`, `needsReply`, `category`, `summary`, `reason`, `confidence`, `draftReply`.
- If the LLM fails or is disabled, **heuristic classification still runs** and notifications still go out.

## Development

```bash
npm run dev
```

## Production

```bash
npm run build
npm start
```

Ensure `data/token.json` exists on the server (copy after OAuth, or run OAuth once with TTY). For systemd, prefer non-interactive startup: missing token should be resolved by provisioning `data/token.json` beforehand.

### systemd example

`/etc/systemd/system/gmail-watcher.service`:

```ini
[Unit]
Description=Gmail Watcher
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/gmail-watcher-mvp
Environment=NODE_ENV=production
EnvironmentFile=/opt/gmail-watcher-mvp/.env
ExecStart=/usr/bin/node /opt/gmail-watcher-mvp/dist/index.js
Restart=always
RestartSec=5
KillSignal=SIGTERM

[Install]
WantedBy=multi-user.target
```

Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now gmail-watcher
sudo systemctl status gmail-watcher
```

## Troubleshooting

- **403 / insufficientPermissions after upgrade:** Delete `data/token.json` and re-auth (new `gmail.modify` scope).
- **Telegram bot not responding:** Check `TELEGRAM_CHAT_ID`, ensure you messaged the bot, and only one process uses `getUpdates` for that token.
- **LLM errors:** Check `LOG_LEVEL=debug`, verify `LLM_BASE_URL` and model; heuristics still apply if LLM fails.
- **Duplicate notifications:** Processed IDs in `state.json` prevent re-notify; “Refresh summary” intentionally sends an extra message.

## Project layout

- `src/config.ts` — env loading and validation
- `src/logger.ts` — log levels
- `src/gmail.ts` — OAuth, normalized messages, search, threads, contact history, archive/mark read
- `src/context/history.ts` — reply context (thread-first, then inbox+sent by contact)
- `src/classify.ts` — heuristics + LLM hybrid
- `src/llm.ts` — classification + contextual reply JSON
- `src/state.ts` — persisted state
- `src/notify/` — Telegram, formatting, OpenClaw
- `src/bot/` — polling, router, intents, commands, callbacks, context actions
- `src/actions/` — Gmail actions (+ draft types for later)

## Testing the full flow

1. `NOTIFY_MODE=telegram` with valid bot + chat.
2. Send yourself a test mail matching `KEYWORDS` or `VIP_SENDERS`.
3. Confirm Telegram message + buttons; try **Mark read** / **Archive**.
4. Enable `LLM_ENABLED=true` and verify summaries change vs heuristic-only.
5. Run `/status` and `/last_email` after an important message is detected.
6. Try `/read_last 5`, `/from your@address 3`, `/reply_last_context` (with `LLM_ENABLED=true`).
