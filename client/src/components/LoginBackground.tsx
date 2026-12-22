import { useEffect, useRef } from "react";

const CELL_SIZE = 38;
const CELL_GAP = 10;
const STEP = CELL_SIZE + CELL_GAP;
const SCROLL_SPEED = 14; // pixels per second (slow, steady glide)

function hash2D(col: number, row: number): number {
  const s = Math.sin(col * 127.1 + row * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export default function LoginBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastTime = performance.now();
    let scrollY = 0;
    let elapsed = 0;

    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function onPointerMove(e: PointerEvent) {
      if (width === 0 || height === 0) return;
      targetX = (e.clientX / width - 0.5) * -16;
      targetY = (e.clientY / height - 0.5) * -16;
    }

    function render(now: number) {
      // Clamp dt so switching tabs never causes a sudden jump
      const dt = Math.min((now - lastTime) * 0.001, 0.05);
      lastTime = now;

      if (!prefersReduced) {
        scrollY += SCROLL_SPEED * dt;
        elapsed += dt;
      }

      pointerX += (targetX - pointerX) * 0.05;
      pointerY += (targetY - pointerY) * 0.05;

      ctx!.clearRect(0, 0, width, height);

      const baseRow = Math.floor(scrollY / STEP);
      const subY = scrollY - baseRow * STEP;

      const cols = Math.ceil(width / STEP) + 3;
      const rows = Math.ceil(height / STEP) + 3;

      const cx = width / 2;
      const cy = height / 2;
      const maxDist = Math.hypot(cx, cy) || 1;

      for (let r = -1; r < rows; r++) {
        const worldRow = baseRow + r;
        const y = r * STEP - subY + pointerY;

        for (let c = -1; c < cols; c++) {
          const x = c * STEP + pointerX;
          const rand = hash2D(c, worldRow);

          const dist = Math.hypot(x + CELL_SIZE / 2 - cx, y + CELL_SIZE / 2 - cy) / maxDist;
          const vignette = Math.max(0, 1 - dist * 1.1);

          // Each block owns its own stable phase & speed forever
          const phase = rand * Math.PI * 2;
          const speed = 0.45 + rand * 0.55;
          const wave = prefersReduced ? 0.55 : (Math.sin(elapsed * speed + phase) + 1) * 0.5;

          const isActiveBlock = rand > 0.68;
          const alpha = (0.04 + wave * (isActiveBlock ? 0.24 : 0.06)) * (0.3 + vignette * 0.7);

          drawRoundedRect(ctx!, x, y, CELL_SIZE, CELL_SIZE, 8);

          if (isActiveBlock) {
            ctx!.fillStyle = `rgba(34, 197, 94, ${alpha.toFixed(3)})`;
            ctx!.fill();
            ctx!.strokeStyle = `rgba(74, 222, 128, ${(alpha * 1.1).toFixed(3)})`;
            ctx!.lineWidth = 1;
            ctx!.stroke();
          } else {
            ctx!.fillStyle = `rgba(148, 163, 184, ${(alpha * 0.45).toFixed(3)})`;
            ctx!.fill();
          }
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
      render(performance.now());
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