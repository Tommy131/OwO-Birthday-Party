/**
 * Wishes scrolling across the screen from right to left, in a few lanes. With reduced motion the
 * stylesheet turns the same list into a still stack.
 */
import { useRef, type CSSProperties } from "react";
import type { DanmuSpeed } from "@domain/screen";
import type { DanmuMessage, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

const LANES = 4;
const KEPT = 16;
const SECONDS: Record<DanmuSpeed, number> = { slow: 28, normal: 18, fast: 11 };

interface DanmakuLayerProps {
  locale: SupportedLocale;
  /** Newest first. */
  danmu: DanmuMessage[];
  speed: DanmuSpeed;
}

export function DanmakuLayer({ locale, danmu, speed }: DanmakuLayerProps) {
  // Each message keeps the lane and start it was given, so a newcomer does not restart the rest.
  const placed = useRef(new Map<string, { lane: number; delay: number }>());
  const counter = useRef(0);
  const shown = danmu.slice(0, KEPT);
  const seconds = SECONDS[speed];
  const first = placed.current.size === 0;

  shown.forEach((item, i) => {
    if (placed.current.has(item.id)) return;
    placed.current.set(item.id, {
      lane: counter.current % LANES,
      // The backlog is spread out; a wish sent now appears now.
      delay: first ? i / KEPT : 0,
    });
    counter.current += 1;
  });

  return (
    <ul className="danmaku" aria-label={defaultLocalizer.t(locale, "tv.danmuTitle")}>
      {shown.map((item) => {
        const place = placed.current.get(item.id)!;
        const style = {
          "--danmaku-lane": place.lane,
          animationDuration: `${seconds}s`,
          animationDelay: `${place.delay * seconds}s`,
        } as CSSProperties;
        return (
          <li key={item.id} className="danmaku__item" style={style}>
            <strong>{item.author}</strong>: {item.text}
          </li>
        );
      })}
    </ul>
  );
}
