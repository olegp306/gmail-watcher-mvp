export type LogLevel = "debug" | "info" | "warn" | "error";

const ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function parseLevel(value: string | undefined): LogLevel {
  const v = (value ?? "info").toLowerCase();
  if (v === "debug" || v === "info" || v === "warn" || v === "error") return v;
  return "info";
}

export function createLogger(level: LogLevel) {
  const min = ORDER[level];

  function should(levelName: LogLevel): boolean {
    return ORDER[levelName] >= min;
  }

  function format(prefix: string, message: string, meta?: unknown): string {
    if (meta === undefined) return `${prefix} ${message}`;
    try {
      return `${prefix} ${message} ${JSON.stringify(meta)}`;
    } catch {
      return `${prefix} ${message}`;
    }
  }

  return {
    level,
    debug(message: string, meta?: unknown) {
      if (!should("debug")) return;
      console.debug(format("[debug]", message, meta));
    },
    info(message: string, meta?: unknown) {
      if (!should("info")) return;
      console.info(format("[info]", message, meta));
    },
    warn(message: string, meta?: unknown) {
      if (!should("warn")) return;
      console.warn(format("[warn]", message, meta));
    },
    error(message: string, meta?: unknown) {
      if (!should("error")) return;
      console.error(format("[error]", message, meta));
    },
  };
}

export type Logger = ReturnType<typeof createLogger>;

export function maskSecret(value: string | undefined, visibleTail = 4): string {
  if (!value) return "(missing)";
  if (value.length <= visibleTail + 3) return "***";
  return `***${value.slice(-visibleTail)}`;
}

export { parseLevel };
