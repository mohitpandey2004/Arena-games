import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { HEX, LState, RING, SAFE, YARD_CENTER, cellXZ } from './ludoEngine';

const CAM_ANGLE = [Math.PI, Math.PI / 2, 0, 0]; // camera azimuth so my yard is on the near side

function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8a7a5a'; g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 === 0 ? 24 : 10;
    g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  return new THREE.CanvasTexture(c);
}

function Board() {
  const star = useMemo(starTexture, []);
  const tris = useMemo(() => {
    const mk = (pts: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.computeVertexNormals(); return g;
    };
    const y = 0.081;
    return [
      mk([0, y, 0, -1.5, y, 1.5, -1.5, y, -1.5]),
      mk([0, y, 0, -1.5, y, -1.5, 1.5, y, -1.5]),
      mk([0, y, 0, 1.5, y, -1.5, 1.5, y, 1.5]),
      mk([0, y, 0, 1.5, y, 1.5, -1.5, y, 1.5]),
    ];
  }, []);
  const homeCells: { x: number; z: number; c: number }[] = [];
  for (let c = 0; c < 4; c++) for (let k = 0; k < 5; k++) { const [x, z] = cellXZ(c, 51 + k, 0); homeCells.push({ x, z, c }); }
  return (
    <group>
      <mesh position={[0, -0.25, 0]} receiveShadow>
        <boxGeometry args={[16, 0.5, 16]} />
        <meshStandardMaterial color="#1b1d27" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.004, 0]}>
        <boxGeometry args={[15.2, 0.02, 15.2]} />
        <meshStandardMaterial color="#ff6a00" emissive="#ff6a00" emissiveIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <boxGeometry args={[15, 0.06, 15]} />
        <meshStandardMaterial color="#f2ecdf" roughness={0.6} />
      </mesh>
      {YARD_CENTER.map(([x, z], c) => (
        <group key={c} position={[x, 0.07, z]}>
          <mesh><boxGeometry args={[6, 0.04, 6]} /><meshStandardMaterial color={HEX[c]} roughness={0.5} /></mesh>
          <mesh position={[0, 0.03, 0]}><boxGeometry args={[4.4, 0.03, 4.4]} /><meshStandardMaterial color="#fffaf0" roughness={0.6} /></mesh>
          {[[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].map(([a, b], i) => (
            <mesh key={i} position={[a, 0.05, b]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.5, 28]} /><meshStandardMaterial color={HEX[c]} roughness={0.5} />
            </mesh>
          ))}
        </group>
      ))}
      {RING.map(([c, r], i) => {
        const start = i % 13 === 0;
        const col = start ? HEX[i / 13] : '#fffdf6';
        const isStar = SAFE.has(i) && !start;
        return (
          <group key={i} position={[c - 7, 0.075, r - 7]}>
            <mesh receiveShadow><boxGeometry args={[0.94, 0.05, 0.94]} /><meshStandardMaterial color={col} roughness={0.55} /></mesh>
            {isStar && (
              <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[0.8, 0.8]} /><meshBasicMaterial map={star} transparent depthWrite={false} />
              </mesh>
            )}
          </group>
        );
      })}
      {homeCells.map((h, i) => (
        <mesh key={i} position={[h.x, 0.075, h.z]}><boxGeometry args={[0.94, 0.05, 0.94]} /><meshStandardMaterial color={HEX[h.c]} roughness={0.5} /></mesh>
      ))}
      {tris.map((g, i) => (<mesh key={i} geometry={g}><meshStandardMaterial color={HEX[i]} side={THREE.DoubleSide} roughness={0.5} /></mesh>))}
    </group>
  );
}

const pawnGeo = (() => {
  const pts: [number, number][] = [[0, 0], [0.3, 0], [0.32, 0.06], [0.2, 0.16], [0.12, 0.38], [0.2, 0.46], [0.2, 0.52], [0.1, 0.6], [0, 0.62]];
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 22);
})();
const headGeo = new THREE.SphereGeometry(0.19, 18, 14);

interface PawnProps {
  colour: number; piece: number; pos: number; offset: [number, number]; movable: boolean; onPick: () => void; shadows: boolean;
}

