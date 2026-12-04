/** Whether this phone reads the announcements aloud. Off until its owner turns it on. */
import { useSyncExternalStore } from "react";

const KEY = "party-voice";
const listeners = new Set<() => void>();

const read = (): boolean => window.localStorage.getItem(KEY) === "on";

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVoiceSwitch(): [boolean, () => void] {
  const on = useSyncExternalStore(subscribe, read);
  const toggle = () => {
    window.localStorage.setItem(KEY, on ? "off" : "on");
    listeners.forEach((listener) => listener());
  };
  return [on, toggle];
}
