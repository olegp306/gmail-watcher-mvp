import "dotenv/config";
import { getAuthClient, getMessage, listInboxUnreadMessageIds } from "./gmail.js";
import { classifyEmail } from "./classify.js";
import { hasProcessed, loadState, markProcessed, saveState } from "./state.js";
import { sendNotification } from "./notify.js";
import { Classification, ParsedEmail } from "./types.js";

function formatNotification(email: ParsedEmail, result: Classification): string {
  const parts = [
    "📩 New important email",
    "",
    `From: ${email.from || "(unknown)"}`,
    `Subject: ${email.subject || "(no subject)"}`,
    "",
    `Summary: ${result.summary}`,
    `Reason: ${result.reason}`,
    `Needs reply: ${result.needsReply ? "yes" : "no"}`,
  ];

  if (result.draftReply) {
    parts.push("", `Draft reply:\n${result.draftReply}`);
  }

  return parts.join("\n");
}

async function runOnce(): Promise<void> {
  const auth = await getAuthClient();
  const state = loadState();

  const ids = await listInboxUnreadMessageIds(auth);
  ids.sort();

  for (const id of ids) {
    if (hasProcessed(state, id)) {
      continue;
    }

    try {
      const email = await getMessage(auth, id);
      const result = classifyEmail(email);

      if (result.important) {
        await sendNotification(formatNotification(email, result));
      }

      markProcessed(state, id);
    } catch (error) {
      console.error(`Failed to process message ${id}:`, error);
    }
  }

  saveState(state);
}

async function main(): Promise<void> {
  const intervalSec = Number(process.env.GMAIL_POLL_INTERVAL_SEC ?? 120);

  console.log(`gmail-watcher started; polling every ${intervalSec} seconds`);
  await runOnce();

  setInterval(() => {
    runOnce().catch((error) => {
      console.error("runOnce error:", error);
    });
  }, intervalSec * 1000);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
