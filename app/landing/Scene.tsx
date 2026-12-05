"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { scroll } from "./progress";
import { platformIcons, type PlatformKey } from "@/lib/platform-icons";

// Story beats, as fractions of the whole page scroll.
const beat = { find: 0.14, read: 0.3, spot: 0.48, repost: 0.64, pay: 0.8 };
const HOT = "#ff3d7f";

/** 0 before `from`, 1 after `to`, eased in between. */
function span(p: number, from: number, to: number) {
  const t = Math.min(1, Math.max(0, (p - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

type Photos = Array<HTMLImageElement | null>;

/** Text, shapes and photos drawn on a 2D canvas, used as a texture. Repaints as each photo arrives. */
function useLabel(draw: (ctx: CanvasRenderingContext2D, w: number, h: number, photos: Photos) => void, w = 512, h = 256, srcs: string[] = []) {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const photos: Photos = srcs.map(() => null);
    const paint = () => { ctx.clearRect(0, 0, w, h); draw(ctx, w, h, photos); texture.needsUpdate = true; };
    paint();
    srcs.forEach((src, i) => { const img = new Image(); img.decoding = "async"; img.onload = () => { photos[i] = img; paint(); }; img.src = src; });
    return texture;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Draw a photo to fill a box, cropping the overflow (like CSS object-fit: cover). */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

// Free-licence Unsplash photos, stored in /public/landing so the page never depends on another site.
const photo = (index: number) => `/landing/p${index}.jpg`;
const sourceOf = (index: number): PlatformKey => (["instagram", "tiktok", "youtube"] as const)[index % 3];

const font = (weight: number, size: number) => `${weight} ${size}px "Hanken Grotesk", "Helvetica Neue", Arial, sans-serif`;

// The creator's recent posts: one breakout (index 3) among normal ones.
const posts = [1100, 950, 1300, 16000, 900, 1200, 1050, 980, 1400, 870, 1150, 1000];
const BREAKOUT = 3;
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : String(n));

function PostCard({ index }: { index: number }) {
  const ref = useRef<THREE.Group>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const views = posts[index];
  const isBreakout = index === BREAKOUT;
  const texture = useLabel((ctx, w, h, [img]) => {
    ctx.save();
    ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 26); ctx.clip();
    if (img) cover(ctx, img, 0, 0, w, h); else { ctx.fillStyle = "#1c1520"; ctx.fillRect(0, 0, w, h); }
    const shade = ctx.createLinearGradient(0, h * 0.45, 0, h);
    shade.addColorStop(0, "rgba(7,6,10,0)"); shade.addColorStop(1, "rgba(7,6,10,0.92)");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
    // Which platform the post came from, top left.
    const source = sourceOf(index);
    ctx.fillStyle = "rgba(7,6,10,0.55)"; ctx.beginPath(); ctx.arc(46, 46, 28, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(30, 30); ctx.scale(32 / 24, 32 / 24); ctx.fillStyle = platformIcons[source].color; ctx.fill(new Path2D(platformIcons[source].path)); ctx.restore();
    ctx.fillStyle = isBreakout ? HOT : "#fff";
    ctx.font = font(800, 84); ctx.fillText(fmt(views), 26, h - 74);
    ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.font = font(600, 32); ctx.fillText(isBreakout ? "views · 13.3×" : "views", 28, h - 32);
    ctx.restore();
    if (isBreakout) { ctx.strokeStyle = HOT; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 26); ctx.stroke(); }
  }, 320, 560, [photo(index)]);

  // Fan positions around the phone.
  const angle = (index / posts.length) * Math.PI * 2;
  const fan = new THREE.Vector3(Math.cos(angle) * 3.4, Math.sin(angle) * 2.1, -0.6 - (index % 3) * 0.35);

  useFrame((_, delta) => {
    const g = ref.current, m = material.current;
    if (!g || !m) return;
    const p = scroll.progress;
    const out = span(p, beat.read - 0.08, beat.read + 0.06);
    const spot = span(p, beat.spot - 0.07, beat.spot + 0.03);
    const repost = span(p, beat.repost - 0.06, beat.repost + 0.05);
    const leave = span(p, beat.pay - 0.06, beat.pay + 0.02);
    const target = new THREE.Vector3().copy(fan).multiplyScalar(out);
    let scale = 0.25 + 0.75 * out;
    let opacity = out * (1 - leave);
    if (isBreakout) {
      target.lerp(new THREE.Vector3(1.9, 0.2, 1.4), spot);
      target.lerp(new THREE.Vector3(-2.2, 0.1, 1.1), repost);
      scale *= 1 + 0.7 * spot;
    } else {
      opacity *= 1 - 0.75 * spot;
    }
    g.position.lerp(target, 1 - Math.exp(-6 * delta));
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, scale, 6, delta));
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, isBreakout ? -0.25 * spot + 0.4 * repost : Math.sin(angle) * 0.3, 4, delta);
    m.opacity = THREE.MathUtils.damp(m.opacity, opacity, 6, delta);
  });

  return <group ref={ref}>
    <mesh><planeGeometry args={[0.9, 1.58]} /><meshBasicMaterial ref={material} map={texture} transparent opacity={0} toneMapped={false} /></mesh>
  </group>;
}

