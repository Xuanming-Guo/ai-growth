"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame, type ThreeElements } from "@react-three/fiber";
import { ContactShadows, Environment, Float, Lightformer, RoundedBox } from "@react-three/drei";
import * as THREE from "three";

const PINK = "#ff2e93", LILAC = "#b892ff", LIME = "#c6ff3d", BUTTER = "#ffe45c", SKY = "#5fd3ff";

/** A canvas-drawn texture, repainted once web fonts are ready so the text uses the page fonts. */
function useCanvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const paint = () => { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); t.needsUpdate = true; };
    paint();
    document.fonts?.ready.then(paint).catch(() => {});
    return t;
  }, [w, h]); // eslint-disable-line react-hooks/exhaustive-deps
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}

/** Illustrative product preview; no real account identity or performance data. */
function Phone() {
  const screen = useCanvasTexture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#2b1240"); g.addColorStop(1, "#120818");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff22"; for (let i = 0; i < 9; i++) { ctx.fillRect(40 + i * 52, 120, 30, 520 - (i * 37) % 300); }
    ctx.fillStyle = "#fff"; ctx.font = '700 34px "Hanken Grotesk", sans-serif'; ctx.fillText("@you", 40, 80);
    ctx.font = '600 20px "Hanken Grotesk", sans-serif'; ctx.fillText("ILLUSTRATIVE PREVIEW", 40, 660);
    ctx.font = '400 76px "Bagel Fat One", sans-serif'; ctx.fillStyle = LIME; ctx.fillText("Your posts.", 40, 760);
    ctx.font = '700 32px "Hanken Grotesk", sans-serif'; ctx.fillStyle = "#fff"; ctx.fillText("Your proof. Your pitch.", 44, 808);
    ctx.fillStyle = PINK; roundRect(ctx, 40, 850, w - 80, 120, 28);
    ctx.fillStyle = "#fff"; ctx.font = '800 36px "Hanken Grotesk", sans-serif'; ctx.fillText("Your next pitch", 70, 905);
    ctx.font = '600 30px "Hanken Grotesk", sans-serif'; ctx.fillText("Review. Edit. Send.", 70, 948);
  }, 512, 1024);
  return <group>
    <RoundedBox args={[1.32, 2.6, 0.16]} radius={0.16} smoothness={6}>
      <meshPhysicalMaterial color={PINK} roughness={0.18} clearcoat={1} clearcoatRoughness={0.08} />
    </RoundedBox>
    <mesh position={[0, 0, 0.082]}><planeGeometry args={[1.18, 2.42]} /><meshBasicMaterial map={screen} toneMapped={false} /></mesh>
  </group>;
}

/** A sticker card that pops out of the phone and drifts back, on a loop. */
function PopCard({ title, line, color, ink, delay, to }: { title: string; line: string; color: string; ink: string; delay: number; to: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  const label = useCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#111"; roundRect(ctx, 0, 0, w, h, 46);
    ctx.fillStyle = color; roundRect(ctx, 8, 8, w - 16, h - 16, 40);
    ctx.fillStyle = ink; ctx.font = '400 54px "Bagel Fat One", sans-serif'; ctx.fillText(title, 36, 92);
    ctx.font = '700 34px "Hanken Grotesk", sans-serif'; ctx.fillText(line, 38, 150);
  }, 640, 200);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = ((clock.elapsedTime + delay) % 6) / 6; // 0..1 loop
    const out = t < 0.18 ? THREE.MathUtils.smoothstep(t, 0, 0.18) : t > 0.86 ? 1 - THREE.MathUtils.smoothstep(t, 0.86, 1) : 1;
    const pop = 1 + Math.sin(Math.min(1, t / 0.18) * Math.PI) * 0.18;
    ref.current.position.set(to[0] * out, to[1] * out, 0.2 + to[2] * out);
    ref.current.scale.setScalar(Math.max(0.001, out * pop));
    ref.current.rotation.z = (1 - out) * 0.6 + Math.sin(clock.elapsedTime + delay) * 0.05;
  });
  return <group ref={ref}><mesh><planeGeometry args={[1.6, 0.5]} /><meshBasicMaterial map={label} transparent toneMapped={false} /></mesh></group>;
}

