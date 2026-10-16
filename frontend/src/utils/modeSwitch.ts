export type SharedTheme = "light" | "dark";

/**
 * `false` là Dark hợp lệ. Chỉ `null` / `undefined` mới về Light.
 * Không dùng `value || true`.
 */
export function themeFromModeSwitch(modeSwitch: unknown): SharedTheme {
  const value = modeSwitch ?? true;
  return value ? "light" : "dark";
}

export function themeToModeSwitch(theme: SharedTheme): boolean {
  return theme === "light";
}

function hasModeSwitchKey(source: object): boolean {
  return "mode_switch" in source || "modeSwitch" in source;
}

/** Đọc `mode_switch` trên user hoặc body bọc `{ user }` / `{ data }`. */
export function readModeSwitch(source: unknown): unknown {
  if (!source || typeof source !== "object") return undefined;
  const record = source as Record<string, unknown>;
  if ("mode_switch" in record) return record.mode_switch;
  if ("modeSwitch" in record) return record.modeSwitch;

  if (record.user && typeof record.user === "object") {
    const fromUser = readModeSwitch(record.user);
    if (fromUser !== undefined || hasModeSwitchKey(record.user)) return fromUser;
  }

  if (record.data && typeof record.data === "object") {
    return readModeSwitch(record.data);
  }

  return undefined;
}
