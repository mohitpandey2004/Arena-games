import { useEffect, useMemo, useRef } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry, RoomEnvironment } from 'three-stdlib';
import { Backdrop } from './Backdrop';
import { sfx } from './sound';
import { BASE_X, BASE_Y, Body, COIN_R, Ev, HALF, POCKETS, STRIKER_R, moving, step } from './carromEngine';

export interface Ctl {
  bodies: Body[];                       // striker (id 0) + coins (id 1..19)
  running: boolean;
  aim: { on: boolean; ang: number; power: number; x: number; y: number };
  assist: boolean;
  shake: number;
  fx: { x: number; y: number; big: boolean }[];
  onSettled: () => void;
  onDown: (x: number, z: number) => void;
  onMove: (x: number, z: number) => void;
  onUp: () => void;
  events: Ev[];
}

export type Skin = 'wood' | 'night' | 'jade' | 'rose';
export const SKINS: { id: Skin; name: string; sw: string }[] = [
  { id: 'wood', name: 'Classic', sw: '#e8c88a' }, { id: 'night', name: 'Midnight', sw: '#1c2d5a' },
  { id: 'jade', name: 'Jade', sw: '#2c7a5a' }, { id: 'rose', name: 'Rose', sw: '#eaa6b6' },
];
const PAL: Record<Skin, { a: string; b: string; line: string; acc: string; frame: string; grain: number }> = {
  wood: { a: '#f4dca6', b: '#dcb273', line: '#4a2e10', acc: '#b3202a', frame: '#4a2a12', grain: 1 },
  night: { a: '#22366b', b: '#101c3e', line: '#e8c35a', acc: '#7a5cff', frame: '#0d1020', grain: 0.2 },
  jade: { a: '#37906a', b: '#1c5c42', line: '#f2e2a0', acc: '#e0a030', frame: '#2b1a0c', grain: 0.3 },
  rose: { a: '#f8d2d8', b: '#e8a2b4', line: '#6a2a3a', acc: '#8a1c3c', frame: '#3a1620', grain: 0.4 },
};

