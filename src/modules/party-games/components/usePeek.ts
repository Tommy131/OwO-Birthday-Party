import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

/** A keyboard or screen-reader reveal hides itself, so a secret never stays on screen. */
export const PEEK_AUTO_HIDE_MS = 5000;

export interface PeekControls {
  /** The secret is currently showing. */
  held: boolean;
  /** Revealed through keyboard or assistive tech: the text is read out through a status region. */
  announce: boolean;
  handlers: {
    onPointerDown: () => void;
    onPointerUp: () => void;
    onPointerLeave: () => void;
    onPointerCancel: () => void;
    onKeyDown: (e: KeyboardEvent) => void;
    onClick: (e: MouseEvent) => void;
    onBlur: () => void;
  };
}

/**
 * Hold-to-peek with an accessible alternative.
 *
 * Pointer: the card shows while pressed and hides on release (anti-peep).
 * Keyboard / assistive tech: Space, Enter or a synthetic click toggles the card
 * and it hides again by itself, so nobody has to hold a key down.
 */
export function usePeek(onReveal?: (() => void) | undefined): PeekControls {
  const [held, setHeld] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const timerRef = useRef<number | null>(null);
  const heldRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    heldRef.current = false;
    setHeld(false);
    setAnnounce(false);
  }, [clearTimer]);

  const show = useCallback(
    (assistive: boolean) => {
      if (!heldRef.current) onReveal?.();
      heldRef.current = true;
      setHeld(true);
      setAnnounce(assistive);
      clearTimer();
      if (assistive) {
        timerRef.current = window.setTimeout(hide, PEEK_AUTO_HIDE_MS);
      }
    },
    [clearTimer, hide, onReveal]
  );

  useEffect(() => clearTimer, [clearTimer]);

  const toggle = () => {
    if (heldRef.current) hide();
    else show(true);
  };

  return {
    held,
    announce,
    handlers: {
      onPointerDown: () => show(false),
      // A keyboard-revealed card must outlive pointer events fired by stray mouse moves.
      onPointerUp: () => {
        if (!announce) hide();
      },
      onPointerLeave: () => {
        if (!announce) hide();
      },
      onPointerCancel: () => {
        if (!announce) hide();
      },
      onKeyDown: (e) => {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (!e.repeat) toggle();
      },
      // Screen readers activate with a click that carries no pointer position (detail 0).
      onClick: (e) => {
        if (e.detail === 0) toggle();
      },
      onBlur: hide,
    },
  };
}
