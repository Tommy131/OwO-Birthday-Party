import type { ReactNode } from "react";

/** Shared line icons: the same stroke style as the navigation, themed through currentColor. */
function Icon({ children, size = 18 }: { children: ReactNode; size?: number | undefined }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="party-icon"
    >
      {children}
    </svg>
  );
}

export type IconName =
  | "bell"
  | "signal-off"
  | "dice"
  | "undo"
  | "replay"
  | "trash"
  | "eraser"
  | "close"
  | "copy"
  | "check"
  | "chevron-left"
  | "chevron-right"
  | "more"
  | "menu"
  | "pencil"
  | "lock"
  | "tv"
  | "monitor"
  | "music"
  | "volume"
  | "mail"
  | "calendar"
  | "pin"
  | "cake"
  | "arrow-right"
  | "mic"
  | "clock"
  | "notebook"
  | "camera"
  | "play"
  | "pause"
  | "wifi";

export function PartyIcon({ name, size }: { name: IconName; size?: number | undefined }) {
  switch (name) {
    case "bell":
      return (
        <Icon size={size}>
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </Icon>
      );
    case "signal-off":
      return (
        <Icon size={size}>
          <path d="M2 2l20 20" />
          <path d="M8.5 16.4a5 5 0 0 1 7 0" />
          <path d="M5 12.9a10 10 0 0 1 5-2.7M19 12.9a10 10 0 0 0-2.5-1.8" />
          <path d="M12 20h.01" />
        </Icon>
      );
    case "dice":
      return (
        <Icon size={size}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" />
        </Icon>
      );
    case "undo":
      return (
        <Icon size={size}>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
        </Icon>
      );
    case "replay":
      return (
        <Icon size={size}>
          <path d="M3 12a9 9 0 1 0 3-6.7" />
          <path d="M3 3v6h6" />
          <path d="M10 9l5 3-5 3Z" />
        </Icon>
      );
    case "trash":
      return (
        <Icon size={size}>
          <path d="M4 7h16M10 11v6M14 11v6" />
          <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
        </Icon>
      );
    case "eraser":
      return (
        <Icon size={size}>
          <path d="m7 21-4-4a2 2 0 0 1 0-2.8L14 3.2a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L11 21" />
          <path d="M7 21h13M6 12l6 6" />
        </Icon>
      );
    case "close":
      return (
        <Icon size={size}>
          <path d="M6 6l12 12M18 6 6 18" />
        </Icon>
      );
    case "copy":
      return (
        <Icon size={size}>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V6a2 2 0 0 1 2-2h9" />
        </Icon>
      );
    case "chevron-left":
      return (
        <Icon size={size}>
          <path d="m15 5-7 7 7 7" />
        </Icon>
      );
    case "chevron-right":
      return (
        <Icon size={size}>
          <path d="m9 5 7 7-7 7" />
        </Icon>
      );
    case "more":
      return (
        <Icon size={size}>
          <path d="M5 12h.01M12 12h.01M19 12h.01" />
        </Icon>
      );
    case "menu":
      return (
        <Icon size={size}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </Icon>
      );
    case "pencil":
      return (
        <Icon size={size}>
          <path d="M4 20l4-1 11-11-3-3L5 16l-1 4Z" />
          <path d="m14 7 3 3" />
        </Icon>
      );
    case "lock":
      return (
        <Icon size={size}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </Icon>
      );
    case "tv":
      return (
        <Icon size={size}>
          <rect x="3" y="7" width="18" height="13" rx="2" />
          <path d="m8 3 4 4 4-4" />
        </Icon>
      );
    case "monitor":
      return (
        <Icon size={size}>
          <rect x="2" y="4" width="20" height="13" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </Icon>
      );
    case "music":
      return (
        <Icon size={size}>
          <path d="M9 18V6l11-2v12" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="17" cy="16" r="3" />
        </Icon>
      );
    case "volume":
      return (
        <Icon size={size}>
          <path d="M4 9h4l5-4v14l-5-4H4Z" />
          <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />
        </Icon>
      );
    case "mail":
      return (
        <Icon size={size}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </Icon>
      );
    case "calendar":
      return (
        <Icon size={size}>
          <rect x="4" y="5" width="16" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M4 10h16" />
        </Icon>
      );
    case "pin":
      return (
        <Icon size={size}>
          <path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </Icon>
      );
    case "cake":
      return (
        <Icon size={size}>
          <path d="M4 20h16M5 20v-7h14v7" />
          <path d="M5 16c2.3 2 4.7-2 7 0s4.7 2 7 0M12 9v4M12 5h.01" />
        </Icon>
      );
    case "arrow-right":
      return (
        <Icon size={size}>
          <path d="M4 12h16m-6-6 6 6-6 6" />
        </Icon>
      );
    case "mic":
      return (
        <Icon size={size}>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </Icon>
      );
    case "clock":
      return (
        <Icon size={size}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </Icon>
      );
    case "notebook":
      return (
        <Icon size={size}>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 3v18M12 8h4M12 12h4" />
        </Icon>
      );
    case "camera":
      return (
        <Icon size={size}>
          <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
          <circle cx="12" cy="13" r="3.5" />
        </Icon>
      );
    case "play":
      return (
        <Icon size={size}>
          <path d="M7 5l12 7-12 7z" />
        </Icon>
      );
    case "pause":
      return (
        <Icon size={size}>
          <path d="M8 5v14M16 5v14" />
        </Icon>
      );
    case "check":
      return (
        <Icon size={size}>
          <path d="m5 12.5 4.5 4.5L19 7" />
        </Icon>
      );
    case "wifi":
      return (
        <Icon size={size}>
          <path d="M2 8.8a15 15 0 0 1 20 0" />
          <path d="M5 12.6a10 10 0 0 1 14 0" />
          <path d="M8.5 16.4a5 5 0 0 1 7 0" />
          <path d="M12 20h.01" />
        </Icon>
      );
  }
}