function Phone() {
  const ref = useRef<THREE.Group>(null);
  const screen = useLabel((ctx, w, h, photos) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1a1020"); g.addColorStop(1, "#0b0710");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.font = font(800, 54); ctx.fillText("@you", 48, 130);
    ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.font = font(600, 28); ctx.fillText("Reading Instagram, TikTok, YouTube", 48, 180);
    ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(48, 214, w - 96, 12);
    ctx.fillStyle = HOT; ctx.fillRect(48, 214, (w - 96) * 0.72, 12);
    // The creator's grid: six real photos, the breakout outlined.
    const tile = (w - 96 - 16) / 3, tileH = tile * 1.32;
    for (let i = 0; i < 6; i++) {
      const x = 48 + (i % 3) * (tile + 8), y = 260 + Math.floor(i / 3) * (tileH + 8);
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, tile, tileH, 12); ctx.clip();
      const img = photos[i];
      if (img) cover(ctx, img, x, y, tile, tileH); else { ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(x, y, tile, tileH); }
      ctx.fillStyle = "rgba(7,6,10,0.55)"; ctx.fillRect(x, y + tileH - 40, tile, 40);
      ctx.fillStyle = i === BREAKOUT ? HOT : "#fff"; ctx.font = font(800, 24); ctx.fillText(fmt(posts[i]), x + 10, y + tileH - 12);
      ctx.restore();
      if (i === BREAKOUT) { ctx.strokeStyle = HOT; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(x, y, tile, tileH, 12); ctx.stroke(); }
    }
    ctx.fillStyle = HOT; ctx.font = font(900, 120); ctx.fillText("13.3×", 48, h - 140);
    ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.font = font(600, 32); ctx.fillText("best post vs your usual", 52, h - 86);
  }, 512, 1040, [0, 1, 2, 3, 4, 5].map(photo));

  useFrame((state, delta) => {
    const g = ref.current;
    if (!g) return;
    const p = scroll.progress, t = state.clock.elapsedTime;
    const intro = span(p, 0, beat.find);
    const away = span(p, beat.pay - 0.08, beat.pay + 0.04);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, -0.5 + intro * 0.5 + Math.sin(t * 0.4) * 0.06 + away * 0.9, 4, delta);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, 0.12 - intro * 0.12 + Math.sin(t * 0.6) * 0.03, 4, delta);
    g.position.y = THREE.MathUtils.damp(g.position.y, Math.sin(t * 0.8) * 0.06 - away * 0.4, 4, delta);
    const narrow = state.size.width / state.size.height < 0.8;
    g.position.x = THREE.MathUtils.damp(g.position.x, (narrow ? 0 : 1.4 * (1 - intro)) - away * (narrow ? 0 : 3.1), 4, delta);
    // On phones the hero text fills the screen, so the phone grows in only once scrolling starts.
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, (1 - 0.25 * away) * (narrow ? span(p, 0.02, beat.find) : 1), 4, delta));
  });

  return <group ref={ref}>
    <RoundedBox args={[1.7, 3.4, 0.16]} radius={0.16} smoothness={6}>
      <meshStandardMaterial color="#121016" metalness={0.85} roughness={0.25} />
    </RoundedBox>
    <mesh position={[0, 0, 0.082]}><planeGeometry args={[1.54, 3.16]} /><meshBasicMaterial map={screen} toneMapped={false} /></mesh>
  </group>;
}

