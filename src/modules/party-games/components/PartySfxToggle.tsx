import { usePartySfxSwitch, type SfxDevice } from "@core/audio/partySfx";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { SupportedLocale } from "@domain/types";

export function PartySfxToggle({ locale, device }: { locale: SupportedLocale; device: SfxDevice }) {
  const [on, toggle] = usePartySfxSwitch(device);
  return (
    <button
      type="button"
      className={`party-chip ${on ? "party-chip--active" : ""}`}
      aria-pressed={on}
      onClick={toggle}
    >
      {defaultLocalizer.t(locale, `games.partySfx.${device}`)}
    </button>
  );
}
