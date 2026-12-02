export type SupportedLocale = "de" | "en" | "zh-CN" | "id";
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export type UserRole = "host" | "guest";
export type RsvpStatus = "attending" | "maybe" | "declined";
export type RsvpParticipation = "dinner" | "games_only";
export type RoomCreationPolicy = "admin_only" | "all_members";
export type GameControlPolicy = "admin_only" | "all_members";

export type LocalizedTextMap = Record<SupportedLocale, string>;

export interface PublicSetupStatus {
  setupCompleted: boolean;
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
  gameControlPolicy: GameControlPolicy;
  hasAnyUser: boolean;
  updatedAt: string;
}

export interface GeoPlace {
  displayName: string;
  shortLabel: string;
  /** In the order the country writes it, in the requested language. */
  formatted: string;
  city: string;
  lat: number;
  lng: number;
}

export interface UserProfile {
  id: string;
  ssoSub: string;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  preferredLocale: SupportedLocale;
}

export interface InvitationAddress {
  location: string;
  lat: number | null;
  lng: number | null;
  displayName: string | null;
}

export interface PublicInvitation {
  code: string;
  eventTitle: LocalizedTextMap;
  eventTimeUtc: string;
  locationCity: string;
  /** `null` unless the viewer is a confirmed guest on or after the party day. */
  address: InvitationAddress | null;
  addressAccess: "visible" | "sign_in" | "confirm" | "wait";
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

export interface HostInvitationItem {
  invitation: {
    id: string;
    code: string;
    eventTitle: LocalizedTextMap;
    eventTimeUtc: string;
    location: string;
    locationLat: number | null;
    locationLng: number | null;
    locationDisplayName: string | null;
    locationCity: string;
    welcomeMessage: LocalizedTextMap;
    customNoteHtml: string;
    createdAt: string;
  };
  shareUrl: string;
  rsvps: RsvpRecord[];
  summary: { attending: number; maybe: number; declined: number };
  participationSummary: { dinner: number; gamesOnly: number };
}

export interface RoomInfo {
  id: string;
  code: string;
  name: string;
  hostUserId: string;
  status: "open" | "closed";
  createdAt: string;
}

export interface RoomMember {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  role: UserRole;
  preferredLocale: SupportedLocale;
  joinedAt: string;
}

export interface AiServiceStatus {
  cosyVoice: {
    enabled: boolean;
    reachable: boolean;
    baseUrl: string;
  };
  localLlm: {
    enabled: boolean;
    reachable: boolean;
    model: string;
  };
}

export type PolaroidReactionType = "cake" | "party" | "heart" | "fire";

export interface PolaroidPhotoItem {
  id: string;
  imageUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  authorUserId: string;
  authorName: string;
  authorLocale: SupportedLocale;
  caption: LocalizedTextMap;
  wishOriginal: string;
  /** Only translations that really exist. */
  wishTranslations: Partial<LocalizedTextMap>;
  /** Players the uploader tagged as being in the photo. */
  participantUserIds?: string[];
  takenAtLabel: string;
  x: number;
  y: number;
  zIndex: number;
  tiltDeg: number;
  reactionUsers: Record<PolaroidReactionType, string[]>;
}

export interface MissionCardItem {
  id: string;
  title: LocalizedTextMap;
  detail: LocalizedTextMap;
  points: number;
  /**
   * Shared goals are completed by the server from evidence (photo tags, submitted words, a
   * synchronized ready check); players never mark a goal done themselves. `"team"` and a missing
   * kind only exist in snapshots written by older releases.
   */
  kind?: "team" | MissionGoalKind;
}

export type MissionGoalKind =
  | "photo_cover"
  | "photo_trio"
  | "text_wish"
  | "text_word"
  | "ready_countdown";

export interface TriviaQuestionItem {
  id: string;
  question: LocalizedTextMap;
  options: Record<SupportedLocale, string[]>;
  correctIndex: number;
  funFact: LocalizedTextMap;
}

export interface DanmuMessage {
  id: string;
  author: string;
  locale: SupportedLocale;
  text: string;
}

export interface CakeCountdown {
  cakeTimeUtc: string | null;
}
