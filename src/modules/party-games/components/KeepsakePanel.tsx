/** Turns the end of a match into pictures: onto the party's photo wall, or onto the phone. */
import { useState } from "react";
import type { DrawChainView, DrawGuessView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiSend, type ApiErrorBody } from "@app/apiClient";
import { errorText } from "@core/i18n/errorText";
import { defaultLocalizer } from "@core/i18n/localizer";
import { awardsPoster, storyPoster, type Poster } from "./keepsakePoster";

type Kind = "awards" | "story";

export function KeepsakePanel({
  locale,
  roomCode,
  play,
}: {
  locale: SupportedLocale;
  roomCode: string;
  play: DrawGuessView | DrawChainView;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState<Kind[]>([]);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const render = (kind: Kind): Poster | null =>
    kind === "awards"
      ? awardsPoster(locale, play)
      : play.kind === "draw_chain"
        ? storyPoster(locale, play)
        : null;

  const post = async (kind: Kind) => {
    const poster = render(kind);
    if (!poster) return;
    setBusy(true);
    setError(null);
    const caption = t(`games.keepsake.${kind}Caption`);
    const res = await apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/photos`, "POST", {
      imageBase64: poster.dataUrl,
      captionText: caption.slice(0, 120),
      wishOriginal: "",
      naturalWidth: poster.width,
      naturalHeight: poster.height,
      participantUserIds: [],
    });
    setBusy(false);
    if (res.ok) setPosted((done) => [...done, kind]);
    else setError(res.error);
  };

  const download = () => {
    const link = document.createElement("a");
    link.href = awardsPoster(locale, play).dataUrl;
    link.download = "party-awards.png";
    link.click();
  };

  const kinds: Kind[] = play.kind === "draw_chain" ? ["awards", "story"] : ["awards"];

  return (
    <div className="keepsake">
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          className="party-btn"
          disabled={busy || posted.includes(kind)}
          onClick={() => void post(kind)}
        >
          {t(kind === "awards" ? "games.keepsake.postAwards" : "games.keepsake.postStory")}
        </button>
      ))}
      <button type="button" className="party-btn" onClick={download}>
        {t("games.keepsake.download")}
      </button>
      {posted.length > 0 ? (
        <p className="party-banner party-banner--success" role="status">
          {t("games.keepsake.posted")}
        </p>
      ) : null}
      {error ? (
        <p className="party-banner party-banner--error" role="alert">
          {errorText(locale, error)}
        </p>
      ) : null}
    </div>
  );
}