function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.1, -0.35, -0.6, -0.1, -0.6, 0.25);
  s.bezierCurveTo(-0.6, 0.55, -0.25, 0.65, 0, 0.38);
  s.bezierCurveTo(0.25, 0.65, 0.6, 0.55, 0.6, 0.25);
  s.bezierCurveTo(0.6, -0.1, 0.1, -0.35, 0, -0.5);
  return s;
}

function starShape(points = 4, outer = 0.5, inner = 0.14) {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 ? inner : outer, a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}

const extrude = { depth: 0.18, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 6, curveSegments: 24 };

function Heart({ color, ...props }: { color: string } & ThreeElements["group"]) {
  const geometry = useMemo(() => new THREE.ExtrudeGeometry(heartShape(), extrude).center(), []);
  return <group {...props}><mesh geometry={geometry}><meshPhysicalMaterial color={color} roughness={0.12} clearcoat={1} /></mesh></group>;
}

function Star({ color, chrome, ...props }: { color: string; chrome?: boolean } & ThreeElements["group"]) {
  const geometry = useMemo(() => new THREE.ExtrudeGeometry(starShape(), { ...extrude, depth: 0.1 }).center(), []);
  return <group {...props}><mesh geometry={geometry}><meshPhysicalMaterial color={color} metalness={chrome ? 1 : 0} roughness={chrome ? 0.08 : 0.2} clearcoat={1} /></mesh></group>;
}

/** Butterfly clip: two wings flapping. */
function Butterfly({ color, ...props }: { color: string } & ThreeElements["group"]) {
  const left = useRef<THREE.Mesh>(null), right = useRef<THREE.Mesh>(null);
  const wing = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.bezierCurveTo(0.2, 0.55, 0.75, 0.6, 0.6, 0.1); s.bezierCurveTo(0.75, -0.3, 0.3, -0.55, 0, 0);
    return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3 });
  }, []);
  useFrame(({ clock }) => {
    const f = Math.sin(clock.elapsedTime * 9) * 0.7;
    if (left.current) left.current.rotation.y = Math.PI + f;
    if (right.current) right.current.rotation.y = -f;
  });
  return <group {...props}>
    <mesh ref={right} geometry={wing}><meshPhysicalMaterial color={color} roughness={0.1} clearcoat={1} side={THREE.DoubleSide} transmission={0.2} thickness={0.2} /></mesh>
    <mesh ref={left} geometry={wing}><meshPhysicalMaterial color={color} roughness={0.1} clearcoat={1} side={THREE.DoubleSide} transmission={0.2} thickness={0.2} /></mesh>
    <mesh rotation={[0, 0, 0]}><capsuleGeometry args={[0.05, 0.4, 6, 12]} /><meshStandardMaterial color="#111" /></mesh>
  </group>;
}

/** Boba tea: cup, milk tea, pearls, lid and straw. */
function Boba(props: ThreeElements["group"]) {
  const pearls = useMemo(() => Array.from({ length: 14 }, (_, i) => [Math.cos(i * 2.4) * (0.12 + (i % 3) * 0.08), -0.48 + (i % 4) * 0.06, Math.sin(i * 2.4) * (0.12 + (i % 3) * 0.08)] as [number, number, number]), []);
  return <group {...props}>
    <mesh><cylinderGeometry args={[0.42, 0.34, 1.2, 40, 1, true]} /><meshPhysicalMaterial color="#ffffff" transmission={0.9} roughness={0.05} thickness={0.1} side={THREE.DoubleSide} /></mesh>
    <mesh position={[0, -0.08, 0]}><cylinderGeometry args={[0.39, 0.32, 1.0, 40]} /><meshStandardMaterial color="#e8b98f" roughness={0.6} /></mesh>
    {pearls.map((p, i) => <mesh key={i} position={p}><sphereGeometry args={[0.07, 16, 16]} /><meshPhysicalMaterial color="#1b0e08" roughness={0.15} clearcoat={1} /></mesh>)}
    <mesh position={[0, 0.62, 0]}><cylinderGeometry args={[0.44, 0.44, 0.06, 40]} /><meshPhysicalMaterial color={LILAC} roughness={0.2} clearcoat={1} /></mesh>
    <mesh position={[0.1, 1.0, 0]} rotation={[0, 0, -0.12]}><cylinderGeometry args={[0.05, 0.05, 1.0, 16]} /><meshPhysicalMaterial color={LIME} roughness={0.2} clearcoat={1} /></mesh>
  </group>;
}

