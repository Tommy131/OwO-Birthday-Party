export type RoomCreationPolicy = "admin_only" | "all_members";

export interface SystemSettings {
  setupCompleted: boolean;
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
  updatedAt: string;
}

export interface PublicSetupStatus extends SystemSettings {
  hasAnyUser: boolean;
}

export interface UpdateSetupInput {
  firstUserOnlyAdmin: boolean;
  roomCreationPolicy: RoomCreationPolicy;
}
