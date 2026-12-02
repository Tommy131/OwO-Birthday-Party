/** Hands in what is typed just before the clock runs out, so a slow thumb loses nothing. */
import { useEffect, useRef } from "react";

const SUBMIT_AT_SECONDS = 2;

export function useAutoSubmitText(
  remaining: number | null,
  text: string,
  stepKey: string,
  submit: ((text: string) => void) | undefined
): void {
  const done = useRef<string | null>(null);
  const clean = text.trim();
  const due = remaining !== null && remaining > 0 && remaining <= SUBMIT_AT_SECONDS;

  useEffect(() => {
    if (!due || !clean || !submit || done.current === stepKey) return;
    done.current = stepKey;
    submit(clean);
  }, [due, clean, stepKey, submit]);
}
