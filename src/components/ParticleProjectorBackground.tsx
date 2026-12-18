import React, { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  initX: number;
  initY: number;
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  radius: number;
  distance: number;
  scale: number;
  startScale: number;
  targetScale: number;
  alpha: number;
  alphaMax: number;
  duration: number;
  elapsed: number;
  kind: 'ring' | 'medium' | 'large';
  color: string;
  coreColor: string;
  areaHeight: number;
  normX: number;
  normY: number;
  spriteKey: string;
}

interface GlowLight {
  ellipseWidth: number;
  ellipseHeight: number;
  alpha: number;
  offsetX: number;
  offsetY: number;
  color: string;
  period: number;
  phase: number;
  driftX: number;
  driftY: number;
  scaleXMin: number;
  scaleXMax: number;
  scaleYMin: number;
  scaleYMax: number;
}

function range(min: number, max: number): number {
  return min + (max - min) * Math.random();
}

function weightedRange(
  from: number,
  to: number,
  bandMin: number,
  bandMax: number,
  strength: number
): number {
  if (from === to) return from;
  if (Math.random() <= strength) {
    return range(bandMin, bandMax);
  }
  return range(from, to);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createBokehSprite(
  radius: number,
  color: string,
  coreColor: string,
  blurFactor: number
): HTMLCanvasElement {
  const pad = Math.ceil(radius * blurFactor * 2.2) + 4;
  const size = (radius + pad) * 2;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return off;

  const cx = size / 2;
  const cy = size / 2;

  // Soft outer halo matching the user's blurred bokeh look
  const outerGrad = octx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius + pad * 0.85);
  outerGrad.addColorStop(0, coreColor);
  outerGrad.addColorStop(0.32, color);
  outerGrad.addColorStop(0.65, `${color}55`);
  outerGrad.addColorStop(1, `${color}00`);
  octx.fillStyle = outerGrad;
  octx.beginPath();
  octx.arc(cx, cy, radius + pad * 0.85, 0, Math.PI * 2);
  octx.fill();

  // Subtle sharper inner disc for crisp "তীক্ষ্ণ" definition
  const innerGrad = octx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.85);
  innerGrad.addColorStop(0, coreColor);
  innerGrad.addColorStop(0.7, `${color}cc`);
  innerGrad.addColorStop(1, `${color}00`);
  octx.fillStyle = innerGrad;
  octx.beginPath();
  octx.arc(cx, cy, radius * 0.85, 0, Math.PI * 2);
  octx.fill();

  return off;
}

