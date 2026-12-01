import type { CSSProperties } from "react";
import type { TutorialStep } from "./tutorialScripts";

/** CSS-animated illustration of one tutorial step; purely decorative next to the text. */
export function TutorialScene({ step, playing }: { step: TutorialStep; playing: boolean }) {
  const middle = (step.actors.length - 1) / 2;
  return (
    <div
      className={`tutorial-scene tutorial-scene--${step.motion} ${
        playing ? "" : "tutorial-scene--paused"
      }`}
      data-scene={step.id}
      aria-hidden="true"
    >
      <img src={step.backdropUrl} alt="" className="tutorial-scene__bg" />
      <div className="tutorial-scene__sky" />
      <div className="tutorial-scene__cast">
        {step.actors.map((actor, index) => (
          <span
            key={index}
            className="tutorial-scene__actor"
            style={
              {
                "--i": index,
                // Distance from the centre, used to fan cards and gather players.
                "--offset": index - middle,
              } as CSSProperties
            }
          >
            {actor.imageUrl ? (
              <img src={actor.imageUrl} alt="" className="tutorial-scene__portrait" />
            ) : (
              <span className="tutorial-scene__token">{actor.emoji}</span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
