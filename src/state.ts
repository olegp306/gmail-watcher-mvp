import fs from "node:fs";
import path from "node:path";

const STATE_PATH = path.resolve("data/state.json");

type State = {
  processedMessageIds: string[];
};

export function loadState(): State {
  if (!fs.existsSync(STATE_PATH)) {
    return { processedMessageIds: [] };
  }

  return JSON.parse(fs.readFileSync(STATE_PATH, "utf-8")) as State;
}

export function saveState(state: State): void {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

export function hasProcessed(state: State, messageId: string): boolean {
  return state.processedMessageIds.includes(messageId);
}

export function markProcessed(state: State, messageId: string): void {
  state.processedMessageIds.push(messageId);

  if (state.processedMessageIds.length > 3000) {
    state.processedMessageIds = state.processedMessageIds.slice(-2000);
  }
}
