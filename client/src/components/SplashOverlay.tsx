import { useEffect, useRef, useState } from "react";

// Strict 24x24 square pixel map matching BlockLog icon.jpg
// W = white checkmark, L = bright green top step, M = mid green body, D = dark green shadow
const LOGO_GRID: string[] = [
  "                        ",
  "                      W ",
  "                     WW ",
  "                    WW  ",
  "                   WW   ",
  "               WW WW    ",
  "                WWW     ",
  "                 W      ",
  "               LLLLMM   ",
  "               MMMMMD   ",
  "             LLLLMMMD   ",
  "             MMMMMMDD   ",
  "           LLLLMMMMMD   ",
  "           MMMMMDDDDD   ",
  "         LLLLMMMDDDDD   ",
  "         MMMMMDDDDDDD   ",
  "       LLLLMMMDDDDDDD   ",
  "       MMMMDDDDDDDDDD   ",
  "     LLLLMMDDDDDDDDDD   ",
  "     MMMMDDDDDDDDDDDD   ",
  "   LLLLMMDDDDDDDDDDDD   ",
  "   MMMMDDDDDDDDDDDDDD   ",
  "   MMMMDDDDDDDDDDDDDD   ",
  "                        ",
];

const COLOR_MAP: Record<string, string> = {
  W: "#f8fafc",
  L: "#2fd155",
  M: "#1ea946",
  D: "#075d24",
};

export default function SplashOverlay({ onDone }: { onDone?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setVisible(false);
      onDone?.();
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setVisible(false);
      onDone?.();
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rows = LOGO_GRID.length;
    const cols = LOGO_GRID[0]!.length;

    const displaySize = Math.min(200, Math.max(150, Math.min(width, height) * 0.42));
    const cell = displaySize / Math.max(rows, cols);
    const totalW = cell * cols;
    const totalH = cell * rows;
    const originX = (width - totalW) / 2;
    const originY = (height - totalH) / 2;

    interface PixelParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      delay: number;
      vRot: number;
    }

    const particles: PixelParticle[] = [];
    for (let r = 0; r < rows; r++) {
      const line = LOGO_GRID[r]!;
      for (let c = 0; c < cols; c++) {
        const ch = line[c];
        if (!ch || ch === " ") continue;
        const color = COLOR_MAP[ch];
        if (!color) continue;

        const x = originX + c * cell;
        const y = originY + r * cell;
        const angle = (Math.random() - 0.5) * Math.PI * 1.5 - Math.PI / 2;
        const speed = 130 + Math.random() * 210;
        const delay = (rows - r) * 14 + c * 7 + Math.random() * 70;

        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          color,
          delay,
          vRot: (Math.random() - 0.5) * 4.5,
        });
      }
    }

    const holdMs = 260;
    const scatterMs = 760;
    const totalDuration = holdMs + scatterMs;
    const startTime = performance.now();
    let rafId = 0;

    function frame(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / totalDuration);

      ctx!.fillStyle = "#0d0f12";
      ctx!.fillRect(0, 0, width, height);

      for (const p of particles) {
        const t = Math.max(0, elapsed - holdMs - p.delay);
        const eased = Math.min(1, t / 540);
        const quad = eased * eased;

        const curX = p.x + p.vx * quad;
        const curY = p.y + p.vy * quad + 110 * quad;
        const curSize = Math.ceil(cell + 0.6) * (1 - eased * 0.58);
        const curAlpha = Math.max(0, 1 - eased * 1.15);

        if (curAlpha <= 0.01) continue;

        ctx!.save();
        ctx!.globalAlpha = curAlpha;
        ctx!.translate(curX + cell / 2, curY + cell / 2);
        ctx!.rotate(p.vRot * eased);
        ctx!.fillStyle = p.color;
        ctx!.fillRect(-curSize / 2, -curSize / 2, curSize, curSize);
        ctx!.restore();
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        setVisible(false);
        onDone?.();
      }
    }

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [onDone]);

  if (!visible) return null;

  return (
    <div
      className="splash-overlay"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "#0d0f12",
        pointerEvents: "none",
      }}
    >
      <canvas ref={canvasRef} style={{ display: "block" }} />
    </div>
  );
}