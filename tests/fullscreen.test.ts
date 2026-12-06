import { describe, expect, it, vi } from "vitest";
import { fullscreenSupported, isFullscreen, toggleFullscreen } from "../src/web/fullscreen";

const fakeDoc = (o: Record<string, unknown>) => o as unknown as Document;

describe("browser full screen", () => {
  it("uses the standard API and falls back to the webkit one (older iPad Safari)", async () => {
    const std = vi.fn(async () => {});
    const d1 = fakeDoc({ fullscreenEnabled: true, fullscreenElement: null, documentElement: { requestFullscreen: std } });
    expect(fullscreenSupported(d1)).toBe(true);
    await toggleFullscreen(d1);
    expect(std).toHaveBeenCalled();

    const wk = vi.fn();
    const d2 = fakeDoc({ webkitFullscreenEnabled: true, webkitFullscreenElement: null, documentElement: { webkitRequestFullscreen: wk } });
    expect(fullscreenSupported(d2)).toBe(true);
    await toggleFullscreen(d2);
    expect(wk).toHaveBeenCalled();
  });

  it("leaves full screen when already in it", async () => {
    const exit = vi.fn(async () => {});
    const d = fakeDoc({ fullscreenEnabled: true, fullscreenElement: {}, exitFullscreen: exit, documentElement: {} });
    expect(isFullscreen(d)).toBe(true);
    await toggleFullscreen(d);
    expect(exit).toHaveBeenCalled();
  });

  it("reports no support where the browser has none (iPhone Safari)", () => {
    expect(fullscreenSupported(fakeDoc({ documentElement: {} }))).toBe(false);
  });
});
