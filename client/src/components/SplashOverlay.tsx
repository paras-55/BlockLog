import { useEffect, useMemo, useState } from "react";

interface Block {
  id: string;
  col: number;
  row: number;
  color: string;
  tx: number;
  ty: number;
  rot: number;
  delay: number;
}

const GRID_SIZE = 7;

// 7x7 pixel staircase matching BlockLog's brand mark
const LOGO_BLOCKS: Array<{ col: number; row: number; color: string }> = [
  // Step 1 (bottom-left)
  { col: 0, row: 5, color: "#15803d" },
  { col: 0, row: 6, color: "#166534" },
  { col: 1, row: 5, color: "#16a34a" },
  { col: 1, row: 6, color: "#15803d" },

  // Step 2
  { col: 2, row: 4, color: "#22c55e" },
  { col: 2, row: 5, color: "#16a34a" },
  { col: 2, row: 6, color: "#15803d" },

  // Step 3
  { col: 3, row: 3, color: "#22c55e" },
  { col: 3, row: 4, color: "#16a34a" },
  { col: 3, row: 5, color: "#15803d" },
  { col: 3, row: 6, color: "#166534" },

  // Step 4
  { col: 4, row: 2, color: "#4ade80" },
  { col: 4, row: 3, color: "#22c55e" },
  { col: 4, row: 4, color: "#16a34a" },
  { col: 4, row: 5, color: "#15803d" },

  // Step 5 (top-right accent)
  { col: 5, row: 1, color: "#4ade80" },
  { col: 5, row: 2, color: "#22c55e" },
  { col: 5, row: 3, color: "#16a34a" },
  { col: 6, row: 0, color: "#86efac" },
  { col: 6, row: 1, color: "#4ade80" },
];

const SESSION_KEY = "blocklog_splash_played";

export default function SplashOverlay({ onDone }: { onDone?: () => void }) {
  const [phase, setPhase] = useState<"hold" | "scatter" | "done">(() => {
    if (typeof window === "undefined") return "done";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const alreadyPlayed = window.sessionStorage.getItem(SESSION_KEY) === "1";
    return reduced || alreadyPlayed ? "done" : "hold";
  });

  const blocks = useMemo<Block[]>(() => {
    const center = (GRID_SIZE - 1) / 2;
    return LOGO_BLOCKS.map((b, idx) => {
      const dx = b.col - center;
      const dy = b.row - center;
      // Deterministic scatter angles so it looks intentional, not noisy
      const angle = Math.atan2(dy, dx) + ((idx % 5) - 2) * 0.14;
      const distance = 90 + (idx % 4) * 32;
      return {
        id: `${b.col}-${b.row}`,
        col: b.col,
        row: b.row,
        color: b.color,
        tx: Math.round(Math.cos(angle) * distance),
        ty: Math.round(Math.sin(angle) * distance - 24),
        rot: ((idx % 2 === 0 ? 1 : -1) * (18 + (idx % 4) * 14)),
        delay: Math.round((GRID_SIZE - 1 - b.row + b.col) * 16),
      };
    });
  }, []);

  useEffect(() => {
    if (phase === "done") {
      onDone?.();
      return;
    }

    window.sessionStorage.setItem(SESSION_KEY, "1");

    const scatterTimer = window.setTimeout(() => {
      setPhase("scatter");
    }, 380);

    const doneTimer = window.setTimeout(() => {
      setPhase("done");
      onDone?.();
    }, 1050);

    return () => {
      window.clearTimeout(scatterTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  if (phase === "done") return null;

  return (
    <div
      className={`splash-overlay${phase === "scatter" ? " is-scattering" : ""}`}
      aria-hidden="true"
    >
      <div className="splash-brand">
        <div className="splash-grid">
          {blocks.map((block) => (
            <span
              key={block.id}
              className="splash-block"
              style={
                {
                  gridColumn: block.col + 1,
                  gridRow: block.row + 1,
                  backgroundColor: block.color,
                  "--tx": `${block.tx}px`,
                  "--ty": `${block.ty}px`,
                  "--rot": `${block.rot}deg`,
                  "--delay": `${block.delay}ms`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
        <span className="splash-wordmark">BlockLog</span>
      </div>
    </div>
  );
}