function Tag({ text, sub, position, from, to, icon }: { text: string; sub: string; position: [number, number, number]; from: number; to: number; icon?: PlatformKey }) {
  const ref = useRef<THREE.Group>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const texture = useLabel((ctx, w, h) => {
    ctx.fillStyle = "rgba(20,14,24,0.92)";
    ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, 48); ctx.fill();
    ctx.strokeStyle = "rgba(255,61,127,0.7)"; ctx.lineWidth = 4; ctx.stroke();
    let x = 44;
    if (icon) {
      // Draw the platform mark from its SVG path, scaled from 24px to 104px.
      ctx.save(); ctx.translate(40, 63); ctx.scale(104 / 24, 104 / 24);
      ctx.fillStyle = platformIcons[icon].color; ctx.fill(new Path2D(platformIcons[icon].path));
      ctx.restore(); x = 172;
    }
    ctx.fillStyle = "#fff"; ctx.font = font(800, 58); ctx.fillText(text, x, 112);
    ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = font(600, 34); ctx.fillText(sub, x + 2, 176);
  }, 640, 230);
  useFrame((state, delta) => {
    const g = ref.current, m = material.current;
    if (!g || !m) return;
    const show = span(scroll.progress, from, from + 0.05) * (1 - span(scroll.progress, to, to + 0.05));
    g.position.set(position[0], position[1] + Math.sin(state.clock.elapsedTime + position[0]) * 0.06 + (1 - show) * -0.6, position[2]);
    m.opacity = THREE.MathUtils.damp(m.opacity, show, 6, delta);
  });
  return <group ref={ref} position={position}>
    <mesh><planeGeometry args={[2.2, 0.79]} /><meshBasicMaterial ref={material} map={texture} transparent opacity={0} toneMapped={false} /></mesh>
  </group>;
}

function Dust() {
  const ref = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const positions = new Float32Array(900 * 3);
    for (let i = 0; i < positions.length; i++) positions[i] = (Math.random() - 0.5) * (i % 3 === 2 ? 14 : 18);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, []);
  useFrame((state) => {
    if (ref.current) { ref.current.rotation.y = state.clock.elapsedTime * 0.015 + scroll.progress * 0.8; ref.current.rotation.x = scroll.progress * 0.2; }
  });
  return <points ref={ref} geometry={geometry}><pointsMaterial size={0.025} color="#ffb3c9" transparent opacity={0.55} sizeAttenuation /></points>;
}

function Rig() {
  useFrame((state, delta) => {
    const p = scroll.progress;
    const cam = state.camera;
    // Narrow screens see less sideways, so pull back (and lift the scene above the text on phones).
    const aspect = state.size.width / state.size.height;
    const pull = Math.min(2.1, Math.max(1, 1.55 / aspect));
    if (state.scene.fog instanceof THREE.Fog) { state.scene.fog.near = 7 * pull; state.scene.fog.far = 16 * pull; }
    state.scene.position.y = THREE.MathUtils.damp(state.scene.position.y, aspect < 0.8 ? 1.5 : 0, 3, delta);
    cam.position.x = THREE.MathUtils.damp(cam.position.x, state.pointer.x * 0.35, 3, delta);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, state.pointer.y * 0.25 + 0.1, 3, delta);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, (7.2 - span(p, beat.read - 0.1, beat.read) * 0.6 + span(p, beat.pay - 0.05, 0.95) * 0.6) * pull, 3, delta);
    cam.lookAt(0, 0, 0);
  });
  return null;
}

export default function Scene() {
  return <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0.1, 7.2], fov: 42 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
    <fog attach="fog" args={["#07060a", 7, 16]} />
    <ambientLight intensity={0.35} />
    <directionalLight position={[3, 4, 5]} intensity={1.6} />
    <pointLight position={[-3, -1, 3]} intensity={18} color={HOT} distance={12} />
    <Rig />
    <Dust />
    <Phone />
    {posts.map((_, index) => <PostCard key={index} index={index} />)}
    <Tag icon="instagram" text="Instagram" sub="12 reels read" position={[-2.6, 1.35, 0.6]} from={beat.find - 0.04} to={beat.read} />
    <Tag icon="tiktok" text="TikTok" sub="found in your bio" position={[2.6, -1.2, 0.6]} from={beat.find} to={beat.read} />
    <Tag icon="youtube" text="YouTube" sub="Shorts read too" position={[-2.4, -1.5, 0.4]} from={beat.find + 0.03} to={beat.read} />
    <Tag text="Protein brand" sub="paid 2 creators like you" position={[1.9, 1.3, 0.9]} from={beat.pay - 0.02} to={0.86} />
    <Tag text="Local gym" sub="£10 per 1,000 views" position={[2.3, -0.1, 1.2]} from={beat.pay + 0.01} to={0.86} />
    <Tag text="Coffee shop" sub="campaign open near you" position={[1.7, -1.5, 0.8]} from={beat.pay + 0.04} to={0.86} />
  </Canvas>;
}
