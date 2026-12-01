export type RoomCreationPolicy = "admin_only" | "all_members";
/** Who may open game lobbies, start, advance and end matches. */
export type GameControlPolicy = "admin_only" | "all_members";

export interface SystemSettings {
  setupCompleted: boolean;
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
  gameControlPolicy: GameControlPolicy;
  updatedAt: string;
}

export interface PublicSetupStatus extends SystemSettings {
  hasAnyUser: boolean;
}

export interface UpdateSetupInput {
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
  /** Omitted keeps the stored value. */
  gameControlPolicy?: GameControlPolicy | undefined;
}
