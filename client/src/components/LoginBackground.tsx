import { useEffect, useRef } from "react";

interface Cell {
  col: number;
  row: number;
  phase: number;
  speed: number;
  intensity: number;
}

const CELL_SIZE = 38;
const CELL_GAP = 10;
const STEP = CELL_SIZE + CELL_GAP;

export default function LoginBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let cells: Cell[] = [];
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;

    function buildGrid() {
      const cols = Math.ceil(width / STEP) + 2;
      const rows = Math.ceil(height / STEP) + 2;
      const next: Cell[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const seed = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453;
          const rand = seed - Math.floor(seed);
          next.push({
            col: c,
            row: r,
            phase: rand * Math.PI * 2,
            speed: 0.35 + rand * 0.55,
            intensity: rand > 0.72 ? 0.45 + rand * 0.55 : rand * 0.22,
          });
        }
      }
      cells = next;
    }

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildGrid();
    }

    function onPointerMove(e: PointerEvent) {
      if (width === 0 || height === 0) return;
      targetX = ((e.clientX / width) - 0.5) * -18;
      targetY = ((e.clientY / height) - 0.5) * -18;
    }

    function drawRoundedRect(x: number, y: number, w: number, h: number, r: number) {
      ctx!.beginPath();
      ctx!.moveTo(x + r, y);
      ctx!.lineTo(x + w - r, y);
      ctx!.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx!.lineTo(x + w, y + h - r);
      ctx!.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx!.lineTo(x + r, y + h);
      ctx!.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx!.lineTo(x, y + r);
      ctx!.quadraticCurveTo(x, y, x + r, y);
      ctx!.closePath();
    }

    function render(now: number) {
      const t = now * 0.001;
      pointerX += (targetX - pointerX) * 0.05;
      pointerY += (targetY - pointerY) * 0.05;

      ctx!.clearRect(0, 0, width, height);

      const offsetY = prefersReduced ? 0 : (t * 8) % STEP;
      const cx = width / 2;
      const cy = height / 2;
      const maxDist = Math.hypot(cx, cy) || 1;

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (!cell) continue;

        const x = (cell.col - 1) * STEP + pointerX;
        const y = (cell.row - 1) * STEP - offsetY + pointerY;

        const dist = Math.hypot(x + CELL_SIZE / 2 - cx, y + CELL_SIZE / 2 - cy) / maxDist;
        const vignette = Math.max(0, 1 - dist * 1.15);
        const pulse = prefersReduced
          ? 0.5
          : (Math.sin(t * cell.speed + cell.phase) + 1) * 0.5;
        const alpha = (0.03 + pulse * cell.intensity * 0.24) * (0.35 + vignette * 0.65);

        drawRoundedRect(x, y, CELL_SIZE, CELL_SIZE, 8);

        if (cell.intensity > 0.45 && pulse > 0.45) {
          ctx!.fillStyle = `rgba(34, 197, 94, ${alpha.toFixed(3)})`;
          ctx!.fill();
          ctx!.strokeStyle = `rgba(74, 222, 128, ${(alpha * 1.15).toFixed(3)})`;
          ctx!.lineWidth = 1;
          ctx!.stroke();
        } else {
          ctx!.fillStyle = `rgba(148, 163, 184, ${(alpha * 0.35).toFixed(3)})`;
          ctx!.fill();
        }
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(render);
      }
    }

    resize();
    window.addEventListener("resize", resize);
    if (!prefersReduced) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      rafId = window.requestAnimationFrame(render);
    } else {
      render(0);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <div className="login-bg" aria-hidden="true">
      <canvas ref={canvasRef} className="login-bg-canvas" />
      <div className="login-bg-glow" />
    </div>
  );
}