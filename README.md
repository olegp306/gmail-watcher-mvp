# Gmail Watcher MVP for OpenClaw

Minimal TypeScript service that polls Gmail, detects important emails using simple rules, and sends notifications either to:
- console log
- Telegram
- OpenClaw CLI

## 1. Requirements
- Node.js 22+
- A Google Cloud project with Gmail API enabled
- OAuth client credentials downloaded from Google Cloud Console
- OpenClaw installed if you want `NOTIFY_MODE=openclaw`

## 2. Setup

```bash
cp .env.example .env
cp credentials.json.example credentials.json
# then paste real OAuth credentials into credentials.json
npm install
npm run dev
```

On first run the script prints a Google authorization URL.
Open it in a browser, approve access, copy the auth code, and paste it back into your SSH terminal.
It will save the token into `data/token.json`.

## 3. How it works
- Polls Gmail every `GMAIL_POLL_INTERVAL_SEC`
- Reads unread inbox emails from last 2 days
- Ignores already processed message IDs stored in `data/state.json`
- Marks an email important when:
  - sender matches `VIP_SENDERS`, or
  - subject/snippet/body contains one of `KEYWORDS`
- Skips obvious `noreply` and newsletter-like emails

## 4. Environment variables
See `.env.example`.

### Notification modes
#### Log
```env
NOTIFY_MODE=log
```

#### Telegram
```env
NOTIFY_MODE=telegram
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
```

#### OpenClaw CLI
```env
NOTIFY_MODE=openclaw
OPENCLAW_NOTIFY_TARGET=...
```

This mode calls:
```bash
openclaw message send --to <target> --message "..."
```

## 5. Build and run

```bash
npm run build
npm start
```

## 6. systemd example
Create `/etc/systemd/system/gmail-watcher.service`:

```ini
[Unit]
Description=Gmail Watcher MVP
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/gmail-watcher-mvp
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable gmail-watcher
sudo systemctl start gmail-watcher
sudo systemctl status gmail-watcher
```

## 7. Recommended next step
Replace rule-based classification in `src/classify.ts` with a call to your LLM or OpenClaw so you can get:
- better importance detection
- short summaries
- suggested replies
