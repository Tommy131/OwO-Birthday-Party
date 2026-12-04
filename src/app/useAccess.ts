/** Which parts of the party this user may use right now (party hours, living-room screen). */
import { useCallback, useEffect, useState } from "react";
import type { UserProfile } from "@domain/types";
import { apiFetch } from "@app/apiClient";

export interface AccessInfo {
  /** `false` when no party is scheduled, so nothing is limited. */
  configured: boolean;
  /** Photo wall and games are open for this user. */
  partyOpen: boolean;
  opensAt: string | null;
  closesAt: string | null;
  canUseTv: boolean;
  /** This account is the television. */
  isScreen: boolean;
}

const REFRESH_MS = 60_000;

export function useAccess(user: UserProfile | null): AccessInfo | null {
  const [access, setAccess] = useState<AccessInfo | null>(null);
  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    if (!userId) return;
    const res = await apiFetch<AccessInfo>("/api/access");
    if (res.ok) setAccess(res.data);
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setAccess(null);
      return;
    }
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, load]);

  return access;
}
