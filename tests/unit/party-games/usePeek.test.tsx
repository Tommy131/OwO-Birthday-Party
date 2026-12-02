// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PEEK_AUTO_HIDE_MS, usePeek } from "@modules/party-games/components/usePeek";

const key = (k: string, repeat = false) =>
  ({ key: k, repeat, preventDefault: () => undefined }) as never;

describe("usePeek", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows only while a pointer holds the card and is never announced", () => {
    const onReveal = vi.fn();
    const { result } = renderHook(() => usePeek(onReveal));
    act(() => result.current.handlers.onPointerDown());
    expect(result.current.held).toBe(true);
    expect(result.current.announce).toBe(false);
    expect(onReveal).toHaveBeenCalledTimes(1);
    act(() => result.current.handlers.onPointerUp());
    expect(result.current.held).toBe(false);
  });

  it("toggles with Enter or Space, announces, and hides itself", () => {
    const { result } = renderHook(() => usePeek());
    act(() => result.current.handlers.onKeyDown(key("Enter")));
    expect(result.current.held).toBe(true);
    expect(result.current.announce).toBe(true);
    act(() => vi.advanceTimersByTime(PEEK_AUTO_HIDE_MS + 10));
    expect(result.current.held).toBe(false);
    expect(result.current.announce).toBe(false);
  });

  it("ignores key repeat and other keys, and a second press hides it", () => {
    const { result } = renderHook(() => usePeek());
    act(() => result.current.handlers.onKeyDown(key("a")));
    expect(result.current.held).toBe(false);
    act(() => result.current.handlers.onKeyDown(key(" ")));
    act(() => result.current.handlers.onKeyDown(key(" ", true)));
    expect(result.current.held).toBe(true);
    act(() => result.current.handlers.onKeyDown(key(" ")));
    expect(result.current.held).toBe(false);
  });

  it("treats a click without pointer position as a screen-reader activation", () => {
    const { result } = renderHook(() => usePeek());
    act(() => result.current.handlers.onClick({ detail: 1 } as never));
    expect(result.current.held).toBe(false);
    act(() => result.current.handlers.onClick({ detail: 0 } as never));
    expect(result.current.held).toBe(true);
  });

  it("hides on blur", () => {
    const { result } = renderHook(() => usePeek());
    act(() => result.current.handlers.onKeyDown(key("Enter")));
    act(() => result.current.handlers.onBlur());
    expect(result.current.held).toBe(false);
  });
});
