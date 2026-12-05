import { useState, type ReactNode } from "react";
import type { PublicSetupStatus, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PageHeader } from "@core/ui/PageHeader";
import { Tabs, tabId, tabPanelId } from "@core/ui/Tabs";
import { TvAccessPanel } from "@modules/access/TvAccessPanel";
import { GuestWifiPanel } from "@modules/guest-wifi/GuestWifiPanel";
import { QuizBankPanel } from "@modules/party-games/trivia/QuizBankPanel";
import { AiStatusPanel } from "./AiStatusPanel";
import { ScreenAccountPanel } from "./ScreenAccountPanel";
import { SetupWizardPage } from "./SetupWizardPage";
import { SpotifyPanel } from "./SpotifyPanel";
import { VoicePrewarmPanel } from "./VoicePrewarmPanel";

const TABS = ["permissions", "quiz", "screen", "wifi", "spotify", "ai"] as const;
type SettingsTab = (typeof TABS)[number];

/** The tab named in the address; the way back from Spotify opens its tab. */
function tabFromAddress(): SettingsTab {
  const params = new URLSearchParams(window.location.search);
  if (params.has("spotify")) return "spotify";
  return TABS.find((tab) => tab === params.get("tab")) ?? "permissions";
}

interface SettingsPageProps {
  locale: SupportedLocale;
  currentStatus: PublicSetupStatus;
  onUpdated: (next: PublicSetupStatus) => void;
}

/** The host's settings, one category per tab. */
export function SettingsPage({ locale, currentStatus, onUpdated }: SettingsPageProps) {
  const [active, setActive] = useState(tabFromAddress);
  // A panel loads when it is first shown and then stays, so switching keeps what was typed.
  const [visited, setVisited] = useState(() => new Set<SettingsTab>([active]));
  // Spotify sends the host back here with the outcome; read before the address is rewritten.
  const [spotifyOutcome] = useState(() =>
    new URLSearchParams(window.location.search).get("spotify")
  );
  const t = (key: string) => defaultLocalizer.t(locale, key);

  const select = (tab: SettingsTab) => {
    setActive(tab);
    setVisited((previous) => new Set(previous).add(tab));
    window.history.replaceState({}, "", `${window.location.pathname}?tab=${tab}`);
  };

  const panels: Record<SettingsTab, ReactNode> = {
    permissions: (
      <SetupWizardPage
        locale={locale}
        mode="settings"
        currentStatus={currentStatus}
        onUpdated={onUpdated}
      />
    ),
    quiz: <QuizBankPanel locale={locale} />,
    screen: (
      <>
        <TvAccessPanel locale={locale} />
        <ScreenAccountPanel locale={locale} />
      </>
    ),
    wifi: <GuestWifiPanel locale={locale} />,
    spotify: <SpotifyPanel locale={locale} outcome={spotifyOutcome} />,
    ai: (
      <>
        <AiStatusPanel locale={locale} active={active === "ai"} />
        <VoicePrewarmPanel locale={locale} />
      </>
    ),
  };

  return (
    <div className="party-container">
      <PageHeader title={t("settings.title")} subtitle={t("settings.subtitle")} />
      <Tabs
        name="settings"
        label={t("settings.tabsLabel")}
        items={TABS.map((id) => ({ id, label: t(`settings.tab_${id}`) }))}
        active={active}
        onSelect={select}
      />
      {TABS.map((tab) => (
        <div
          key={tab}
          role="tabpanel"
          id={tabPanelId("settings", tab)}
          aria-labelledby={tabId("settings", tab)}
          hidden={tab !== active}
        >
          {visited.has(tab) ? <div className="party-container">{panels[tab]}</div> : null}
        </div>
      ))}
    </div>
  );
}