function Blob({ color, ...props }: { color: string } & ThreeElements["mesh"]) {
  return <mesh {...props}><torusGeometry args={[0.32, 0.14, 24, 64]} /><meshPhysicalMaterial color={color} metalness={0.55} roughness={0.12} clearcoat={1} /></mesh>;
}

/** Tilts the whole scene a little toward the pointer. */
function Rig({ children }: { children: import("react").ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ pointer }, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y = THREE.MathUtils.damp(ref.current.rotation.y, pointer.x * 0.35, 3, delta);
    ref.current.rotation.x = THREE.MathUtils.damp(ref.current.rotation.x, -pointer.y * 0.2, 3, delta);
  });
  return <group ref={ref}>{children}</group>;
}

export default function PopScene() {
  return <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 8.2], fov: 38 }} gl={{ antialias: true, alpha: true }}>
    <ambientLight intensity={0.7} />
    <directionalLight position={[3, 5, 4]} intensity={2.2} />
    <Environment resolution={128}>
      <Lightformer intensity={4} position={[0, 5, -2]} scale={[10, 3, 1]} color="#ffffff" />
      <Lightformer intensity={3} position={[-5, 1, 2]} scale={[3, 8, 1]} color={PINK} />
      <Lightformer intensity={3} position={[5, -1, 2]} scale={[3, 8, 1]} color={SKY} />
      <Lightformer intensity={2} position={[0, -4, 3]} scale={[8, 2, 1]} color={BUTTER} />
    </Environment>
    <Rig>
      <Float speed={2} rotationIntensity={0.25} floatIntensity={0.6}>
        <group rotation={[0.05, -0.32, 0.06]}>
          <Phone />
          <PopCard title="Brand match" line="review the fit" color={LIME} ink="#111" delay={0} to={[-1.55, 0.95, 0.6]} />
          <PopCard title="Your proposal" line="agree a fee together" color={BUTTER} ink="#111" delay={2} to={[1.5, 0.35, 0.8]} />
          <PopCard title="Pitch ready" line="with your real numbers" color="#ffffff" ink={PINK} delay={4} to={[-1.35, -0.85, 0.7]} />
        </group>
      </Float>
      <Float speed={3} floatIntensity={1.2}><Heart color={PINK} position={[2.1, 1.35, -0.4]} rotation={[0.2, -0.5, 0.3]} scale={0.6} /></Float>
      <Float speed={2.4} floatIntensity={1}><Heart color={LILAC} position={[-2.3, -1.6, 0.2]} rotation={[-0.2, 0.6, -0.4]} scale={0.42} /></Float>
      <Float speed={4} rotationIntensity={2}><Star color={LIME} position={[-2.0, 1.75, 0.3]} scale={0.55} /></Float>
      <Float speed={3.5} rotationIntensity={2}><Star color="#ffffff" chrome position={[1.7, -1.75, 0.6]} scale={0.45} /></Float>
      <Float speed={3} rotationIntensity={2}><Star color={BUTTER} position={[0.4, 2.1, -0.8]} scale={0.32} /></Float>
      <Float speed={2.2} floatIntensity={1.4}><Butterfly color={SKY} position={[2.35, -0.55, 0.4]} rotation={[0.3, -0.4, 0.4]} scale={0.6} /></Float>
      <Float speed={2.6} floatIntensity={1.4}><Butterfly color={PINK} position={[-2.5, 0.2, -0.5]} rotation={[0.2, 0.5, -0.3]} scale={0.45} /></Float>
      <Float speed={1.8} rotationIntensity={0.5} floatIntensity={0.8}><Boba position={[1.15, -1.75, 0.3]} rotation={[0.2, 0, -0.2]} scale={0.55} /></Float>
      <Float speed={3} rotationIntensity={3}><Blob color="#ffd6f0" position={[-1.1, -2.05, -0.6]} scale={0.8} /></Float>
      <Float speed={3} rotationIntensity={3}><Blob color="#e3e9ff" position={[-0.9, 2.2, -1.2]} scale={0.6} /></Float>
    </Rig>
    <ContactShadows frames={1} position={[0, -2.6, 0]} opacity={0.35} scale={9} blur={2.6} far={4} color="#7a1050" />
  </Canvas>;
}
