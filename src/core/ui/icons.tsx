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
  | "trash"
  | "eraser"
  | "close"
  | "copy"
  | "check"
  | "chevron-left"
  | "chevron-right"
  | "more"
  | "menu"
  | "pencil";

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
    case "check":
      return (
        <Icon size={size}>
          <path d="m5 12.5 4.5 4.5L19 7" />
        </Icon>
      );
  }
}
