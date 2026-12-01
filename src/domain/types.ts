export type SupportedLocale = "de" | "en" | "zh-CN" | "id";
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export type UserRole = "host" | "guest";
export type RsvpStatus = "attending" | "maybe" | "declined";
export type RoomCreationPolicy = "admin_only" | "all_members";

export type LocalizedTextMap = Record<SupportedLocale, string>;

export interface PublicSetupStatus {
  setupCompleted: boolean;
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
  hasAnyUser: boolean;
  updatedAt: string;
}

export interface GeoPlace {
  displayName: string;
  shortLabel: string;
  lat: number;
  lng: number;
}

export interface UserProfile {
  id: string;
  ssoSub: string;
  username: string;
  displayName: string;
  email: string | null;
  role: UserRole;
  preferredLocale: SupportedLocale;
}

export interface PublicInvitation {
  code: string;
  eventTitle: LocalizedTextMap;
  eventTimeUtc: string;
  location: string;
  locationLat: number | null;
  locationLng: number | null;
  locationDisplayName: string | null;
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
    welcomeMessage: LocalizedTextMap;
    customNoteHtml: string;
    createdAt: string;
  };
  shareUrl: string;
  rsvps: RsvpRecord[];
  summary: { attending: number; maybe: number; declined: number };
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
  chatGptCli: {
    enabled: boolean;
    command: string;
  };
}

export type PolaroidReactionType = "cake" | "party" | "heart" | "fire";

export interface PolaroidPhotoItem {
  id: string;
  imageUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  authorName: string;
  authorLocale: SupportedLocale;
  caption: LocalizedTextMap;
  wishOriginal: string;
  wishTranslations: LocalizedTextMap;
  takenAtLabel: string;
  x: number;
  y: number;
  zIndex: number;
  tiltDeg: number;
  reactionUsers: Record<PolaroidReactionType, string[]>;
}

export interface UndercoverWordPair {
  id: string;
  category: string;
  civilian: LocalizedTextMap;
  undercover: LocalizedTextMap;
}

export interface MissionCardItem {
  id: string;
  title: LocalizedTextMap;
  detail: LocalizedTextMap;
  points: number;
}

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

export type SpotifyMediaType = "track" | "album" | "playlist";
export type SpotifySessionKind = "jam" | "playlist" | "album" | "track";

export interface SpotifySessionConfig {
  sessionUrl: string;
  sessionKind: SpotifySessionKind;
  spotifyUri: string | null;
  spotifyCodeUrl: string | null;
  label: string;
  updatedByName: string;
  updatedAt: string;
}

export interface SpotifyQueueItem {
  id: string;
  spotifyType: SpotifyMediaType;
  spotifyId: string;
  spotifyUrl: string;
  embedUrl: string;
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  note: string;
  addedByUserId: string;
  addedByName: string;
  voterIds: string[];
  createdAt: string;
}
