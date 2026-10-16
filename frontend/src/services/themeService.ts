import supplierAuthClient from "./supplierAuthClient";
import { getSupplierAccessToken } from "@/utils/authTokenStorage";
import { useUIStore } from "@/store/uiStore";
import {
  readModeSwitch,
  themeFromModeSwitch,
  themeToModeSwitch,
  type SharedTheme,
} from "@/utils/modeSwitch";

/** Tăng khi user đổi theme, để response cũ không ghi đè thao tác mới hơn. */
let revision = 0;
let writeDepth = 0;

export function currentThemeRevision(): number {
  return revision;
}

/**
 * Áp theme từ user server. Bỏ qua nếu user đã đổi theme sau lúc bắt đầu request,
 * hoặc đang có PATCH chưa xong.
 * Thiếu field hoặc `null` → Light. `false` → Dark.
 */
export function applyServerUserTheme(user: unknown, revisionAtFetch: number) {
  if (writeDepth > 0 || revisionAtFetch !== revision) return;
  useUIStore.getState().setTheme(themeFromModeSwitch(readModeSwitch(user)));
}

export async function saveTheme(
  theme: SharedTheme,
): Promise<"applied" | "stale"> {
  const previous = useUIStore.getState().theme ?? "light";
  revision += 1;
  const mine = revision;
  writeDepth += 1;
  useUIStore.getState().setTheme(theme);

  try {
    const token = getSupplierAccessToken();
    if (!token) {
      throw new Error("Phiên đăng nhập đã hết hạn");
    }
    const res = await supplierAuthClient.patch(
      "/api/auth/mode-switch",
      { mode_switch: themeToModeSwitch(theme) },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (mine !== revision) return "stale";
    const raw = readModeSwitch(res.data);
    useUIStore
      .getState()
      .setTheme(raw === undefined ? theme : themeFromModeSwitch(raw));
    return "applied";
  } catch (error) {
    if (mine !== revision) return "stale";
    const rollback =
      previous === "dark" || previous === "auto" || previous === "light"
        ? previous
        : "light";
    useUIStore.getState().setTheme(rollback);
    throw error;
  } finally {
    writeDepth -= 1;
    if (mine === revision) revision += 1;
  }
}
