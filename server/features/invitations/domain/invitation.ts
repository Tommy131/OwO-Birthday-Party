import { randomBytes } from "node:crypto";
import type { SupportedLocale } from "../../auth/domain/types.js";

export type LocalizedTextMap = Record<SupportedLocale, string>;
export type RsvpStatus = "attending" | "maybe" | "declined";

export interface InvitationEntity {
  id: string;
  code: string;
  hostUserId: string;
  eventTitle: LocalizedTextMap;
  eventTimeUtc: string;
  location: string;
  locationLat: number | null;
  locationLng: number | null;
  locationDisplayName: string | null;
  /** The only part of the address that anonymous visitors may see. */
  locationCity: string;
  /** Address and city re-read from the map in each language (only where they were not typed). */
  locationI18n: Partial<Record<SupportedLocale, LocalizedPlace>>;
  welcomeMessage: LocalizedTextMap;
  customNoteHtml: string;
  expiresAt: string | null;
  isActive: boolean;
  schemaVersion: number;
  createdAt: string;
}

export interface LocalizedPlace {
  address?: string | undefined;
  city?: string | undefined;
}

export interface RsvpRecord {
  id: string;
  invitationId: string;
  userId: string;
  displayName: string;
  username: string;
  status: RsvpStatus;
  preferredLocale: SupportedLocale;
  dietaryNote: string;
  wishMessage: string;
  updatedAt: string;
}

export interface InvitationAddress {
  location: string;
  lat: number | null;
  lng: number | null;
  displayName: string | null;
}

/** Detailed address data leaves the server only for signed-in viewers. */
export function addressFor(
  invitation: InvitationEntity,
  signedIn: boolean,
  locale: SupportedLocale
): InvitationAddress | null {
  return signedIn
    ? {
        location: invitation.locationI18n[locale]?.address || invitation.location,
        lat: invitation.locationLat,
        lng: invitation.locationLng,
        // The raw map label is in whichever language the host happened to use.
        displayName: null,
      }
    : null;
}

export function cityFor(invitation: InvitationEntity, locale: SupportedLocale): string {
  return invitation.locationI18n[locale]?.city || invitation.locationCity;
}

export interface PublicInvitationView {
  code: string;
  eventTitle: LocalizedTextMap;
  eventTimeUtc: string;
  locationCity: string;
  /** Street-level address: `null` until the viewer is signed in. */
  address: InvitationAddress | null;
  welcomeMessage: LocalizedTextMap;
  customNoteHtml: string;
  isExpired: boolean;
  isActive: boolean;
  rsvpSummary: {
    attending: number;
    maybe: number;
    declined: number;
  };
}

export function generateInvitationCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    const b = bytes[i] ?? 0;
    out += alphabet[b % alphabet.length];
  }
  return out;
}

export function isInvitationExpired(expiresAt: string | null, nowMs = Date.now()): boolean {
  if (!expiresAt) {
    return false;
  }
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) {
    return true;
  }
  return parsed <= nowMs;
}

export function pickLocalizedText(map: LocalizedTextMap, locale: SupportedLocale): string {
  return map[locale] || map.en || map["zh-CN"] || map.de || map.id || "";
}
