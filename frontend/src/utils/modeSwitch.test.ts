import { describe, expect, it } from "vitest";
import { readModeSwitch, themeFromModeSwitch, themeToModeSwitch } from "./modeSwitch";

describe("themeFromModeSwitch", () => {
  it("maps true to light and false to dark", () => {
    expect(themeFromModeSwitch(true)).toBe("light");
    expect(themeFromModeSwitch(false)).toBe("dark");
  });

  it("defaults null and missing values to light", () => {
    expect(themeFromModeSwitch(null)).toBe("light");
    expect(themeFromModeSwitch(undefined)).toBe("light");
  });
});

describe("themeToModeSwitch", () => {
  it("sends true for light and false for dark", () => {
    expect(themeToModeSwitch("light")).toBe(true);
    expect(themeToModeSwitch("dark")).toBe(false);
  });
});

describe("readModeSwitch", () => {
  it("keeps false on the user and on wrapped responses", () => {
    expect(readModeSwitch({ mode_switch: false })).toBe(false);
    expect(readModeSwitch({ user: { mode_switch: false } })).toBe(false);
    expect(readModeSwitch({ data: { user: { mode_switch: false } } })).toBe(false);
  });

  it("returns null when the field is present but empty", () => {
    expect(readModeSwitch({ mode_switch: null })).toBeNull();
    expect(readModeSwitch({ data: { mode_switch: null } })).toBeNull();
  });

  it("returns undefined when the field is absent", () => {
    expect(readModeSwitch({ username: "a" })).toBeUndefined();
    expect(readModeSwitch({ user: { username: "a" } })).toBeUndefined();
  });
});
