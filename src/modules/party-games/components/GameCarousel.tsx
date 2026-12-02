import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";

export interface GameSlide {
  key: string;
  title: string;
  content: ReactNode;
}

/** A mouse drag shorter than this is still a click. */
const DRAG_THRESHOLD_PX = 6;
/** Dragging this far with a mouse moves on to the next game. */
const SWIPE_COMMIT_PX = 60;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One game per slide, switched sideways: touch swipe and trackpad scroll natively,
 * a mouse can drag, and there are arrows, name tabs and arrow keys.
 */
export function GameCarousel({ locale, slides }: { locale: SupportedLocale; slides: GameSlide[] }) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; left: number; from: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const [active, setActive] = useState(0);
  const [dragging, setDragging] = useState(false);

  /** Scroll position that centres a slide. */
  const offsetOf = (index: number): number => {
    const track = trackRef.current;
    const slide = track?.children[index] as HTMLElement | undefined;
    if (!track || !slide) return 0;
    return slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
  };

  const goTo = (index: number) => {
    const next = Math.max(0, Math.min(slides.length - 1, index));
    setActive(next);
    trackRef.current?.scrollTo?.({
      left: offsetOf(next),
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  };

  const syncActive = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const centre = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    Array.from(track.children).forEach((child, index) => {
      const el = child as HTMLElement;
      const distance = Math.abs(el.offsetLeft + el.offsetWidth / 2 - centre);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    });
    setActive(best);
  }, []);

  // Keep the chosen name visible in the tab strip without scrolling the page.
  useEffect(() => {
    const strip = tabsRef.current;
    const tab = strip?.children[active] as HTMLElement | undefined;
    if (!strip || !tab) return;
    strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  // Touch swipes on its own; this adds the same gesture for a mouse.
  const handlePointerDown = (evt: ReactPointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    if (evt.pointerType !== "mouse" || evt.button !== 0 || !trackRef.current) return;
    dragRef.current = {
      x: evt.clientX,
      left: trackRef.current.scrollLeft,
      from: active,
      moved: false,
    };
  };

  const handlePointerMove = (evt: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track) return;
    const dx = evt.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      setDragging(true);
      track.setPointerCapture(evt.pointerId);
    }
    track.scrollLeft = drag.left - dx;
  };

  const handlePointerUp = (evt: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag?.moved) return;
    suppressClickRef.current = true;
    setDragging(false);
    const dx = evt.clientX - drag.x;
    goTo(Math.abs(dx) < SWIPE_COMMIT_PX ? drag.from : drag.from - Math.sign(dx));
  };

  const handleKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    if (evt.key !== "ArrowLeft" && evt.key !== "ArrowRight") return;
    evt.preventDefault();
    goTo(active + (evt.key === "ArrowRight" ? 1 : -1));
  };

  return (
    <section
      className="game-carousel"
      aria-roledescription="carousel"
      aria-label={t("games.carousel.label")}
    >
      <div ref={tabsRef} className="game-carousel__tabs">
        {slides.map((slide, index) => (
          <button
            key={slide.key}
            type="button"
            className={`party-chip ${index === active ? "party-chip--active" : ""}`}
            aria-current={index === active ? "true" : undefined}
            onClick={() => goTo(index)}
          >
            {slide.title}
          </button>
        ))}
      </div>

      <div className="game-carousel__stage">
        <button
          type="button"
          className="game-carousel__arrow game-carousel__arrow--prev"
          aria-label={t("games.carousel.prev")}
          disabled={active === 0}
          onClick={() => goTo(active - 1)}
        >
          <PartyIcon name="chevron-left" size={22} />
        </button>
        <div
          ref={trackRef}
          className={`game-carousel__track ${dragging ? "game-carousel__track--dragging" : ""}`}
          tabIndex={0}
          onScroll={() => {
            if (!dragRef.current) syncActive();
          }}
          onKeyDown={handleKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClickCapture={(evt) => {
            // The click that ends a mouse drag must not press the button under it.
            if (!suppressClickRef.current) return;
            suppressClickRef.current = false;
            evt.preventDefault();
            evt.stopPropagation();
          }}
        >
          {slides.map((slide, index) => (
            <div
              key={slide.key}
              className="game-carousel__slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} / ${slides.length}: ${slide.title}`}
            >
              {slide.content}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="game-carousel__arrow game-carousel__arrow--next"
          aria-label={t("games.carousel.next")}
          disabled={active === slides.length - 1}
          onClick={() => goTo(active + 1)}
        >
          <PartyIcon name="chevron-right" size={22} />
        </button>
      </div>
    </section>
  );
}
