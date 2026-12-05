// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { WIFI_EVERY, useSlideshow } from "@modules/tv-stage/useSlideshow";

const wallOf = (ids: string[]) =>
  ({ photos: ids.map((id) => ({ id })), loading: false }) as unknown as PhotoWall;

describe("useSlideshow with the guest Wi-Fi picture", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows the Wi-Fi picture alone while there are no photos", () => {
    const { result } = renderHook(() => useSlideshow(wallOf([]), true, true));
    expect(result.current.wifi).toBe(true);
    const without = renderHook(() => useSlideshow(wallOf([]), true, false));
    expect(without.result.current.wifi).toBe(false);
  });

  it("gives the Wi-Fi picture one turn in every few, then goes on with the photos", () => {
    const wall = wallOf(["a", "b", "c", "d", "e"]);
    const { result } = renderHook(() => useSlideshow(wall, false, true));
    const seen: string[] = [];
    for (let i = 0; i < WIFI_EVERY * 2; i += 1) {
      act(() => result.current.next());
      seen.push(result.current.wifi ? "wifi" : result.current.current!.id);
    }
    expect(seen.filter((s) => s === "wifi")).toHaveLength(2);
    expect(seen[WIFI_EVERY - 1]).toBe("wifi");
    // The photo after the Wi-Fi turn is the next one, not a repeat.
    expect(seen[WIFI_EVERY]).not.toBe(seen[WIFI_EVERY - 2]);
  });

  it("turns between one photo and the Wi-Fi picture by itself", () => {
    const { result } = renderHook(() => useSlideshow(wallOf(["a"]), true, true));
    let wifiShown = false;
    for (let i = 0; i < WIFI_EVERY; i += 1) {
      act(() => vi.advanceTimersByTime(5000));
      wifiShown ||= result.current.wifi;
    }
    expect(wifiShown).toBe(true);
  });
});