function Pawn({ colour, piece, pos, offset, movable, onPick, shadows }: PawnProps) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const st = useRef({ prev: pos, init: false, queue: [] as THREE.Vector3[], from: new THREE.Vector3(), t: 1, dur: 0.18, hop: 0.35, cur: new THREE.Vector3() });
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: HEX[colour], roughness: 0.3, metalness: 0.25, emissive: HEX[colour], emissiveIntensity: 0 }), [colour]);
  useEffect(() => () => mat.dispose(), [mat]);

  useEffect(() => {
    const s = st.current;
    const target = (p: number) => { const [x, z] = cellXZ(colour, p, piece); return new THREE.Vector3(x + offset[0], 0.1, z + offset[1]); };
    if (!s.init) { s.init = true; s.cur.copy(target(pos)); g.current?.position.copy(s.cur); s.prev = pos; return; }
    if (pos === s.prev) { // only offset changed
      s.queue = [target(pos)]; s.from.copy(s.cur); s.t = 0; s.dur = 0.15; s.hop = 0.05; return;
    }
    const q: THREE.Vector3[] = [];
    if (pos === -1 || s.prev === -1) q.push(target(pos));
    else if (pos > s.prev) for (let p = s.prev + 1; p <= pos; p++) q.push(target(p));
    else q.push(target(pos));
    s.queue = q; s.prev = pos; s.from.copy(s.cur); s.t = 0;
    s.dur = pos === -1 ? 0.55 : 0.17; s.hop = pos === -1 ? 1.2 : 0.35;
  }, [pos, offset[0], offset[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(({ clock }, dt) => {
    const s = st.current, gr = g.current; if (!gr) return;
    if (s.queue.length) {
      s.t = Math.min(1, s.t + dt / s.dur);
      const tgt = s.queue[0];
      s.cur.lerpVectors(s.from, tgt, s.t);
      s.cur.y = 0.1 + Math.sin(Math.PI * s.t) * s.hop;
      if (s.t >= 1) { s.from.copy(tgt); s.queue.shift(); s.t = 0; if (!s.queue.length) s.cur.y = 0.1; }
      gr.position.copy(s.cur);
    }
    const b = body.current;
    if (b) {
      const bob = movable ? 0.18 + Math.sin(clock.elapsedTime * 7 + piece) * 0.14 : 0;
      b.position.y += (bob - b.position.y) * Math.min(1, dt * 12);
    }
    mat.emissiveIntensity += ((movable ? 0.55 : 0) - mat.emissiveIntensity) * Math.min(1, dt * 10);
    if (ring.current) ring.current.visible = movable;
  });

  return (
    <group ref={g} onClick={(e) => { if (e.delta > 6 || !movable) return; e.stopPropagation(); onPick(); }}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.38, 0.5, 28]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.9} />
      </mesh>
      <group ref={body} scale={1.05}>
        <mesh geometry={pawnGeo} material={mat} castShadow={shadows} />
        <mesh geometry={headGeo} material={mat} position={[0, 0.78, 0]} castShadow={shadows} />
      </group>
      {/* bigger invisible tap target */}
      <mesh position={[0, 0.4, 0]} visible={false}><cylinderGeometry args={[0.55, 0.55, 1.2, 8]} /><meshBasicMaterial /></mesh>
    </group>
  );
}

// ---- dice ----
const FACE_NORMALS: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0), 6: new THREE.Euler(Math.PI, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2), 4: new THREE.Euler(0, 0, -Math.PI / 2),
  2: new THREE.Euler(-Math.PI / 2, 0, 0), 5: new THREE.Euler(Math.PI / 2, 0, 0),
};
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]], 2: [[0.25, 0.25], [0.75, 0.75]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.25, 0.22], [0.75, 0.22], [0.25, 0.5], [0.75, 0.5], [0.25, 0.78], [0.75, 0.78]],
};
export function faceTex(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#d8cfb8'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  g.fillStyle = n === 1 ? '#e53935' : '#1b1d27';
  for (const [x, y] of PIPS[n]) { g.beginPath(); g.arc(x * 128, y * 128, n === 1 ? 17 : 12, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

function Dice({ value, nonce, active, colour, onTap }: { value: number; nonce: number; active: boolean; colour: number; onTap: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const mats = useMemo(() => [3, 4, 1, 6, 2, 5].map((n) => new THREE.MeshStandardMaterial({ map: faceTex(n), roughness: 0.35 })), []);
  const anim = useRef({ t: 1, from: new THREE.Quaternion(), to: new THREE.Quaternion(), spin: new THREE.Vector3(), last: nonce });
  const target = useMemo(() => new THREE.Quaternion().setFromEuler(FACE_NORMALS[value] || FACE_NORMALS[1]), [value]);

  useEffect(() => {
    const a = anim.current;
    if (nonce !== a.last) {
      a.last = nonce; a.t = 0;
      a.spin.set(8 + Math.random() * 6, 6 + Math.random() * 8, 7 + Math.random() * 6);
    }
  }, [nonce]);
  useFrame(({ clock }, dt) => {
    const g = ref.current; if (!g) return;
    const a = anim.current;
    if (a.t < 1) {
      a.t = Math.min(1, a.t + dt / 0.9);
      const k = 1 - a.t;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a.spin.x * k * k * 2, a.spin.y * k * k * 2, a.spin.z * k * k * 2));
      g.quaternion.copy(target).multiply(q);
      g.position.y = 1.8 + Math.sin(Math.PI * a.t) * 1.3;
    } else {
      g.quaternion.slerp(target, Math.min(1, dt * 12));
      g.position.y = 1.8 + (active ? Math.sin(clock.elapsedTime * 3) * 0.08 : 0);
    }
  });
  return (
    <group>
      <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.9, 1.15, 40]} /><meshBasicMaterial color={HEX[colour]} transparent opacity={active ? 0.95 : 0.4} />
      </mesh>
      <group ref={ref} position={[0, 1.8, 0]} scale={1.5} onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); onTap(); }}>
        <mesh material={mats} castShadow><boxGeometry args={[1, 1, 1]} /></mesh>
      </group>
    </group>
  );
}

