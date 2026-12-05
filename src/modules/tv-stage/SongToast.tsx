/** When the song changes, its cover and name come forward for a few seconds. */
import { useEffect, useRef, useState } from "react";
import type { NowPlaying } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

const SHOWN_MS = 6000;

export function SongToast({ locale, song }: { locale: SupportedLocale; song: NowPlaying | null }) {
  const [shown, setShown] = useState<NowPlaying | null>(null);
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (!song) return;
    const previous = lastId.current;
    lastId.current = song.trackId;
    // The song already playing when the screen opened is not news.
    if (previous === null || previous === song.trackId) return;
    setShown(song);
  }, [song]);

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;
  return (
    <aside className="song-toast" role="status">
      {shown.imageUrl ? <img src={shown.imageUrl} alt="" /> : null}
      <div>
        <p className="party-caption">{defaultLocalizer.t(locale, "songs.nowStarting")}</p>
        <p className="song-toast__title">{shown.title}</p>
        <p className="party-muted">{shown.artists}</p>
        {shown.requestedBy ? (
          <p className="party-badge party-badge--ok">
            {defaultLocalizer.t(locale, "songs.requestedBy", { name: shown.requestedBy })}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
