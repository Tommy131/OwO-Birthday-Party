/** Whether this device plays the reveal and award sounds: on for the TV, off for phones. */
import { useSyncExternalStore } from "react";

export type SfxDevice = "tv" | "phone";

const key = (device: SfxDevice) => `party-sfx-${device}`;
const listeners = new Set<() => void>();

function read(device: SfxDevice): boolean {
  const stored = window.localStorage.getItem(key(device));
  return stored === null ? device === "tv" : stored === "on";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePartySfxSwitch(device: SfxDevice): [boolean, () => void] {
  const on = useSyncExternalStore(subscribe, () => read(device));
  const toggle = () => {
    window.localStorage.setItem(key(device), on ? "off" : "on");
    listeners.forEach((listener) => listener());
  };
  return [on, toggle];
}