export interface LudoSceneProps {
  st: LState; shownDice: number; nonce: number; movable: number[]; canRoll: boolean;
  onPick: (piece: number) => void; onRoll: () => void; myColour: number; quality: 'high' | 'medium' | 'low'; idle: boolean;
}

export default function LudoScene(p: LudoSceneProps) {
  const high = p.quality === 'high';
  // offsets for stacked pieces
  const offsets = useMemo(() => {
    const map = new Map<string, { c: number; i: number }[]>();
    p.st.seats.forEach((c) => p.st.pos[c].forEach((r, i) => {
      const [x, z] = cellXZ(c, r, i);
      const key = r === -1 || r === 56 ? `${c}-${i}-solo` : `${x.toFixed(2)},${z.toFixed(2)}`;
      (map.get(key) || map.set(key, []).get(key)!).push({ c, i });
    }));
    const out: Record<string, [number, number]> = {};
    map.forEach((arr) => arr.forEach((e, k) => {
      if (arr.length === 1) out[`${e.c}-${e.i}`] = [0, 0];
      else { const a = (k / arr.length) * Math.PI * 2; out[`${e.c}-${e.i}`] = [Math.cos(a) * 0.22, Math.sin(a) * 0.22]; }
    }));
    return out;
  }, [p.st.pos, p.st.seats]);

  const ang = CAM_ANGLE[p.myColour] ?? 0;
  const portrait = window.innerWidth < window.innerHeight;
  const d = portrait ? 15 : 13, h = portrait ? 25 : 17;
  const cam: [number, number, number] = [Math.sin(ang) * d, h, Math.cos(ang) * d];
  return (
    <Canvas
      key={`${p.myColour}-${p.quality}-${p.idle ? 'm' : 'g'}`}
      shadows={high}
      dpr={p.quality === 'low' ? [1, 1.5] : [1, 2.25]}
      camera={{ position: cam, fov: portrait ? 58 : 40 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <color attach="background" args={['#07080d']} />
      <fog attach="fog" args={['#07080d', 30, 60]} />
      <ambientLight intensity={0.95} />
      <hemisphereLight args={['#ffffff', '#443322', 0.7]} />
      <directionalLight position={[6, 14, 6]} intensity={1.5} castShadow={high} shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} />
      <pointLight position={[-9, 5, -9]} intensity={50} color="#ff6a00" distance={30} />
      <Board />
      {p.st.seats.map((c) => p.st.pos[c].map((r, i) => (
        <Pawn key={`${c}-${i}`} colour={c} piece={i} pos={r} offset={offsets[`${c}-${i}`] || [0, 0]}
          movable={c === p.st.turn && p.movable.includes(i)} onPick={() => p.onPick(i)} shadows={high} />
      )))}
      <Dice value={p.shownDice} nonce={p.nonce} active={p.canRoll} colour={p.st.turn} onTap={p.onRoll} />
      {p.quality !== 'low' && <Sparkles count={60} scale={[22, 8, 22]} size={3} speed={0.4} color="#ff8a2a" position={[0, 4, 0]} />}
      <OrbitControls makeDefault enablePan={false} minDistance={10} maxDistance={46} minPolarAngle={0.3} maxPolarAngle={1.35}
        enableDamping dampingFactor={0.08} autoRotate={p.idle} autoRotateSpeed={0.6} />
    </Canvas>
  );
}