function boardTexture(skin: Skin) {
  const P0 = PAL[skin];
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, S, S); grd.addColorStop(0, P0.a); grd.addColorStop(1, P0.b);
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(120,80,30,${(0.03 + Math.random() * 0.05) * P0.grain})`; g.lineWidth = 0.6 + Math.random() * 2.2;
    const y = Math.random() * S; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + (Math.random() - 0.5) * 24, S * 0.7, y + (Math.random() - 0.5) * 24, S, y + (Math.random() - 0.5) * 30); g.stroke();
  }
  const u = S / (HALF * 2);
  const P = (v: number) => (v + HALF) * u;
  const L = P0.line, A = P0.acc;
  g.strokeStyle = L; g.fillStyle = L; g.lineWidth = 3; g.lineCap = 'round';
  g.strokeRect(P(-4.62), P(-4.62), 9.24 * u, 9.24 * u);
  g.lineWidth = 1.5; g.strokeRect(P(-4.5), P(-4.5), 9 * u, 9 * u); g.lineWidth = 3;
  const base = (y: number) => {
    g.beginPath(); g.moveTo(P(-BASE_X), P(y - 0.3)); g.lineTo(P(BASE_X), P(y - 0.3)); g.moveTo(P(-BASE_X), P(y + 0.3)); g.lineTo(P(BASE_X), P(y + 0.3)); g.stroke();
    for (const sx of [-BASE_X, BASE_X]) { g.beginPath(); g.arc(P(sx), P(y), 0.3 * u, 0, Math.PI * 2); g.fillStyle = A; g.fill(); g.stroke(); }
  };
  base(BASE_Y); base(-BASE_Y);
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(P(s * (BASE_Y - 0.3)), P(-BASE_X)); g.lineTo(P(s * (BASE_Y - 0.3)), P(BASE_X)); g.moveTo(P(s * (BASE_Y + 0.3)), P(-BASE_X)); g.lineTo(P(s * (BASE_Y + 0.3)), P(BASE_X)); g.stroke();
    for (const sy of [-BASE_X, BASE_X]) { g.beginPath(); g.arc(P(s * BASE_Y), P(sy), 0.3 * u, 0, Math.PI * 2); g.fillStyle = A; g.fill(); g.stroke(); }
  }
  // centre rosette
  g.beginPath(); g.arc(P(0), P(0), 1.15 * u, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(P(0), P(0), 0.95 * u, 0, Math.PI * 2); g.lineWidth = 1.5; g.stroke(); g.lineWidth = 3;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4; g.save(); g.translate(P(0), P(0)); g.rotate(a);
    g.beginPath(); g.moveTo(0, -0.5 * u); g.quadraticCurveTo(0.3 * u, -0.85 * u, 0, -1.15 * u); g.quadraticCurveTo(-0.3 * u, -0.85 * u, 0, -0.5 * u); g.fillStyle = A; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; g.stroke(); g.restore();
  }
  g.beginPath(); g.arc(P(0), P(0), 0.5 * u, 0, Math.PI * 2); g.fillStyle = A; g.fill(); g.stroke();
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + Math.PI / 8; g.beginPath(); g.moveTo(P(Math.cos(a) * 1.25), P(Math.sin(a) * 1.25)); g.lineTo(P(Math.cos(a) * 2.3), P(Math.sin(a) * 2.3)); g.stroke(); }
  // corner diagonals with circles
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    g.beginPath(); g.moveTo(P(sx * 4.3), P(sy * 4.3)); g.lineTo(P(sx * 2.75), P(sy * 2.75)); g.stroke();
    g.beginPath(); g.arc(P(sx * 2.58), P(sy * 2.58), 0.18 * u, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(P(sx * 4.0), P(sy * 4.0), 0.12 * u, 0, Math.PI * 2); g.fillStyle = A; g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const lathe = (r: number, h: number) => {
  const pts: [number, number][] = [[0, 0], [r * 0.86, 0], [r, h * 0.16], [r, h * 0.8], [r * 0.9, h], [r * 0.62, h], [r * 0.58, h * 0.86], [r * 0.3, h * 0.86], [0, h * 0.86]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 36);
};
const coinGeo = lathe(COIN_R, 0.13);
const strikerGeo = lathe(STRIKER_R, 0.15);
const COL: Record<string, string> = { W: '#f6efdc', B: '#1b1816', Q: '#d01a34' };
const Y0 = -0.04;                                // board surface

const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();

function Env() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new (RoomEnvironment as any)(), 0.04).texture;
    scene.environment = env; (scene as any).environmentIntensity = 0.75;
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Pieces({ ctl, shadows }: { ctl: Ctl; shadows: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const mats = useMemo(() => {
    const m = (color: string, extra: object = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1, ...extra });
    return {
      W: m(COL.W), B: m(COL.B, { roughness: 0.22 }), Q: m(COL.Q, { emissive: '#600010', emissiveIntensity: 0.3 }),
      S: m('#ffd56a', { metalness: 0.75, roughness: 0.18 }),
      sh: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    };
  }, []);
  const acc = useRef(0);
  const sc = useRef<number[]>([]);
  useFrame((_, dt) => {
    const c = ctl;
    if (c.running) {
      acc.current += Math.min(dt, 0.05);
      const STEP = 1 / 240;
      while (acc.current >= STEP) { step(c.bodies, STEP, c.events); acc.current -= STEP; }
      if (c.events.length) {
        const evs = c.events.splice(0);
        for (const e of evs) {
          if (e.t === 'hit') c.shake = Math.max(c.shake, Math.min(0.22, e.v * 0.012));
          else if (e.t === 'pocket' || e.t === 'striker') { c.shake = Math.max(c.shake, 0.22); c.fx.push({ x: e.x ?? 0, y: e.y ?? 0, big: e.k === 'Q' }); }
        }
        const top = evs.sort((a, b) => b.v - a.v).slice(0, 3);
        for (const e of top) { if (e.t === 'hit') sfx.chit(e.v); else if (e.t === 'wall') sfx.cwall(e.v); else sfx.cpocket(); }
      }
      if (!moving(c.bodies)) { acc.current = 0; c.running = false; setTimeout(c.onSettled, 250); }
    }
    for (const b of c.bodies) {
      const o = refs.current[b.id]; if (!o) continue;
      const cur = sc.current[b.id] ?? 1;
      const tgt = b.alive ? 1 : 0;
      const nxt = cur + (tgt - cur) * Math.min(1, dt * 9);
      sc.current[b.id] = nxt;
      o.visible = nxt > 0.03;
      o.position.set(b.x, b.alive ? Y0 : Y0 - 0.25 * (1 - nxt), b.y);
      o.scale.set(nxt, Math.max(0.01, nxt), nxt);
      if (!b.alive) o.rotation.y += dt * 14;
    }
  });
  return (
    <group>
      {ctl.bodies.map((b) => (
        <group key={b.id} ref={(m) => { refs.current[b.id] = m; }} position={[b.x, Y0, b.y]}>
          <mesh geometry={b.kind === 'S' ? strikerGeo : coinGeo} material={mats[b.kind]} castShadow={shadows} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.03, 0.004, 0.05]} material={mats.sh}><planeGeometry args={[(b.r * 3.4), (b.r * 3.4)]} /></mesh>
        </group>))}
    </group>
  );
}

/** guide: predicted first contact, ghost striker, and where the hit coin / striker go next */
function Aim({ ctl }: { ctl: Ctl }) {
  const N = 30, M = 6;
  const dots = useRef<THREE.Mesh[]>([]);
  const cdots = useRef<THREE.Mesh[]>([]);
  const ddots = useRef<THREE.Mesh[]>([]);
  const ghost = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const hideAll = () => { dots.current.forEach((m) => m && (m.visible = false)); cdots.current.forEach((m) => m && (m.visible = false)); ddots.current.forEach((m) => m && (m.visible = false)); if (ghost.current) ghost.current.visible = false; };
  useFrame(({ clock }) => {
    const a = ctl.aim, s = ctl.bodies.find((b) => b.id === 0)!;
    const on = a.on && !ctl.running;
    if (ring.current) { ring.current.visible = !ctl.running && s.alive; ring.current.position.set(s.x, Y0 + 0.02, s.y); const k = 1 + Math.sin(clock.elapsedTime * 4) * 0.06; ring.current.scale.set(k, k, k); }
    if (!on) { hideAll(); return; }
    const dx = Math.cos(a.ang), dy = Math.sin(a.ang);
    let best = 1e9, hit: Body | null = null;
    const R = STRIKER_R;
    if (dx > 1e-6) best = Math.min(best, (HALF - R - s.x) / dx); else if (dx < -1e-6) best = Math.min(best, (-HALF + R - s.x) / dx);
    if (dy > 1e-6) best = Math.min(best, (HALF - R - s.y) / dy); else if (dy < -1e-6) best = Math.min(best, (-HALF + R - s.y) / dy);
    for (const c of ctl.bodies) {
      if (c.id === 0 || !c.alive) continue;
      const fx = c.x - s.x, fy = c.y - s.y, proj = fx * dx + fy * dy; if (proj <= 0) continue;
      const rr = R + c.r, perp2 = fx * fx + fy * fy - proj * proj;
      if (perp2 < rr * rr) { const t = proj - Math.sqrt(rr * rr - perp2); if (t < best) { best = t; hit = c; } }
    }
    const len = ctl.assist ? best : Math.min(best, 1.4 + a.power * 3);
    const n = Math.min(N, Math.floor(len / 0.34));
    for (let i = 0; i < N; i++) {
      const m = dots.current[i]; if (!m) continue;
      m.visible = i < n;
      const t = 0.5 + i * 0.34; m.position.set(s.x + dx * t, Y0 + 0.14, s.y + dy * t);
      m.scale.setScalar(1 - (i / N) * 0.35);
    }
    const px = s.x + dx * best, py = s.y + dy * best;
    if (ghost.current) { ghost.current.visible = ctl.assist; ghost.current.position.set(px, Y0 + 0.03, py); }
    for (let i = 0; i < M; i++) { if (cdots.current[i]) cdots.current[i].visible = false; if (ddots.current[i]) ddots.current[i].visible = false; }
    if (ctl.assist && hit) {
      let nx = hit.x - px, ny = hit.y - py; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      for (let i = 0; i < 5; i++) { const m = cdots.current[i]; if (!m) continue; m.visible = true; m.position.set(hit.x + nx * (0.35 + i * 0.3), Y0 + 0.14, hit.y + ny * (0.35 + i * 0.3)); }
      const dot = dx * nx + dy * ny; let tx = dx - dot * nx, ty = dy - dot * ny; const tl = Math.hypot(tx, ty);
      if (tl > 0.05) { tx /= tl; ty /= tl; for (let i = 0; i < 3; i++) { const m = ddots.current[i]; if (!m) continue; m.visible = true; m.position.set(px + tx * (0.4 + i * 0.3), Y0 + 0.14, py + ty * (0.4 + i * 0.3)); } }
    }
  });
  return (
    <group>
      {Array.from({ length: N }).map((_, i) => (
        <mesh key={i} ref={(m) => { if (m) dots.current[i] = m; }} visible={false}><sphereGeometry args={[0.065, 10, 8]} /><meshBasicMaterial color="#fff6c0" transparent opacity={0.95} toneMapped={false} /></mesh>))}
      {Array.from({ length: M }).map((_, i) => (
        <mesh key={'c' + i} ref={(m) => { if (m) cdots.current[i] = m; }} visible={false}><sphereGeometry args={[0.07, 10, 8]} /><meshBasicMaterial color="#ff5a3c" toneMapped={false} /></mesh>))}
      {Array.from({ length: M }).map((_, i) => (
        <mesh key={'d' + i} ref={(m) => { if (m) ddots.current[i] = m; }} visible={false}><sphereGeometry args={[0.05, 10, 8]} /><meshBasicMaterial color="#7fd4ff" toneMapped={false} /></mesh>))}
      <mesh ref={ghost} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[STRIKER_R - 0.05, STRIKER_R, 32]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.9} toneMapped={false} /></mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[STRIKER_R + 0.06, STRIKER_R + 0.14, 40]} /><meshBasicMaterial color="#ffd23a" transparent opacity={0.8} toneMapped={false} /></mesh>
    </group>
  );
}

/** pocket sparkle bursts */
function Fx({ ctl }: { ctl: Ctl }) {
  const N = 90;
  const refs = useRef<THREE.Mesh[]>([]);
  const P = useRef(Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 })));
  const next = useRef(0);
  useFrame((_, dt) => {
    while (ctl.fx.length) {
      const f = ctl.fx.shift()!;
      const cnt = f.big ? 30 : 16;
      for (let i = 0; i < cnt; i++) {
        const p = P.current[next.current++ % N]; const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * (f.big ? 4 : 3);
        p.x = f.x * 0.97; p.z = f.y * 0.97; p.y = 0.2; p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 2 + Math.random() * 3; p.max = p.life = 0.5 + Math.random() * 0.5;
      }
    }
    for (let i = 0; i < N; i++) {
      const p = P.current[i], m = refs.current[i]; if (!m) continue;
      if (p.life <= 0) { m.visible = false; continue; }
      p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      m.visible = p.life > 0; m.position.set(p.x, Math.max(0, p.y), p.z); m.scale.setScalar(Math.max(0.01, p.life / p.max));
    }
  });
  return (<group>{Array.from({ length: N }).map((_, i) => (
    <mesh key={i} ref={(m) => { if (m) refs.current[i] = m; }} visible={false}><sphereGeometry args={[0.06, 6, 6]} /><meshBasicMaterial color={i % 3 === 0 ? '#ffffff' : '#ffc23a'} toneMapped={false} /></mesh>))}</group>
  );
}

function Rig({ ctl }: { ctl: Ctl }) {
  const { camera, size } = useThree();
  const base = useRef(new THREE.Vector3());
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const portrait = aspect < 1;
    cam.fov = portrait ? 66 : 42;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const d = Math.max(6.9 / (t * aspect), 7.6 / t) * (portrait ? 0.84 : 1.0);
    const el = portrait ? 54 : 58, rad = (el * Math.PI) / 180;
    base.current.set(0, Math.sin(rad) * d, Math.cos(rad) * d + 0.8);
    cam.position.copy(base.current); cam.lookAt(0, 0, portrait ? -1.4 : 0.4); cam.updateProjectionMatrix();
  }, [camera, size]);
  useFrame(() => {
    if (ctl.shake > 0.002) { camera.position.set(base.current.x + (Math.random() - 0.5) * ctl.shake, base.current.y + (Math.random() - 0.5) * ctl.shake, base.current.z); ctl.shake *= 0.88; }
    else if (ctl.shake !== 0) { camera.position.copy(base.current); ctl.shake = 0; }
  });
  return null;
}

function Board({ skin }: { skin: Skin }) {
  const tex = useMemo(() => boardTexture(skin), [skin]);
  const pal = PAL[skin];
  const rail = useMemo(() => new RoundedBoxGeometry(8.7, 0.46, 0.72, 4, 0.1), []);
  const gold = <meshStandardMaterial color="#e6b74a" metalness={1} roughness={0.25} />;
  const wood = <meshPhysicalMaterial color={pal.frame} roughness={0.35} clearcoat={0.8} clearcoatRoughness={0.2} />;
  return (
    <group>
      <mesh position={[0, -0.3, 0]} receiveShadow><boxGeometry args={[12.6, 0.5, 12.6]} />{wood}</mesh>
      <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[10.1, 10.1]} /><meshPhysicalMaterial map={tex} roughness={0.28} clearcoat={0.7} clearcoatRoughness={0.25} /></mesh>
      {[[0, -5.36, 0], [0, 5.36, 0], [-5.36, 0, Math.PI / 2], [5.36, 0, Math.PI / 2]].map(([x, z, r], i) => (
        <group key={i}>
          <mesh geometry={rail} position={[x, 0.19, z]} rotation={[0, r, 0]} castShadow receiveShadow>{wood}</mesh>
          <mesh position={[x * 0.9365, 0.43, z * 0.9365]} rotation={[0, r, 0]}><boxGeometry args={[8.5, 0.03, 0.05]} />{gold}</mesh>
        </group>))}
      {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy], i) => (
        <mesh key={'c' + i} position={[sx * 5.36, 0.19, sy * 5.36]} castShadow><boxGeometry args={[0.72, 0.46, 0.72]} />{wood}</mesh>))}
      {POCKETS.map(([px, py], i) => (
        <group key={'p' + i} position={[px, 0, py]}>
          <mesh position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.47, 36]} /><meshBasicMaterial color="#030304" /></mesh>
          <mesh position={[0, -0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.47, 0.55, 36]} />{gold}</mesh>
        </group>))}
    </group>
  );
}

export default function CarromScene({ ctl, shadows, sparkles, skin }: { ctl: Ctl; shadows: boolean; sparkles: boolean; skin: Skin }) {
  const dragging = useRef(false);
  const down = (e: ThreeEvent<PointerEvent>) => { dragging.current = true; (e.target as any).setPointerCapture?.(e.pointerId); ctl.onDown(e.point.x, e.point.z); };
  const move = (e: ThreeEvent<PointerEvent>) => { if (dragging.current) ctl.onMove(e.point.x, e.point.z); };
  const up = () => { if (dragging.current) { dragging.current = false; ctl.onUp(); } };
  void BASE_Y;
  return (
    <Canvas shadows={shadows} dpr={[1, 2]} camera={{ fov: 66, near: 0.1, far: 300 }} gl={{ antialias: true, powerPreference: 'high-performance' }} style={{ position: 'absolute', inset: 0, touchAction: 'none' }}>
      <color attach="background" args={['#0b0820']} />
      <Backdrop />
      <Env />
      <Rig ctl={ctl} />
      <ambientLight intensity={0.5} />
      <hemisphereLight args={['#ffffff', '#554433', 0.5]} />
      <directionalLight position={[4, 14, 5]} intensity={2.2} castShadow={shadows} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02}
        shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      <pointLight position={[0, 6, 0]} intensity={24} color="#ffcf8a" distance={22} />
      <mesh position={[0, -0.75, 0]}><cylinderGeometry args={[11, 11.6, 0.5, 64]} /><meshStandardMaterial color="#0c0e18" metalness={0.8} roughness={0.3} /></mesh>
      <mesh position={[0, -0.49, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[10.75, 11, 96]} /><meshBasicMaterial color="#ff7a1a" toneMapped={false} /></mesh>
      <Board skin={skin} />
      <Pieces ctl={ctl} shadows={shadows} />
      <Aim ctl={ctl} />
      <Fx ctl={ctl} />
      {sparkles && <Sparkles count={50} scale={[18, 7, 18]} size={3} speed={0.3} color="#ffb347" position={[0, 3, 0]} />}
      <mesh position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} visible={false}>
        <planeGeometry args={[60, 60]} /><meshBasicMaterial />
      </mesh>
    </Canvas>
  );
}
