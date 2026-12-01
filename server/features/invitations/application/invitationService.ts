import { sanitizeRichHtml } from "../../../../src/domain/sanitizeRichHtml.js";
import type { AppConfig } from "../../../framework/config.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser, SupportedLocale } from "../../auth/domain/types.js";
import type { SqliteAuthStore } from "../../auth/infrastructure/sqliteAuthStore.js";
import type { GeocodingPort } from "../domain/geocoding.js";
import {
  addressAccessFor,
  addressFor,
  addressUnlockMs,
  cityFor,
  type LocalizedPlace,
  generateInvitationCode,
  isInvitationExpired,
  type InvitationEntity,
  type LocalizedTextMap,
  type ParticipationSummary,
  type PublicInvitationView,
  type RsvpParticipation,
  type RsvpRecord,
  type RsvpStatus,
} from "../domain/invitation.js";
import type { SqliteInvitationStore } from "../infrastructure/sqliteInvitationStore.js";

export interface CreateInvitationInput {
  eventTitle: LocalizedTextMap;
  eventTimeUtc: string;
  location: string;
  locationLat?: number | null | undefined;
  locationLng?: number | null | undefined;
  locationDisplayName?: string | null | undefined;
  locationCity: string;
  /** The address text is the one the map suggested, so it may be re-read in other languages. */
  localizeAddress?: boolean | undefined;
  localizeCity?: boolean | undefined;
  welcomeMessage?: LocalizedTextMap | undefined;
  customNoteHtml?: string | undefined;
  expiresAt?: string | null | undefined;
}

export interface HostInvitationWithRsvps {
  invitation: InvitationEntity;
  shareUrl: string;
  rsvps: RsvpRecord[];
  summary: { attending: number; maybe: number; declined: number };
  /** Host-only: confirmed guests who join the dinner vs. only the games. */
  participationSummary: ParticipationSummary;
}

export class InvitationService {
  constructor(
    private readonly config: AppConfig,
    private readonly invitationStore: SqliteInvitationStore,
    private readonly authStore: SqliteAuthStore,
    private readonly geocoding?: GeocodingPort
  ) {}

  /** Reads the spot in all four languages; whatever the map cannot answer stays as typed. */
  private async localizePlace(
    input: CreateInvitationInput
  ): Promise<InvitationEntity["locationI18n"]> {
    const { locationLat: lat, locationLng: lng } = input;
    const wanted = input.localizeAddress || input.localizeCity;
    if (!this.geocoding || !wanted || lat == null || lng == null) return {};
    const out: Partial<Record<SupportedLocale, LocalizedPlace>> = {};
    for (const locale of ["de", "en", "zh-CN", "id"] as const) {
      const res = await this.geocoding.reverse(lat, lng, locale);
      if (!res.ok || !res.data) continue;
      out[locale] = {
        address: input.localizeAddress ? res.data.formatted : undefined,
        city: input.localizeCity && res.data.city ? res.data.city : undefined,
      };
    }
    return out;
  }

  async createInvitation(
    hostUser: AuthUser,
    input: CreateInvitationInput
  ): Promise<Result<{ invitation: InvitationEntity; shareUrl: string }>> {
    const locationI18n = await this.localizePlace(input);
    let code = generateInvitationCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (!this.invitationStore.findByCode(code)) {
        break;
      }
      code = generateInvitationCode();
    }

    const invitation = this.invitationStore.createInvitation({
      code,
      hostUserId: hostUser.id,
      eventTitle: input.eventTitle,
      eventTimeUtc: input.eventTimeUtc,
      location: input.location.trim(),
      locationLat: input.locationLat ?? null,
      locationLng: input.locationLng ?? null,
      locationDisplayName: input.locationDisplayName?.trim() || null,
      locationCity: input.locationCity.trim(),
      locationI18n,
      welcomeMessage: { de: "", en: "", "zh-CN": "", id: "" },
      customNoteHtml: sanitizeRichHtml(input.customNoteHtml ?? ""),
      expiresAt: input.expiresAt ?? null,
    });

    return ok({
      invitation,
      shareUrl: `${this.config.appBaseUrl}/invite/${invitation.code}`,
    });
  }

  getPublicInvitation(
    code: string,
    currentUser: AuthUser | null,
    locale: SupportedLocale = "en",
    nowMs: number = Date.now()
  ): Result<{ view: PublicInvitationView; myRsvp: RsvpRecord | null }> {
    const invitation = this.invitationStore.findByCode(code);
    if (!invitation) {
      return err(
        appError("NOT_FOUND", "invitations.notFound", "Invitation link not found", 404)
      );
    }

    const summary = this.invitationStore.countRsvpSummary(invitation.id);
    const myRsvp = currentUser
      ? this.invitationStore.findUserRsvp(invitation.id, currentUser.id)
      : null;

    const access = addressAccessFor(
      invitation,
      {
        signedIn: currentUser !== null,
        isHost: currentUser?.role === "host",
        attending: myRsvp?.status === "attending",
      },
      nowMs
    );

    return ok({
      view: {
        code: invitation.code,
        eventTitle: invitation.eventTitle,
        eventTimeUtc: invitation.eventTimeUtc,
        locationCity: cityFor(invitation, locale),
        address: addressFor(invitation, access, locale),
        addressAccess: access,
        addressUnlockAt: new Date(addressUnlockMs(invitation)).toISOString(),
        customNoteHtml: invitation.customNoteHtml,
        isExpired: isInvitationExpired(invitation.expiresAt),
        isActive: invitation.isActive,
        rsvpSummary: summary,
      },
      myRsvp,
    });
  }

  submitRsvp(
    user: AuthUser,
    code: string,
    input: {
      status: RsvpStatus;
      participation: RsvpParticipation;
      preferredLocale: SupportedLocale;
      dietaryNote: string;
      wishMessage: string;
    }
  ): Result<RsvpRecord> {
    const invitation = this.invitationStore.findByCode(code);
    if (!invitation) {
      return err(
        appError("NOT_FOUND", "invitations.notFound", "Invitation link not found", 404)
      );
    }
    if (!invitation.isActive || isInvitationExpired(invitation.expiresAt)) {
      return err(
        appError("CONFLICT", "invitations.expired", "This invitation is no longer active", 409)
      );
    }

    this.authStore.updatePreferredLocale(user.id, input.preferredLocale);
    const record = this.invitationStore.upsertRsvp({
      invitationId: invitation.id,
      userId: user.id,
      status: input.status,
      participation: input.participation,
      preferredLocale: input.preferredLocale,
      dietaryNote: input.dietaryNote.trim(),
      wishMessage: input.wishMessage.trim(),
    });
    return ok(record);
  }

  listHostInvitations(hostUser: AuthUser): HostInvitationWithRsvps[] {
    const list = this.invitationStore.listByHost(hostUser.id);
    return list.map((invitation) => ({
      invitation,
      shareUrl: `${this.config.appBaseUrl}/invite/${invitation.code}`,
      rsvps: this.invitationStore.listRsvpsForInvitation(invitation.id),
      summary: this.invitationStore.countRsvpSummary(invitation.id),
      participationSummary: this.invitationStore.countParticipation(invitation.id),
    }));
  }

  deleteInvitation(hostUser: AuthUser, invitationId: string): Result<{ deletedId: string }> {
    const deleted = this.invitationStore.deleteInvitation(invitationId, hostUser.id);
    if (!deleted) {
      return err(
        appError("NOT_FOUND", "invitations.notFound", "Invitation not found", 404)
      );
    }
    return ok({ deletedId: invitationId });
  }
}
