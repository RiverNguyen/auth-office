import { beforeEach, describe, expect, it, vi } from "vitest";

const themeState = { theme: "light" as "light" | "dark" | "auto" };

vi.mock("@/store/uiStore", () => ({
  useUIStore: {
    getState: () => ({
      get theme() {
        return themeState.theme;
      },
      setTheme: (theme: "light" | "dark" | "auto") => {
        themeState.theme = theme;
      },
    }),
  },
}));

vi.mock("@/utils/authTokenStorage", () => ({
  getSupplierAccessToken: () => "token",
}));

vi.mock("./supplierAuthClient", () => ({
  default: { patch: vi.fn() },
}));

import supplierAuthClient from "./supplierAuthClient";
import {
  applyServerUserTheme,
  currentThemeRevision,
  saveTheme,
} from "./themeService";

const patch = vi.mocked(supplierAuthClient.patch);

beforeEach(() => {
  themeState.theme = "light";
  patch.mockReset();
});

describe("saveTheme", () => {
  it("patches false for dark and keeps the server value", async () => {
    patch.mockResolvedValue({ data: { user: { mode_switch: false } } });
    await expect(saveTheme("dark")).resolves.toBe("applied");
    expect(patch).toHaveBeenCalledWith(
      "/api/auth/mode-switch",
      { mode_switch: false },
      { headers: { Authorization: "Bearer token" } },
    );
    expect(themeState.theme).toBe("dark");
  });

  it("rolls back when the patch fails", async () => {
    patch.mockRejectedValue(new Error("fail"));
    await expect(saveTheme("dark")).rejects.toThrow("fail");
    expect(themeState.theme).toBe("light");
  });

  it("does not let an older read overwrite the latest toggle", async () => {
    let release: (value: { data: { mode_switch: boolean } }) => void = () => {};
    patch.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const pending = saveTheme("dark");
    const revisionDuringWrite = currentThemeRevision();
    applyServerUserTheme({ mode_switch: true }, revisionDuringWrite);
    expect(themeState.theme).toBe("dark");

    release({ data: { mode_switch: false } });
    await pending;
    applyServerUserTheme({ mode_switch: true }, revisionDuringWrite);
    expect(themeState.theme).toBe("dark");
  });
});
