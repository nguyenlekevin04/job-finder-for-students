import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FILTERS } from "./filters";
import { rememberInterests, storedInterests, withInterests } from "./interests";
import { setPref } from "./prefs";

describe("interests", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {}); // no localStorage: prefs fall back to memory
    rememberInterests([]);
  });

  it("opens a plain board with the stored interests", () => {
    rememberInterests(["media", "software"]);
    expect(withInterests(DEFAULT_FILTERS, "").fields).toEqual(["software", "media"]);
  });

  it("shows a shared link exactly as sent", () => {
    rememberInterests(["media"]);
    expect(withInterests({ ...DEFAULT_FILTERS, fields: ["ai"] }, "field=ai").fields).toEqual(["ai"]);
    expect(withInterests(DEFAULT_FILTERS, "job=abc").fields).toEqual([]);
  });

  it("forgets cleared interests and ignores unknown values", () => {
    rememberInterests(["media"]);
    rememberInterests([]);
    expect(storedInterests()).toEqual([]);
    setPref("dsj:interests:v1", "cooking,data");
    expect(storedInterests()).toEqual(["data"]);
  });
});
