import { randomBytes } from "node:crypto";
import type { SupportedLocale, UserRole } from "../../auth/domain/types.js";

export interface RoomEntity {
  id: string;
  code: string;
  name: string;
  hostUserId: string;
  status: "open" | "closed";
  schemaVersion: number;
  createdAt: string;
}

export interface RoomMemberView {
  userId: string;
  username: string;
  displayName: string;
  /** SSO profile picture, if any. */
  avatarUrl: string | null;
  role: UserRole;
  preferredLocale: SupportedLocale;
  joinedAt: string;
}

export function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    const b = bytes[i] ?? 0;
    out += alphabet[b % alphabet.length];
  }
  return out;
}
