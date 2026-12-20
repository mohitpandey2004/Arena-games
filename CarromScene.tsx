import { useEffect, useMemo, useRef } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { Backdrop } from './Backdrop';
import { sfx } from './sound';
import { BASE_X, BASE_Y, Body, COIN_R, Ev, HALF, POCKETS, STRIKER_R, moving, step } from './carromEngine';

export interface Ctl {
  bodies: Body[];                       // coins (id 1..19) + striker (id 0)
  running: boolean;
  aim: { on: boolean; ang: number; power: number; x: number; y: number };
  onSettled: () => void;
  onDown: (x: number, z: number) => void;
  onMove: (x: number, z: number) => void;
  onUp: () => void;
  events: Ev[];
}

function boardTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, S, S); grd.addColorStop(0, '#f0d8a0'); grd.addColorStop(1, '#dcb878');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(150,100,40,${0.04 + Math.random() * 0.05})`; g.lineWidth = 1 + Math.random() * 2; const y = Math.random() * S; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + (Math.random() - 0.5) * 30); g.stroke(); }
  const u = S / (HALF * 2);                       // pixels per unit
  const P = (v: number) => (v + HALF) * u;
  g.strokeStyle = '#5a3a14'; g.fillStyle = '#5a3a14'; g.lineWidth = 3;
  g.strokeRect(P(-4.55), P(-4.55), 9.1 * u, 9.1 * u);
  // baselines (rounded pill with end circles)
  const base = (y: number) => {
    g.strokeStyle = '#5a3a14'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(P(-BASE_X), P(y - 0.3)); g.lineTo(P(BASE_X), P(y - 0.3)); g.moveTo(P(-BASE_X), P(y + 0.3)); g.lineTo(P(BASE_X), P(y + 0.3)); g.stroke();
    for (const sx of [-BASE_X, BASE_X]) { g.beginPath(); g.arc(P(sx), P(y), 0.3 * u, 0, Math.PI * 2); g.fillStyle = '#c0392b'; g.fill(); g.stroke(); }
  };
  base(BASE_Y); base(-BASE_Y);
  for (const x of [-BASE_X, BASE_X]) for (const y of [-3.75, 3.75]) { void x; void y; }
  // side baselines
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(P(s * (BASE_Y - 0.3)), P(-BASE_X)); g.lineTo(P(s * (BASE_Y - 0.3)), P(BASE_X)); g.moveTo(P(s * (BASE_Y + 0.3)), P(-BASE_X)); g.lineTo(P(s * (BASE_Y + 0.3)), P(BASE_X)); g.stroke();
    for (const sy of [-BASE_X, BASE_X]) { g.beginPath(); g.arc(P(s * BASE_Y), P(sy), 0.3 * u, 0, Math.PI * 2); g.fillStyle = '#c0392b'; g.fill(); g.stroke(); }
  }
  // centre circles
  g.beginPath(); g.arc(P(0), P(0), 1.0 * u, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(P(0), P(0), 0.5 * u, 0, Math.PI * 2); g.fillStyle = '#c0392b'; g.fill(); g.stroke();
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + Math.PI / 8; g.beginPath(); g.moveTo(P(Math.cos(a) * 1.1), P(Math.sin(a) * 1.1)); g.lineTo(P(Math.cos(a) * 2.2), P(Math.sin(a) * 2.2)); g.stroke(); }
  // corner diagonals with arrow tips
  g.lineWidth = 3;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(P(sx * 4.3), P(sy * 4.3)); g.lineTo(P(sx * 2.7), P(sy * 2.7)); g.stroke(); g.beginPath(); g.arc(P(sx * 2.55), P(sy * 2.55), 0.18 * u, 0, Math.PI * 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const coinGeo = (() => {
  const r = COIN_R;
  const pts: [number, number][] = [[0, 0.012], [r * 0.5, 0.012], [r * 0.62, 0.03], [r * 0.9, 0.03], [r, 0.04], [r, 0.07], [r * 0.9, 0.082], [r * 0.5, 0.082], [0, 0.082]];
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28); return g;
})();
const strikerGeo = new THREE.CylinderGeometry(STRIKER_R, STRIKER_R, 0.1, 32);
const COL: Record<string, string> = { W: '#f4ecd6', B: '#1d1a18', Q: '#c4172d' };

function Pieces({ ctl, shadows }: { ctl: Ctl; shadows: boolean }) {
  const refs = useRef<(THREE.Object3D | null)[]>([]);
  const mats = useMemo(() => ({
    W: new THREE.MeshPhysicalMaterial({ color: COL.W, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    B: new THREE.MeshPhysicalMaterial({ color: COL.B, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    Q: new THREE.MeshPhysicalMaterial({ color: COL.Q, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, emissive: '#6a0010', emissiveIntensity: 0.25 }),
    S: new THREE.MeshPhysicalMaterial({ color: '#e8c25a', roughness: 0.15, metalness: 0.5, clearcoat: 1, transparent: true, opacity: 0.92 }),
  }), []);
  const acc = useRef(0);
  const sc = useRef<number[]>([]);
  useFrame((_, dt) => {
    const c = ctl;
    if (c.running) {
      acc.current += Math.min(dt, 0.05);
      const STEP = 1 / 240;
      while (acc.current >= STEP) { step(c.bodies, STEP, c.events); acc.current -= STEP; }
      if (c.events.length) {
        const ev = c.events.splice(0).sort((a, b) => b.v - a.v).slice(0, 3);
        for (const e of ev) { if (e.t === 'hit') sfx.chit(e.v); else if (e.t === 'wall') sfx.cwall(e.v); else sfx.cpocket(); }
      }
      if (!moving(c.bodies)) { acc.current = 0; c.running = false; setTimeout(c.onSettled, 250); }
    }
    for (const b of c.bodies) {
      const o = refs.current[b.id]; if (!o) continue;
      const cur = sc.current[b.id] ?? 1;
      const tgt = b.alive ? 1 : 0;
      const nxt = cur + (tgt - cur) * Math.min(1, dt * 14);
      sc.current[b.id] = nxt;
      o.visible = nxt > 0.03;
      o.position.set(b.x, b.alive ? 0 : -0.08, b.y);
      o.scale.set(nxt, Math.max(0.01, nxt), nxt);
    }
  });
  return (
    <group>
      {ctl.bodies.map((b) => (
        <mesh key={b.id} ref={(m) => { refs.current[b.id] = m; }} geometry={b.kind === 'S' ? strikerGeo : coinGeo} material={mats[b.kind]} castShadow={shadows}
          position={[b.x, 0, b.y]} />
      ))}
    </group>
  );
}

function Aim({ ctl, side }: { ctl: Ctl; side: 'W' | 'B' }) {
  const dots = useRef<THREE.Mesh[]>([]);
  const ring = useRef<THREE.Mesh>(null);
  const N = 16;
  useFrame(() => {
    const a = ctl.aim, s = ctl.bodies.find((b) => b.id === 0)!;
    const on = a.on && !ctl.running;
    for (let i = 0; i < N; i++) {
      const m = dots.current[i]; if (!m) continue;
      const len = 1.2 + a.power * 7.5;
      const t = ((i + 1) / N) * len;
      m.visible = on;
      m.position.set(s.x + Math.cos(a.ang) * (STRIKER_R + t), 0.12, s.y + Math.sin(a.ang) * (STRIKER_R + t));
      m.scale.setScalar(1 - (i / N) * 0.5);
    }
    if (ring.current) {
      ring.current.visible = !ctl.running && s.alive;
      ring.current.position.set(s.x, 0.02, s.y);
    }
    void side;
  });
  return (
    <group>
      {Array.from({ length: N }).map((_, i) => (
        <mesh key={i} ref={(m) => { if (m) dots.current[i] = m; }} visible={false}>
          <sphereGeometry args={[0.07, 10, 8]} /><meshBasicMaterial color="#fff6c0" transparent opacity={0.9} toneMapped={false} />
        </mesh>))}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[STRIKER_R + 0.05, STRIKER_R + 0.12, 32]} /><meshBasicMaterial color="#ffd23a" transparent opacity={0.7} toneMapped={false} /></mesh>
    </group>
  );
}

function Rig({ portrait }: { portrait: boolean }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(0, portrait ? 19.5 : 15, portrait ? 8 : 7.5);
    camera.lookAt(0, 0, portrait ? 0.9 : 0.6);
  }, [camera, portrait]);
  return null;
}

function Board() {
  const tex = useMemo(boardTexture, []);
  const wood = <meshStandardMaterial color="#5b3416" roughness={0.45} metalness={0.1} />;
  const rail = useMemo(() => new RoundedBoxGeometry(8.6, 0.2, 0.7, 3, 0.08), []);
  return (
    <group>
      <mesh position={[0, -0.3, 0]} receiveShadow><boxGeometry args={[12.4, 0.5, 12.4]} />{wood}</mesh>
      <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[10.1, 10.1]} /><meshStandardMaterial map={tex} roughness={0.35} /></mesh>
      {[[0, -5.35, 0], [0, 5.35, 0], [-5.35, 0, Math.PI / 2], [5.35, 0, Math.PI / 2]].map(([x, z, r], i) => (
        <mesh key={i} geometry={rail} position={[x, 0.04, z]} rotation={[0, r, 0]}>{wood}</mesh>))}
      {/* corner blocks */}
      {POCKETS.map(([px, py], i) => (
        <group key={i} position={[px * 1.08, 0, py * 1.08]}>
          <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.55, 0.55, 0.34, 28]} />{wood}</mesh>
          <mesh position={[-px * 0.0, 0.29, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.43, 0.52, 32]} /><meshStandardMaterial color="#d9a93a" metalness={0.9} roughness={0.3} /></mesh>
        </group>))}
      {POCKETS.map(([px, py], i) => (
        <mesh key={'p' + i} position={[px, -0.02, py]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.46, 32]} /><meshBasicMaterial color="#050506" /></mesh>))}
      <mesh position={[0, -0.7, 0]} receiveShadow><cylinderGeometry args={[9.6, 10.2, 0.3, 64]} /><meshStandardMaterial color="#0c0e18" metalness={0.7} roughness={0.35} /></mesh>
    </group>
  );
}

export default function CarromScene({ ctl, shadows, sparkles }: { ctl: Ctl; shadows: boolean; sparkles: boolean }) {
  const portrait = window.innerWidth < window.innerHeight;
  const dragging = useRef(false);
  const down = (e: ThreeEvent<PointerEvent>) => { dragging.current = true; (e.target as any).setPointerCapture?.(e.pointerId); ctl.onDown(e.point.x, e.point.z); };
  const move = (e: ThreeEvent<PointerEvent>) => { if (dragging.current) ctl.onMove(e.point.x, e.point.z); };
  const up = () => { if (dragging.current) { dragging.current = false; ctl.onUp(); } };
  void BASE_Y;
  return (
    <Canvas shadows={shadows} dpr={[1, 2]} camera={{ fov: portrait ? 60 : 40, near: 0.1, far: 200 }} gl={{ antialias: true, powerPreference: 'high-performance' }} style={{ position: 'absolute', inset: 0, touchAction: 'none' }}>
      <color attach="background" args={['#0b0820']} />
      <Backdrop />
      <Rig portrait={portrait} />
      <ambientLight intensity={1.05} />
      <hemisphereLight args={['#ffffff', '#554433', 0.7]} />
      <directionalLight position={[3, 14, 6]} intensity={1.6} castShadow={shadows} shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      <pointLight position={[0, 6, 0]} intensity={30} color="#ffcf8a" distance={22} />
      <Board />
      <Pieces ctl={ctl} shadows={shadows} />
      <Aim ctl={ctl} side="W" />
      {sparkles && <Sparkles count={40} scale={[16, 6, 16]} size={3} speed={0.3} color="#ffb347" position={[0, 3, 0]} />}
      <mesh position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} visible={false}>
        <planeGeometry args={[40, 40]} /><meshBasicMaterial />
      </mesh>
    </Canvas>
  );
}
