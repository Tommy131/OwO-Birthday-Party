import { useEffect, useState } from "react";

const SPARK_POSITIONS = [
  { left: "12%", delay: "0.05s", tone: "primary" },
  { left: "24%", delay: "0.14s", tone: "amber" },
  { left: "36%", delay: "0.09s", tone: "primary" },
  { left: "48%", delay: "0.22s", tone: "amber" },
  { left: "61%", delay: "0.06s", tone: "primary" },
  { left: "73%", delay: "0.18s", tone: "amber" },
  { left: "84%", delay: "0.11s", tone: "primary" },
  { left: "91%", delay: "0.24s", tone: "amber" },
] as const;

export function PartyIntroStage() {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return false;
    }
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return false;
    }
    return true;
  });

  useEffect(() => {
    if (!visible) {
      return;
    }
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 980);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <div className="party-intro-stage" aria-hidden="true">
      <div className="party-intro-stage__backdrop" />
      <div className="party-intro-stage__scanline" />
      <div className="party-intro-stage__core">
        <div className="party-intro-stage__ring" />
        <div className="party-intro-stage__badge party-mono">
          <span>OWO // PARTY OS</span>
        </div>
      </div>
      <div className="party-intro-stage__sparks">
        {SPARK_POSITIONS.map((spark, index) => (
          <span
            key={index}
            className={`party-intro-spark party-intro-spark--${spark.tone}`}
            style={{ left: spark.left, animationDelay: spark.delay }}
          />
        ))}
      </div>
    </div>
  );
}