export const ParticleProjectorBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);

    // Pre-rendered crisp bokeh sprites mapped to the site's #0B1026 / #42D8D5 / #283E86 / #FF873B palette
    const spriteCache = new Map<string, HTMLCanvasElement>();
    const getSprite = (key: string, radius: number, color: string, coreColor: string, blurFactor: number) => {
      let sprite = spriteCache.get(key);
      if (!sprite) {
        sprite = createBokehSprite(radius, color, coreColor, blurFactor);
        spriteCache.set(key, sprite);
      }
      return sprite;
    };

    const setCanvasSize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    setCanvasSize();

    // Ambient elliptical projector lights harmonized with #0B1026 navy background
    const lights: GlowLight[] = [
      {
        ellipseWidth: 440,
        ellipseHeight: 130,
        alpha: 0.24,
        offsetX: 0,
        offsetY: 0,
        color: '#42D8D5',
        period: 11,
        phase: 0,
        driftX: 36,
        driftY: -22,
        scaleXMin: 1.45,
        scaleXMax: 2.05,
        scaleYMin: 0.78,
        scaleYMax: 1.22,
      },
      {
        ellipseWidth: 380,
        ellipseHeight: 270,
        alpha: 0.28,
        offsetX: -70,
        offsetY: -20,
        color: '#3458B8',
        period: 14,
        phase: 2.1,
        driftX: 110,
        driftY: -45,
        scaleXMin: 1.15,
        scaleXMax: 1.75,
        scaleYMin: 1.1,
        scaleYMax: 1.65,
      },
      {
        ellipseWidth: 180,
        ellipseHeight: 120,
        alpha: 0.14,
        offsetX: 130,
        offsetY: -60,
        color: '#FF873B',
        period: 10,
        phase: 4.3,
        driftX: -140,
        driftY: 42,
        scaleXMin: 1.1,
        scaleXMax: 1.6,
        scaleYMin: 1.0,
        scaleYMax: 1.5,
      },
    ];

    const ringColors = ['#42D8D5', '#6FD2F3', '#7CE8E6', '#A8D8FF'];
    const mediumConfigs = [
      { key: 'med-cyan', color: '#42D8D5', core: '#E6FFFE' },
      { key: 'med-sky', color: '#5EC8F5', core: '#E8F7FF' },
      { key: 'med-blue', color: '#3E6AD8', core: '#D6E6FF' },
      { key: 'med-amber', color: '#FF873B', core: '#FFE7D6' },
    ];
    const largeConfigs = [
      { key: 'lg-cyan', color: '#42D8D5', core: '#BDF7F6' },
      { key: 'lg-blue', color: '#283E86', core: '#6388EC' },
    ];

    // Pre-build sprites once
    mediumConfigs.forEach((c) => getSprite(c.key, 6.5, c.color, c.core, 0.75));
    largeConfigs.forEach((c) => getSprite(c.key, 24, c.color, c.core, 0.85));

    const computeInitPos = (areaHeight: number) => {
      const x = weightedRange(0, width, width * 0.22, width * 0.78, 0.58);
      const y = weightedRange(
        0,
        height,
        (height * (2 - areaHeight / 2)) / 4,
        (height * (2 + areaHeight / 2)) / 4,
        0.74
      );
      return { x, y };
    };

    const pickNextTarget = (p: Particle) => {
      p.startX = p.x;
      p.startY = p.y;
      p.startScale = p.scale;
      p.targetX = range(p.initX - p.distance, p.initX + p.distance);
      p.targetY = range(p.initY - p.distance, p.initY + p.distance);
      p.targetScale = p.kind === 'ring' ? range(0.45, 1.15) : range(0.35, 1.05);
      p.duration = range(2.8, 9.0);
      p.elapsed = 0;
    };

    const particles: Particle[] = [];

    const spawnGroup = (
      kind: 'ring' | 'medium' | 'large',
      count: number,
      radiusMin: number,
      radiusMax: number,
      alphaMax: number,
      areaHeight: number
    ) => {
      for (let i = 0; i < count; i++) {
        const radius = range(radiusMin, radiusMax);
        const { x, y } = computeInitPos(areaHeight);
        let color = ringColors[i % ringColors.length];
        let coreColor = '#FFFFFF';
        let spriteKey = '';

        if (kind === 'medium') {
          // Keep warm orange very subtle (~10%) so cyan/navy remains dominant
          const cfg =
            i % 10 === 0
              ? mediumConfigs[3]
              : mediumConfigs[i % 3];
          color = cfg.color;
          coreColor = cfg.core;
          spriteKey = cfg.key;
        } else if (kind === 'large') {
          const cfg = largeConfigs[i % largeConfigs.length];
          color = cfg.color;
          coreColor = cfg.core;
          spriteKey = cfg.key;
        }

        const p: Particle = {
          x,
          y,
          initX: x,
          initY: y,
          startX: x,
          startY: y,
          targetX: x,
          targetY: y,
          radius,
          distance: radius * (kind === 'ring' ? 5.5 : 3.2),
          scale: range(0.4, 1.0),
          startScale: 0.6,
          targetScale: 1.0,
          alpha: 0,
          alphaMax,
          duration: range(2.8, 8.5),
          elapsed: 0,
          kind,
          color,
          coreColor,
          areaHeight,
          normX: x / width,
          normY: y / height,
          spriteKey,
        };
        pickNextTarget(p);
        // Stagger initial animation phase so the screen starts alive immediately
        p.elapsed = range(0, p.duration * 0.9);
        particles.push(p);
      }
    };

    const isCompact = width < 768;
    spawnGroup('ring', isCompact ? 95 : 175, 1.6, 3.2, 0.48, 0.7);
    spawnGroup('medium', isCompact ? 34 : 60, 4.5, 8.0, 0.35, 1.15);
    spawnGroup('large', isCompact ? 6 : 9, 20, 32, 0.16, 1.15);

    const handleResize = () => {
      const prevW = width;
      const prevH = height;
      setCanvasSize();
      const rx = width / Math.max(1, prevW);
      const ry = height / Math.max(1, prevH);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.initX *= rx;
        p.initY *= ry;
        p.x *= rx;
        p.y *= ry;
        p.startX *= rx;
        p.startY *= ry;
        p.targetX *= rx;
        p.targetY *= ry;
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });

    let isTabVisible = !document.hidden;
    const handleVisibility = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) {
        lastTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let rafId = 0;
    let lastTime = performance.now();
    let totalTime = 0;

    const renderFrame = (now: number) => {
      if (!isTabVisible) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      totalTime += prefersReducedMotion ? dt * 0.12 : dt;

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric depth wash harmonized with #0B1026
      ctx.globalCompositeOperation = 'source-over';
      const bgGrad = ctx.createRadialGradient(
        width * 0.52,
        height * 0.48,
        Math.min(width, height) * 0.05,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.75
      );
      bgGrad.addColorStop(0, 'rgba(28, 48, 108, 0.22)');
      bgGrad.addColorStop(0.55, 'rgba(11, 16, 38, 0.04)');
      bgGrad.addColorStop(1, 'rgba(6, 10, 26, 0.35)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Drifting soft projector light ellipses (screen blending)
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const wave = 0.5 + 0.5 * Math.sin((totalTime / l.period) * Math.PI * 2 + l.phase);
        const cx = width * 0.5 + l.offsetX + l.driftX * (wave - 0.5);
        const cy = height * 0.5 + l.offsetY + l.driftY * (wave - 0.5);
        const sx = l.scaleXMin + (l.scaleXMax - l.scaleXMin) * wave;
        const sy = l.scaleYMin + (l.scaleYMax - l.scaleYMin) * (1 - wave * 0.6);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sx, sy);
        const r = Math.max(l.ellipseWidth, l.ellipseHeight) * 0.5;
        ctx.scale(l.ellipseWidth / (r * 2), l.ellipseHeight / (r * 2));
        const lg = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
        lg.addColorStop(0, `${l.color}${Math.round(l.alpha * 255).toString(16).padStart(2, '0')}`);
        lg.addColorStop(0.45, `${l.color}${Math.round(l.alpha * 0.42 * 255).toString(16).padStart(2, '0')}`);
        lg.addColorStop(1, `${l.color}00`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Additive particles
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.elapsed += prefersReducedMotion ? dt * 0.12 : dt;
        const progress = Math.min(1, p.elapsed / p.duration);
        const eased = easeInOutCubic(progress);

        p.x = p.startX + (p.targetX - p.startX) * eased;
        p.y = p.startY + (p.targetY - p.startY) * eased;
        p.scale = p.startScale + (p.targetScale - p.startScale) * eased;
        // Smooth fade-in then fade-out pulse like TweenMax yoyo
        p.alpha = Math.sin(progress * Math.PI) * p.alphaMax;

        if (progress >= 1) {
          pickNextTarget(p);
        }

        if (p.alpha < 0.008) continue;

        ctx.globalAlpha = p.alpha;

        if (p.kind === 'ring') {
          const r = p.radius * p.scale;
          // Sharp crisp ring stroke
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();

          // Tiny razor-sharp center glint on slightly larger rings for extra crispness
          if (r > 1.8) {
            ctx.fillStyle = '#E6FFFE';
            ctx.globalAlpha = p.alpha * 0.55;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 0.75, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          const sprite = spriteCache.get(p.spriteKey);
          if (!sprite) continue;
          const baseRadius = p.kind === 'medium' ? 6.5 : 24;
          const drawScale = (p.radius / baseRadius) * p.scale;
          const dw = sprite.width * drawScale;
          const dh = sprite.height * drawScale;
          ctx.drawImage(sprite, p.x - dw * 0.5, p.y - dh * 0.5, dw, dh);

          // Crisp rim highlight on large bokeh orbs
          if (p.kind === 'large') {
            ctx.globalAlpha = p.alpha * 0.35;
            ctx.strokeStyle = p.coreColor;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * p.scale * 0.78, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      id="projector"
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
};
