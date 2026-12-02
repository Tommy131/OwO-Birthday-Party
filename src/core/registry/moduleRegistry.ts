import type { UserRole } from "@domain/types";

export type ModuleId =
  | "lobby"
  | "invitations"
  | "settings"
  | "photo-wall"
  | "party-games"
  | "artworks"
  | "tv-stage"
  | "feedback";

export interface PartyModuleDescriptor {
  id: ModuleId;
  navLabelKey: string;
  milestone: "M1" | "M2" | "M3";
  status: "active" | "planned";
  allowedRoles: UserRole[];
  requiresAuth: boolean;
}

const REGISTERED_MODULES: PartyModuleDescriptor[] = [
  {
    id: "lobby",
    navLabelKey: "nav.lobby",
    milestone: "M1",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: false,
  },
  {
    id: "photo-wall",
    navLabelKey: "nav.photoWall",
    milestone: "M2",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: true,
  },
  {
    id: "party-games",
    navLabelKey: "nav.games",
    milestone: "M3",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: true,
  },
  {
    id: "artworks",
    navLabelKey: "nav.artworks",
    milestone: "M3",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: true,
  },
  {
    id: "tv-stage",
    navLabelKey: "nav.tvStage",
    milestone: "M2",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: true,
  },
  {
    id: "feedback",
    navLabelKey: "nav.feedback",
    milestone: "M3",
    status: "active",
    allowedRoles: ["host", "guest"],
    requiresAuth: true,
  },
  {
    id: "invitations",
    navLabelKey: "nav.invitations",
    milestone: "M1",
    status: "active",
    allowedRoles: ["host"],
    requiresAuth: true,
  },
  {
    id: "settings",
    navLabelKey: "nav.settings",
    milestone: "M1",
    status: "active",
    allowedRoles: ["host"],
    requiresAuth: true,
  },
];

export function getRegisteredModules(role: UserRole | null): PartyModuleDescriptor[] {
  return REGISTERED_MODULES.filter((mod) => {
    if (!role) {
      return !mod.requiresAuth;
    }
    return mod.allowedRoles.includes(role);
  });
}
