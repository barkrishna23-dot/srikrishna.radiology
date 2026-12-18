import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export const Hero3DScanner: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isPlaying] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true
  );
  const [hasWebGlError, setHasWebGlError] = useState(false);
  const animFrameId = useRef<number | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer | null = null;
    const container = containerRef.current;
    const canvas = canvasRef.current;

    try {
      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const scene = new THREE.Scene();
      const initW = Math.max(1, container.clientWidth);
      const initH = Math.max(1, container.clientHeight);
      const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 400);
      camera.position.set(0, 0, initW < initH ? 8.2 : 7.4);

      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(initW, initH, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setClearColor(0x000000, 0);

      // Centered small-scale Network Globe group
      const globe = new THREE.Group();
      const tiltG = new THREE.Group();
      tiltG.add(globe);
      tiltG.position.set(0, -0.05, 0);
      scene.add(tiltG);

      const hs = (x: number, y: number, z: number) => {
        const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
        return s - Math.floor(s);
      };
      const vn = (x: number, y: number, z: number) => {
        const ix = Math.floor(x),
          iy = Math.floor(y),
          iz = Math.floor(z),
          fx = x - ix,
          fy = y - iy,
          fz = z - iz;
        const u = fx * fx * (3 - 2 * fx),
          v = fy * fy * (3 - 2 * fy),
          w = fz * fz * (3 - 2 * fz);
        const L = (a: number, b: number, k: number) => a + (b - a) * k;
        return L(
          L(
            L(hs(ix, iy, iz), hs(ix + 1, iy, iz), u),
            L(hs(ix, iy + 1, iz), hs(ix + 1, iy + 1, iz), u),
            v
          ),
          L(
            L(hs(ix, iy, iz + 1), hs(ix + 1, iy, iz + 1), u),
            L(hs(ix, iy + 1, iz + 1), hs(ix + 1, iy + 1, iz + 1), u),
            v
          ),
          w
        );
      };

      const RAD = 1.65;
      const NC = 5200;
      const keep: number[] = [];
      const ga = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < NC; i++) {
        const y = 1 - (i / (NC - 1)) * 2;
        const r = Math.sqrt(1 - y * y);
        const th = ga * i;
        const x = Math.cos(th) * r;
        const z = Math.sin(th) * r;
        const n =
          vn(x * 1.7 + 5, y * 1.7 + 1, z * 1.7 + 3) * 0.65 +
          vn(x * 4 + 9, y * 4, z * 4) * 0.35;
        if (n > 0.5 || Math.random() < 0.04) {
          keep.push(x * RAD, y * RAD, z * RAD);
        }
      }

      const PU = {
        uC: { value: new THREE.Color('#42D8D5') },
        uS: { value: 1.05 },
        uPR: { value: renderer.getPixelRatio() },
      };
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
      globe.add(
        new THREE.Points(
          pg,
          new THREE.ShaderMaterial({
            uniforms: PU,
            transparent: true,
            depthWrite: false,
            vertexShader:
              'uniform float uS,uPR;varying float vF;void main(){vec3 n=normalize(normalMatrix*normalize(position));vF=smoothstep(-.3,.5,n.z);vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=uS*uPR*(20./-mv.z);}',
            fragmentShader:
              'uniform vec3 uC;varying float vF;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(uC,(1.-smoothstep(.3,.5,d))*mix(.16,1.,vF));}',
          })
        )
      );

      const IU = {
        uBg: { value: new THREE.Color('#0B1026') },
        uA: { value: new THREE.Color('#283E86') },
      };
      globe.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(RAD * 0.985, 56, 28),
          new THREE.ShaderMaterial({
            uniforms: IU,
            vertexShader:
              'varying vec3 vN;void main(){vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
            fragmentShader:
              'uniform vec3 uBg,uA;varying vec3 vN;void main(){float f=pow(1.-max(vN.z,0.),2.5);gl_FragColor=vec4(mix(uBg*1.25,uA,f*.85),1.);}',
          })
        )
      );

      const atm = new THREE.Mesh(
        new THREE.SphereGeometry(RAD * 1.22, 56, 28),
        new THREE.ShaderMaterial({
          uniforms: IU,
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader:
            'varying vec3 vN;void main(){vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader:
            'uniform vec3 uA;varying vec3 vN;void main(){float i=pow(clamp(.72+vN.z,0.,1.),3.5);gl_FragColor=vec4(uA*i*1.35,1.);}',
        })
      );
      tiltG.add(atm);

      const AU = {
        uT: { value: 0 },
        uC: { value: new THREE.Color('#FF873B') },
      };
      const arcMat = new THREE.ShaderMaterial({
        uniforms: AU,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'attribute float aU,aO;varying float vU,vO;void main(){vU=aU;vO=aO;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'uniform vec3 uC;uniform float uT;varying float vU,vO;void main(){float h=fract(uT*.22+vO)*1.4-.2;float d=h-vU;float tr=d>0.?exp(-d*7.):0.;tr*=step(d,.6);float a=.15+tr*1.25;gl_FragColor=vec4(mix(uC,vec3(1.),tr*.35)*a,1.);}',
      });
      const endMat = new THREE.ShaderMaterial({
        uniforms: { uC: AU.uC, uT: AU.uT, uPR: PU.uPR },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'uniform float uPR,uT;attribute float aO;varying float vP;void main(){vP=.5+.5*sin(uT*3.+aO*30.);vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=uPR*(65.+vP*45.)/-mv.z;}',
        fragmentShader:
          'uniform vec3 uC;varying float vP;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.0,d)*.6+(1.-smoothstep(.0,.05,abs(d-.25-vP*.15)))*.5;gl_FragColor=vec4(uC*a,1.);}',
      });

      const buildArcs = (n: number) => {
        const p: number[] = [];
        const u: number[] = [];
        const o: number[] = [];
        const ep: number[] = [];
        const eo: number[] = [];
        const S = 44;
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const prev = new THREE.Vector3();
        const countPts = keep.length / 3;
        let created = 0;
        let attempts = 0;

        while (created < n && attempts < n * 10 && countPts > 1) {
          attempts++;
          const i = Math.floor(Math.random() * countPts);
          const j = Math.floor(Math.random() * countPts);
          a.fromArray(keep, i * 3).normalize();
          b.fromArray(keep, j * 3).normalize();
          const ang = a.angleTo(b);
          if (ang < 0.3 || ang > 2.4) continue;

          const off = Math.random();
          let hasPrev = false;
          const sinAng = Math.sin(ang);
          for (let s = 0; s <= S; s++) {
            const tt = s / S;
            const sa = Math.sin((1 - tt) * ang) / sinAng;
            const sb = Math.sin(tt * ang) / sinAng;
            c.copy(a)
              .multiplyScalar(sa)
              .addScaledVector(b, sb)
              .normalize()
              .multiplyScalar(RAD * (1 + Math.sin(Math.PI * tt) * (0.08 + ang * 0.12)));
            if (hasPrev) {
              p.push(prev.x, prev.y, prev.z, c.x, c.y, c.z);
              u.push((s - 1) / S, tt);
              o.push(off, off);
            }
            prev.copy(c);
            hasPrev = true;
          }
          ep.push(a.x * RAD, a.y * RAD, a.z * RAD, b.x * RAD, b.y * RAD, b.z * RAD);
          eo.push(off, off + 0.5);
          created++;
        }

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 1));
        g.setAttribute('aO', new THREE.Float32BufferAttribute(o, 1));
        const arcs = new THREE.LineSegments(g, arcMat);

        const eg = new THREE.BufferGeometry();
        eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
        eg.setAttribute('aO', new THREE.Float32BufferAttribute(eo, 1));
        const ends = new THREE.Points(eg, endMat);

        globe.add(arcs, ends);
      };

      buildArcs(22);

      // Pointer parallax scoped to container
      const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
      const handlePointerMove = (e: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        ptr.tx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        ptr.ty = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
      };
      const handlePointerLeave = () => {
        ptr.tx = 0;
        ptr.ty = 0;
      };
      container.addEventListener('pointermove', handlePointerMove);
      container.addEventListener('pointerleave', handlePointerLeave);

      let isVisible = true;
      let isInViewport = true;
      const handleVisibilityChange = () => {
        isVisible = !document.hidden;
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      const intersectionObserver =
        typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver((entries) => {
              isInViewport = entries.some((e) => e.isIntersecting);
            })
          : null;
      intersectionObserver?.observe(container);

      let t = 0;
      let rotY = 0;
      let last = performance.now();
      const motionScale = prefersReducedMotion ? 0.15 : 1;

      const afterDraw = (cb: () => void) => {
        if (!renderer) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl.fenceSync) {
          animFrameId.current = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            animFrameId.current = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            animFrameId.current = window.setTimeout(cb, 80);
          }
        };
        animFrameId.current = window.setTimeout(poll, 5);
      };

      const render = (now = performance.now()) => {
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;

        if (isPlaying && isVisible && isInViewport) {
          const k = Math.min(1, dt * 4);
          ptr.x += (ptr.tx - ptr.x) * k;
          ptr.y += (ptr.ty - ptr.y) * k;
          t += dt * motionScale;
          AU.uT.value = t;
          rotY += dt * 0.4 * 0.35 * motionScale;
          globe.rotation.y = rotY + ptr.x * 0.6;
          tiltG.rotation.x = 0.4 * 0.5 - ptr.y * 0.25;
          tiltG.rotation.z = 0.4 * 0.18;
          renderer?.render(scene, camera);
        } else if (!isPlaying) {
          tiltG.rotation.x = 0.4 * 0.5;
          tiltG.rotation.z = 0.4 * 0.18;
          renderer?.render(scene, camera);
        }

        if (isSoftwareGl) {
          afterDraw(() => render(performance.now()));
        } else {
          animFrameId.current = requestAnimationFrame(render);
        }
      };

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(() => render(performance.now()));
      } else {
        animFrameId.current = requestAnimationFrame(render);
      }

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0 && renderer) {
            const aspect = width / height;
            camera.aspect = aspect;
            camera.position.z = aspect < 1 ? 8.2 : 7.4;
            camera.updateProjectionMatrix();
            renderer.setSize(width, height, false);
            PU.uPR.value = renderer.getPixelRatio();
          }
        }
      });
      resizeObserver.observe(container);

      return () => {
        if (animFrameId.current) {
          cancelAnimationFrame(animFrameId.current);
          clearTimeout(animFrameId.current);
        }
        container.removeEventListener('pointermove', handlePointerMove);
        container.removeEventListener('pointerleave', handlePointerLeave);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        intersectionObserver?.disconnect();
        resizeObserver.disconnect();

        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => m.dispose());
          }
        });
        renderer?.dispose();
      };
    } catch (err) {
      console.warn('Three.js initialization fallback triggered:', err);
      setHasWebGlError(true);
    }
  }, [isPlaying]);

  return (
    <div className="relative w-full">
      <div aria-hidden="true" className="backlight-glow" />
      <div
        id="radiology-3d-scanner-container"
        ref={containerRef}
        className="relative z-10 w-full h-[320px] sm:h-[400px] lg:h-[460px] rounded-2xl bg-[#11162C]/85 border border-[#20284A] overflow-hidden group select-none shadow-2xl"
        aria-label="3D Medical Imaging CT/MRI Scanner Presentation"
      >
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-radial from-[#1A254D]/50 via-transparent to-transparent pointer-events-none" />

      {/* Floating Modality Labels */}
      <div className="absolute top-4 left-4 flex flex-wrap gap-2 z-10 pointer-events-none">
        <span
          className="hero-chip-float px-2.5 py-1 rounded-md bg-[#0B1026]/80 backdrop-blur-md border border-[#42D8D5]/40 text-[#42D8D5] font-mono-tech text-xs tracking-wider shadow-sm"
          style={{ animationDelay: '0s' }}
        >
          MRI
        </span>
        <span
          className="hero-chip-float px-2.5 py-1 rounded-md bg-[#0B1026]/80 backdrop-blur-md border border-[#FF873B]/40 text-[#FF873B] font-mono-tech text-xs tracking-wider shadow-sm"
          style={{ animationDelay: '0.7s' }}
        >
          CT
        </span>
        <span
          className="hero-chip-float px-2.5 py-1 rounded-md bg-[#0B1026]/80 backdrop-blur-md border border-[#42D8D5]/40 text-[#42D8D5] font-mono-tech text-xs tracking-wider shadow-sm"
          style={{ animationDelay: '1.4s' }}
        >
          DIGITAL X-RAY
        </span>
        <span
          className="hero-chip-float px-2.5 py-1 rounded-md bg-[#0B1026]/80 backdrop-blur-md border border-[#E44CA5]/40 text-[#E44CA5] font-mono-tech text-xs tracking-wider shadow-sm"
          style={{ animationDelay: '2.1s' }}
        >
          PACS
        </span>
      </div>

      {/* WebGL Canvas or SVG Fallback */}
      {!hasWebGlError ? (
        <canvas
          ref={canvasRef}
          className="w-full h-full block cursor-grab active:cursor-grabbing"
        />
      ) : (
        /* Static SVG Fallback */
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
          <svg viewBox="0 0 200 200" className="w-48 h-48 drop-shadow-xl" fill="none">
            <circle cx="100" cy="100" r="80" stroke="#151D38" strokeWidth="24" />
            <circle cx="100" cy="100" r="70" stroke="#42D8D5" strokeWidth="3" opacity="0.8" />
            <circle cx="100" cy="100" r="86" stroke="#FF873B" strokeWidth="2" strokeDasharray="40 180" />
            <rect x="60" y="110" width="80" height="12" rx="4" fill="#20284A" />
            <line x1="100" y1="40" x2="100" y2="160" stroke="#42D8D5" strokeWidth="2" strokeDasharray="4 4" />
            <circle cx="100" cy="100" r="30" fill="#42D8D5" fillOpacity="0.15" />
          </svg>
          <span className="text-xs font-mono-tech text-[#42D8D5] mt-2">
            CT / MRI Modality Architecture (Static View)
          </span>
        </div>
      )}
      </div>
    </div>
  );
};
