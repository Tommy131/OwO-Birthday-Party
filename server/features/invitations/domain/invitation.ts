import { randomBytes } from "node:crypto";
import type { SupportedLocale } from "../../auth/domain/types.js";
import { startOfDayMs } from "./partyTime.js";

export type LocalizedTextMap = Record<SupportedLocale, string>;
export type RsvpStatus = "attending" | "maybe" | "declined";
/** Whether a guest joins the dinner or only the game part of the evening. */
export type RsvpParticipation = "dinner" | "games_only";
export interface ParticipationSummary {
  dinner: number;
  gamesOnly: number;
}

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
  participation: RsvpParticipation;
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

/**
 * Why a viewer does or does not get the street address:
 * - `sign_in`: not signed in; `confirm`: has not said they are coming;
 * - `wait`: coming, but the party day has not begun; `visible`: may read it.
 */
export type AddressAccess = "visible" | "sign_in" | "confirm" | "wait";

export interface AddressViewer {
  signedIn: boolean;
  isHost: boolean;
  attending: boolean;
}

/** From 00:00 on the day of the party (Berlin time) confirmed guests may see the address. */
export function addressUnlockMs(invitation: InvitationEntity): number {
  return startOfDayMs(invitation.eventTimeUtc);
}

export function addressAccessFor(
  invitation: InvitationEntity,
  viewer: AddressViewer,
  nowMs: number
): AddressAccess {
  if (!viewer.signedIn) return "sign_in";
  if (viewer.isHost) return "visible";
  if (!viewer.attending) return "confirm";
  return nowMs >= addressUnlockMs(invitation) ? "visible" : "wait";
}

/** Detailed address data leaves the server only when the viewer is allowed to read it. */
export function addressFor(
  invitation: InvitationEntity,
  access: AddressAccess,
  locale: SupportedLocale
): InvitationAddress | null {
  return access === "visible"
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
  /** Street-level address: `null` unless `addressAccess` is `visible`. */
  address: InvitationAddress | null;
  addressAccess: AddressAccess;
  /** When confirmed guests start to see the address (ISO). */
  addressUnlockAt: string;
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
