import { useEffect, useRef, useState } from "react";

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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 4x4 stepped BlockLog emblem rendered directly as particles (no static image before it)
    const blockSize = Math.min(26, Math.max(16, Math.floor(Math.min(width, height) * 0.055)));
    const gap = Math.round(blockSize * 0.22);
    const gridCount = 4;
    const totalSize = gridCount * blockSize + (gridCount - 1) * gap;
    const originX = (width - totalSize) / 2;
    const originY = (height - totalSize) / 2;

    const palette = [
      "#22c55e",
      "#16a34a",
      "#4ade80",
      "#15803d",
      "#86efac",
    ];

    interface BlockParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      color: string;
      delay: number;
      alpha: number;
      rot: number;
      vRot: number;
    }

    const particles: BlockParticle[] = [];
    for (let row = 0; row < gridCount; row++) {
      for (let col = 0; col < gridCount; col++) {
        // Stepped diagonal fill matching the BlockLog mark
        const isLit = row + col >= gridCount - 1;
        const x = originX + col * (blockSize + gap);
        const y = originY + row * (blockSize + gap);
        const angle = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI / 2;
        const speed = 110 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 35,
          size: blockSize,
          color: isLit
            ? palette[(row + col) % palette.length]!
            : "rgba(255,255,255,0.12)",
          delay: (row + col) * 45 + Math.random() * 70,
          alpha: 1,
          rot: 0,
          vRot: (Math.random() - 0.5) * 4.5,
        });
      }
    }

    const startTime = performance.now();
    const totalDuration = 950;
    let rafId = 0;

    function frame(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / totalDuration);

      ctx!.clearRect(0, 0, width, height);

      for (const p of particles) {
        const localT = Math.max(0, (elapsed - p.delay) / 680);
        const eased = Math.min(1, localT);
        const curX = p.x + p.vx * eased * eased;
        const curY = p.y + p.vy * eased * eased + 90 * eased * eased;
        const curSize = p.size * (1 - eased * 0.55);
        const curAlpha = Math.max(0, 1 - eased * 1.15);

        if (curAlpha <= 0.01) continue;

        ctx!.save();
        ctx!.globalAlpha = curAlpha;
        ctx!.translate(curX + p.size / 2, curY + p.size / 2);
        ctx!.rotate(p.vRot * eased);
        ctx!.fillStyle = p.color;
        ctx!.beginPath();
        const r = Math.max(2, curSize * 0.2);
        ctx!.roundRect(-curSize / 2, -curSize / 2, curSize, curSize, r);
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
        zIndex: 9999,
        background: "var(--bg)",
        pointerEvents: "none",
      }}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}