import { describe, expect, it } from "vitest";
import { downloadDetail, downloadsDrawerOpen, formatBytes, overallProgress } from "./downloads-model.mjs";

const base = { id: "1", fileName: "Xcode.xip", receivedBytes: 1_200_000_000, totalBytes: 2_318_258_791 };

describe("downloads model", () => {
  it("opens for new or explicitly revealed downloads, not ordinary progress", () => {
    const first = [{ ...base, state: "progressing" }];
    const updated = [{ ...first[0], receivedBytes: 1_300_000_000 }];
    expect(downloadsDrawerOpen(false, [], first)).toBe(true);
    expect(downloadsDrawerOpen(false, first, updated)).toBe(false);
    expect(downloadsDrawerOpen(false, first, updated, base.id)).toBe(true);
    expect(downloadsDrawerOpen(false, first, updated, "missing")).toBe(false);
    expect(downloadsDrawerOpen(true, first, [])).toBe(false);
  });
  it("formats sizes in decimal units like Finder", () => {
    expect(formatBytes(892)).toBe("892 B");
    expect(formatBytes(2_318_258_791)).toBe("2.3 GB");
    expect(formatBytes(12_601)).toBe("13 KB");
  });

  it("describes each state", () => {
    expect(downloadDetail({ ...base, state: "progressing", secondsLeft: 240 })).toBe(
      "1.2 GB of 2.3 GB · 4 min left",
    );
    expect(downloadDetail({ ...base, state: "progressing", secondsLeft: null })).toBe(
      "1.2 GB of 2.3 GB",
    );
    expect(downloadDetail({ ...base, state: "paused" })).toBe("Paused · 1.2 GB of 2.3 GB");
    expect(downloadDetail({ ...base, state: "completed" })).toBe("2.3 GB");
    expect(downloadDetail({ ...base, state: "failed" })).toBe("Failed");
  });

  it("combines progress across active downloads only", () => {
    expect(
      overallProgress([
        { ...base, state: "progressing", receivedBytes: 1, totalBytes: 4 },
        { ...base, state: "paused", receivedBytes: 1, totalBytes: 4 },
        { ...base, state: "completed", receivedBytes: 10, totalBytes: 10 },
      ]),
    ).toBe(0.25);
    expect(overallProgress([{ ...base, state: "completed" }])).toBeNull();
  });
});
