import { useEffect, useRef, useState } from "react";

// Match the exact src used by your <img className="brand-logo" /> in App.tsx / index.html
const LOGO_SRC = "/logo.png";

export default function SplashOverlay({
  onDone,
}: {
  onDone?: () => void;
}) {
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

    let cancelled = false;
    let rafId = 0;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = LOGO_SRC;

    img.onload = () => {
      if (cancelled) return;

      const grid = 14; // 14x14 crisp pixel grid matching the real logo
      const off = document.createElement("canvas");
      off.width = grid;
      off.height = grid;
      const offCtx = off.getContext("2d");
      if (!offCtx) {
        setVisible(false);
        onDone?.();
        return;
      }

      offCtx.drawImage(img, 0, 0, grid, grid);
      const imageData = offCtx.getImageData(0, 0, grid, grid).data;

      const displaySize = Math.min(112, Math.max(84, Math.min(width, height) * 0.24));
      const blockSize = displaySize / grid;
      const gap = Math.max(0.8, blockSize * 0.14);
      const drawSize = blockSize - gap;
      const originX = (width - displaySize) / 2;
      const originY = (height - displaySize) / 2;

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

      for (let row = 0; row < grid; row++) {
        for (let col = 0; col < grid; col++) {
          const i = (row * grid + col) * 4;
          const r = imageData[i] ?? 0;
          const g = imageData[i + 1] ?? 0;
          const b = imageData[i + 2] ?? 0;
          const a = imageData[i + 3] ?? 0;

          if (a < 25) continue;

          const x = originX + col * blockSize;
          const y = originY + row * blockSize;
          const angle = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI / 2;
          const speed = 100 + Math.random() * 190;

          particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 35,
            color: `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(2)})`,
            delay: (row + col) * 18 + Math.random() * 80,
            vRot: (Math.random() - 0.5) * 4.2,
          });
        }
      }

      const startTime = performance.now();
      const totalDuration = 950;

      function frame(now: number) {
        if (cancelled) return;
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / totalDuration);

        ctx!.clearRect(0, 0, width, height);

        for (const p of particles) {
          const localT = Math.max(0, (elapsed - p.delay) / 680);
          const eased = Math.min(1, localT);
          const curX = p.x + p.vx * eased * eased;
          const curY = p.y + p.vy * eased * eased + 90 * eased * eased;
          const curSize = drawSize * (1 - eased * 0.55);
          const curAlpha = Math.max(0, 1 - eased * 1.15);

          if (curAlpha <= 0.01) continue;

          ctx!.save();
          ctx!.globalAlpha = curAlpha;
          ctx!.translate(curX + drawSize / 2, curY + drawSize / 2);
          ctx!.rotate(p.vRot * eased);
          ctx!.fillStyle = p.color;
          ctx!.beginPath();
          ctx!.roundRect(-curSize / 2, -curSize / 2, curSize, curSize, Math.max(1, curSize * 0.22));
          ctx!.fill();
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
    };

    img.onerror = () => {
      if (cancelled) return;
      setVisible(false);
      onDone?.();
    };

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [onDone]);

  if (!visible) return null;

  return (
    <div
      className="splash-overlay"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "var(--bg)",
        pointerEvents: "none",
      }}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}