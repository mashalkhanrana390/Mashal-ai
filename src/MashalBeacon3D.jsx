import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

function shouldUseStaticFallback() {
  if (typeof window === 'undefined') return true;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    if (cores <= 2 || mem <= 2) return true;
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    return !gl;
  } catch {
    return true;
  }
}

function StaticBeacon({ className = '' }) {
  return (
    <svg
      className={`beacon-static ${className}`}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Mashal AI emblem"
    >
      <defs>
        <radialGradient id="mashalOrbGrad" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
          <stop offset="26%" stopColor="#38BDF8" />
          <stop offset="56%" stopColor="#818CF8" />
          <stop offset="82%" stopColor="#E879F9" />
          <stop offset="100%" stopColor="#F472B6" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="100" rx="74" ry="26" transform="rotate(-22 100 100)" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.4" />
      <ellipse cx="100" cy="100" rx="64" ry="22" transform="rotate(28 100 100)" stroke="#818CF8" strokeOpacity="0.4" strokeWidth="1.4" />
      <circle cx="100" cy="100" r="44" fill="url(#mashalOrbGrad)" />
    </svg>
  );
}

export default function MashalBeacon3D({ theme = 'light' }) {
  const hostRef = useRef(null);
  const [fallback, setFallback] = useState(shouldUseStaticFallback);
  const materialRefs = useRef({ ringA: null, ringB: null, edge: null });

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = () => setFallback(shouldUseStaticFallback());
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const { ringA, edge } = materialRefs.current;
    const isDark = theme === 'dark';
    if (ringA) ringA.color.set(isDark ? '#ECEDEF' : '#18181B');
    if (edge) edge.color.set(isDark ? '#ECEDEF' : '#18181B');
  }, [theme]);

  useEffect(() => {
    if (fallback || !hostRef.current) return undefined;
    const container = hostRef.current;
    const width = 160;
    const height = 148;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFallback(true);
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.set(0, 0.1, 5.1);

    const isDark = theme === 'dark';

    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.45);
    keyLight.position.set(3.2, 4.5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xf472b6, 1.25);
    rimLight.position.set(-3.2, -2.2, -1.5);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);

    // Iridescent faceted core + translucent outer shell matching the glowing orb palette
    const outerGeo = new THREE.IcosahedronGeometry(0.96, 1);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x818cf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.35,
      transparent: true,
      opacity: 0.42,
      flatShading: true
    });
    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    group.add(outerMesh);

    const edgeGeo = new THREE.EdgesGeometry(outerGeo);
    const edgeMat = new THREE.LineBasicMaterial({
      color: isDark ? '#ECEDEF' : '#18181B',
      transparent: true,
      opacity: isDark ? 0.22 : 0.12
    });
    outerMesh.add(new THREE.LineSegments(edgeGeo, edgeMat));

    const innerGeo = new THREE.SphereGeometry(0.54, 24, 24);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0x818cf8,
      emissiveIntensity: 0.65,
      roughness: 0.18,
      metalness: 0.2
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    group.add(innerMesh);

    const ringAGeo = new THREE.TorusGeometry(1.32, 0.012, 12, 72);
    const ringAMat = new THREE.MeshBasicMaterial({
      color: isDark ? '#ECEDEF' : '#18181B',
      transparent: true,
      opacity: isDark ? 0.20 : 0.14
    });
    const ringA = new THREE.Mesh(ringAGeo, ringAMat);
    ringA.rotation.set(1.18, 0.2, 0.42);
    group.add(ringA);

    const ringBGeo = new THREE.TorusGeometry(1.14, 0.014, 12, 64);
    const ringBMat = new THREE.MeshBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.42
    });
    const ringB = new THREE.Mesh(ringBGeo, ringBMat);
    ringB.rotation.set(-1.05, -0.3, 0.92);
    group.add(ringB);

    materialRefs.current = { ringA: ringAMat, ringB: ringBMat, edge: edgeMat };

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let visible = true;
    let rafId = null;
    const clock = new THREE.Clock();

    const onPointerMove = e => {
      const rect = container.getBoundingClientRect();
      if (!rect.width) return;
      targetX = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / 260));
      targetY = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / 260));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const renderFrame = () => {
      const t = clock.getElapsedTime();
      curX += (targetX - curX) * 0.055;
      curY += (targetY - curY) * 0.055;

      group.position.y = Math.sin(t * 1.4) * 0.09;
      group.rotation.y = t * 0.35 + curX * 0.55;
      group.rotation.x = 0.2 + curY * 0.3;

      innerMesh.rotation.y = -t * 0.7;
      ringA.rotation.z = 0.42 - t * 0.18;
      ringB.rotation.z = 0.92 + t * 0.22;

      renderer.render(scene, camera);
    };

    const tick = () => {
      if (!visible || document.hidden) {
        rafId = null;
        return;
      }
      renderFrame();
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (!rafId && visible && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const stop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const io = 'IntersectionObserver' in window
      ? new IntersectionObserver(entries => {
          visible = entries[0]?.isIntersecting ?? true;
          if (visible) start();
          else stop();
        }, { threshold: 0.1 })
      : null;
    io?.observe(container);

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener('visibilitychange', onVisibility);

    start();

    return () => {
      stop();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      outerGeo.dispose();
      outerMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      ringAGeo.dispose();
      ringAMat.dispose();
      ringBGeo.dispose();
      ringBMat.dispose();
      renderer.dispose();
      materialRefs.current = { ringA: null, ringB: null, edge: null };
    };
  }, [fallback]);

  return (
    <div className="beacon-stage" ref={hostRef} aria-label="Mashal AI beacon">
      {fallback && <StaticBeacon />}
    </div>
  );
}
