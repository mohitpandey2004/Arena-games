import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles } from '@react-three/drei';
import { FpsCap, fpsFor } from './perf';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { sfx } from './sound';
import { useTheme } from './themes';
import { DiceSkin, PawnStyle, useCosmetics } from './cosmetics';
import { Backdrop, Podium } from './Backdrop';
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

const mix = (hex: string, w: number) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), w).getHexString();
const tileGeo = new RoundedBoxGeometry(0.92, 0.07, 0.92, 3, 0.03);

function Board() {
  const th = useTheme().ludo;
  const star = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d')!;
    g.shadowColor = '#ffb300'; g.shadowBlur = 10; g.fillStyle = '#d99a00'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 === 0 ? 34 : 15; g.lineTo(48 + Math.cos(a) * r, 50 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    return new THREE.CanvasTexture(c);
  }, []);
  const arrow = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!; g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath(); g.moveTo(14, 32); g.lineTo(46, 14); g.lineTo(46, 50); g.closePath(); g.fill();
    return new THREE.CanvasTexture(c);
  }, []);
  const mats = useMemo(() => ({
    tile: new THREE.MeshPhysicalMaterial({ color: th.tile, roughness: 0.35, clearcoat: 0.5 }),
    col: HEX.map((h) => new THREE.MeshPhysicalMaterial({ color: h, roughness: 0.3, clearcoat: 0.8, emissive: h, emissiveIntensity: 0.18 })),
    lightCol: HEX.map((h) => new THREE.MeshPhysicalMaterial({ color: mix(h, 0.55), roughness: 0.3, clearcoat: 0.8 })),
  }), [th.tile]);
  const tris = useMemo(() => {
    const mk = (pts: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.computeVertexNormals(); return g; };
    const y = 0.125;
    return [
      mk([0, y, 0, -1.5, y, 1.5, -1.5, y, -1.5]), mk([0, y, 0, -1.5, y, -1.5, 1.5, y, -1.5]),
      mk([0, y, 0, 1.5, y, -1.5, 1.5, y, 1.5]), mk([0, y, 0, 1.5, y, 1.5, -1.5, y, 1.5]),
    ];
  }, []);
  const homeCells: { x: number; z: number; c: number }[] = [];
  for (let c = 0; c < 4; c++) for (let k = 0; k < 5; k++) { const [x, z] = cellXZ(c, 51 + k, 0); homeCells.push({ x, z, c }); }
  const yardPlate = useMemo(() => new RoundedBoxGeometry(6, 0.08, 6, 3, 0.12), []);
  const yardInner = useMemo(() => new RoundedBoxGeometry(4.5, 0.06, 4.5, 3, 0.35), []);
  const gold = <meshStandardMaterial color={th.frame} metalness={0.95} roughness={0.25} />;
  return (
    <group>
      <mesh position={[0, -0.3, 0]} receiveShadow><boxGeometry args={[16.8, 0.6, 16.8]} /><meshStandardMaterial color={th.under} metalness={0.7} roughness={0.35} /></mesh>
      <mesh position={[0, 0.03, 0]}><boxGeometry args={[16.3, 0.1, 16.3]} />{gold}</mesh>
      {[[-8.15, -8.15], [8.15, -8.15], [8.15, 8.15], [-8.15, 8.15]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.12, z]}><sphereGeometry args={[0.28, 20, 14]} />{gold}</mesh>))}
      <mesh position={[0, 0.07, 0]} receiveShadow><boxGeometry args={[15.3, 0.08, 15.3]} /><meshPhysicalMaterial color={th.base} roughness={0.5} clearcoat={0.4} /></mesh>
      {YARD_CENTER.map(([x, z], c) => (
        <group key={c} position={[x, 0.1, z]}>
          <mesh geometry={yardPlate} material={mats.col[c]} />
          <mesh geometry={yardInner} position={[0, 0.05, 0]} material={mats.lightCol[c]} />
          {[[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].map(([a, b], i) => (
            <group key={i} position={[a, 0.09, b]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.62, 32]} /><meshStandardMaterial color={HEX[c]} emissive={HEX[c]} emissiveIntensity={0.35} roughness={0.4} /></mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}><circleGeometry args={[0.46, 32]} /><meshStandardMaterial color="#fffaf0" roughness={0.5} /></mesh>
            </group>
          ))}
        </group>
      ))}
      {RING.map(([c, r], i) => {
        const start = i % 13 === 0;
        const isStar = SAFE.has(i) && !start;
        return (
          <group key={i} position={[c - 7, 0.12, r - 7]}>
            <mesh geometry={tileGeo} material={start ? mats.col[i / 13] : mats.tile} receiveShadow />
            {isStar && (<mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.8, 0.8]} /><meshBasicMaterial map={star} transparent depthWrite={false} /></mesh>)}
            {start && (<mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, [0, -Math.PI / 2, Math.PI, Math.PI / 2][i / 13]]}><planeGeometry args={[0.6, 0.6]} /><meshBasicMaterial map={arrow} transparent depthWrite={false} /></mesh>)}
          </group>
        );
      })}
      {homeCells.map((h, i) => (
        <mesh key={i} geometry={tileGeo} material={mats.col[h.c]} position={[h.x, 0.12, h.z]} />
      ))}
      {tris.map((g, i) => (<mesh key={i} geometry={g}><meshPhysicalMaterial color={HEX[i]} side={THREE.DoubleSide} roughness={0.3} clearcoat={0.9} emissive={HEX[i]} emissiveIntensity={0.25} /></mesh>))}
      <mesh position={[0, 0.14, 0]}><cylinderGeometry args={[0.55, 0.62, 0.08, 40]} />{gold}</mesh>
    </group>
  );
}

function TurnGlow({ colour }: { colour: number }) {
  const m = useRef<THREE.Mesh>(null);
  const [x, z] = YARD_CENTER[colour];
  useFrame(({ clock }) => {
    if (!m.current) return;
    (m.current.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(clock.elapsedTime * 4) * 0.2;
  });
  return (
    <mesh ref={m} position={[x, 0.26, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[2.55, 3.05, 4, 1, Math.PI / 4]} />
      <meshBasicMaterial color={HEX[colour]} transparent opacity={0.5} depthWrite={false} />
    </mesh>
  );
}

const pawnGeo = (() => {
  const pts: [number, number][] = [[0, 0], [0.33, 0], [0.35, 0.05], [0.31, 0.1], [0.2, 0.18], [0.14, 0.34], [0.13, 0.42], [0.24, 0.46], [0.24, 0.52], [0.14, 0.58], [0, 0.6]];
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 22);
})();
const headGeo = new THREE.SphereGeometry(0.19, 18, 14);


function Confetti() {
  const N = 160;
  const ref = useRef<THREE.Points>(null);
  const { pos, col, vel } = useMemo(() => {
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = new Float32Array(N * 2);
    const pal = ['#ff3b3b', '#38d26b', '#ffd23a', '#3a8bff', '#ff7a1a', '#c86bff', '#ffffff'].map((c) => new THREE.Color(c));
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 18; pos[i * 3 + 1] = 4 + Math.random() * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 18;
      const c = pal[i % pal.length]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      vel[i * 2] = 1.2 + Math.random() * 1.6; vel[i * 2 + 1] = Math.random() * 6;
    }
    return { pos, col, vel };
  }, []);
  useFrame(({ clock }, dt) => {
    const p = ref.current; if (!p) return;
    const a = p.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      let y = a.getY(i) - vel[i * 2] * dt * 2.2;
      if (y < 0) y = 14;
      a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(clock.elapsedTime * 2 + vel[i * 2 + 1]) * dt * 1.4);
    }
    a.needsUpdate = true;
  });
  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" array={pos} count={N} itemSize={3} />
        <bufferAttribute attach="attributes-color" array={col} count={N} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.34} vertexColors sizeAttenuation toneMapped={false} />
    </points>
  );
}

interface PawnProps {
  colour: number; piece: number; pos: number; offset: [number, number]; movable: boolean; onPick: () => void; shadows: boolean; dice: number | null;
}

const ease = (t: number) => t * t * (3 - 2 * t);

function Pawn({ colour, piece, pos, offset, movable, onPick, shadows, dice }: PawnProps) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const wave = useRef<THREE.Mesh>(null);
  const dest = useRef<THREE.Mesh>(null);
  const st = useRef({ prev: pos, init: false, queue: [] as THREE.Vector3[], from: new THREE.Vector3(), t: 1, dur: 0.18, hop: 0.35, cur: new THREE.Vector3(), kill: false, wv: 1, wcol: '#ffffff', wbig: 1, sq: 1 });
  const cos = useCosmetics();
  const crystal = cos.pawn === 'crystal';
  const trail = useRef<THREE.Object3D>(null);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial(crystal
    ? { color: HEX[colour], roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.74, emissive: HEX[colour], emissiveIntensity: 0.25 }
    : { color: HEX[colour], roughness: 0.22, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, emissive: HEX[colour], emissiveIntensity: 0 }), [colour, crystal]);
  const waveMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), []);
  useEffect(() => () => { mat.dispose(); waveMat.dispose(); }, [mat, waveMat]);

  const spawnWave = (x: number, z: number, col: string, big: number) => {
    const s = st.current; s.wv = 0; s.wcol = col; s.wbig = big;
    waveMat.color.set(col);
    if (wave.current) wave.current.position.set(x, 0.3, z);
  };

  useEffect(() => {
    const s = st.current;
    const target = (p: number) => { const [x, z] = cellXZ(colour, p, piece); return new THREE.Vector3(x + offset[0], 0.12, z + offset[1]); };
    if (!s.init) { s.init = true; s.cur.copy(target(pos)); g.current?.position.copy(s.cur); s.prev = pos; return; }
    if (pos === s.prev) { // only offset changed
      s.queue = [target(pos)]; s.from.copy(s.cur); s.t = 0; s.dur = 0.15; s.hop = 0.05; return;
    }
    const q: THREE.Vector3[] = [];
    const killed = pos === -1 && s.prev >= 0;
    if (pos === -1 || s.prev === -1) q.push(target(pos));
    else if (pos > s.prev) for (let p = s.prev + 1; p <= pos; p++) q.push(target(p));
    else q.push(target(pos));
    s.queue = q; s.prev = pos; s.from.copy(s.cur); s.t = 0;
    s.kill = killed;
    s.dur = killed ? 0.95 : pos === -1 ? 0.55 : 0.2; s.hop = killed ? 3.2 : pos === -1 ? 1.2 : 0.42;
    if (killed) spawnWave(s.cur.x, s.cur.z, '#ff3b1f', 1.9);
  }, [pos, offset[0], offset[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(({ clock }, dt) => {
    const s = st.current, gr = g.current; if (!gr) return;
    let flying = false, sqT = 1;
    if (s.queue.length) {
      s.t = Math.min(1, s.t + dt / s.dur);
      const tgt = s.queue[0];
      const e = ease(s.t);
      s.cur.lerpVectors(s.from, tgt, e);
      s.cur.y = 0.12 + Math.sin(Math.PI * s.t) * s.hop;
      flying = true;
      sqT = s.t < 0.14 ? 1 - 0.18 * (s.t / 0.14) : s.t > 0.86 ? 0.8 + 0.2 * ((1 - s.t) / 0.14) : 1.12;
      if (s.kill) gr.rotation.y += dt * 22;
      if (s.t >= 1) {
        s.from.copy(tgt); s.queue.shift(); s.t = 0;
        const last = !s.queue.length;
        if (s.queue.length || s.dur < 0.3) sfx.step();
        if (last) {
          s.cur.y = 0.12;
          if (s.kill) { s.kill = false; gr.rotation.y = 0; }
          else if (s.dur < 0.3 && s.prev >= 0) spawnWave(tgt.x, tgt.z, HEX[colour], 1);
          sqT = 0.8;
        }
      }
      gr.position.copy(s.cur);
    }
    const b = body.current;
    if (b) {
      const bob = movable ? 0.18 + Math.sin(clock.elapsedTime * 7 + piece) * 0.14 : 0;
      b.position.y += (bob - b.position.y) * Math.min(1, dt * 12);
      s.sq += (sqT - s.sq) * Math.min(1, dt * 22);
      const k = flying || Math.abs(s.sq - 1) > 0.01 ? s.sq : 1;
      b.scale.set(1.05 / Math.sqrt(k), 1.05 * k, 1.05 / Math.sqrt(k));
    }
    const baseE = crystal ? 0.25 : 0;
    mat.emissiveIntensity += (((s.kill ? 1.3 : movable ? 0.55 : baseE)) - mat.emissiveIntensity) * Math.min(1, dt * 10);
    if (trail.current) trail.current.visible = flying;
    if (ring.current) ring.current.visible = movable;
    if (shadow.current) { shadow.current.position.y = 0.135 - gr.position.y; const k = Math.max(0.4, 1 - (gr.position.y - 0.12) * 0.4); shadow.current.scale.setScalar(k); }
    // landing / kill shock-wave
    const w = wave.current;
    if (w) {
      if (s.wv < 1) {
        s.wv = Math.min(1, s.wv + dt / 0.55);
        w.visible = true; w.scale.setScalar(1 + s.wv * 2.6 * s.wbig); waveMat.opacity = (1 - s.wv) * 0.85;
      } else w.visible = false;
    }
    // destination marker
    if (dest.current) {
      dest.current.visible = movable && dice !== null;
      if (dest.current.visible) {
        const d = pos === -1 ? 0 : pos + (dice as number);
        const [x, z] = cellXZ(colour, d, piece);
        dest.current.position.set(x, 0.3, z);
        const pulse = 1 + Math.sin(clock.elapsedTime * 6) * 0.12;
        dest.current.scale.setScalar(pulse);
      }
    }
  });

  return (
    <>
      <mesh ref={wave} rotation={[-Math.PI / 2, 0, 0]} visible={false} material={waveMat}>
        <ringGeometry args={[0.3, 0.42, 36]} />
      </mesh>
      <mesh ref={dest} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.26, 0.44, 28]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.95} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={g} onClick={(e) => { if (e.delta > 6 || !movable) return; e.stopPropagation(); onPick(); }}>
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.38, 0.5, 28]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.9} />
        </mesh>
        <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <circleGeometry args={[0.36, 20]} /><meshBasicMaterial color="#000" transparent opacity={0.3} depthWrite={false} />
        </mesh>
        {cos.trail && shadows && <Sparkles ref={trail as any} count={10} scale={[1.2, 1.4, 1.2]} size={6} speed={1.8} color={HEX[colour]} position={[0, 0.6, 0]} />}
        <group ref={body} scale={1.05}>
          <mesh geometry={pawnGeo} material={mat} castShadow={shadows} />
          <mesh geometry={headGeo} material={mat} position={[0, 0.78, 0]} castShadow={shadows} />
        </group>
        <mesh position={[0, 0.4, 0]} visible={false}><cylinderGeometry args={[0.55, 0.55, 1.2, 8]} /><meshBasicMaterial /></mesh>
      </group>
    </>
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

const diceGeo = new RoundedBoxGeometry(1, 1, 1, 6, 0.2);
function diceMats(colour: number, skin: DiceSkin = 'default') {
  const mats = [3, 4, 1, 6, 2, 5].map((n) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 110, 20, 128, 128, 190);
    if (skin === 'gold') { grd.addColorStop(0, '#ffe08a'); grd.addColorStop(1, '#a8740a'); }
    else if (skin === 'fire') { grd.addColorStop(0, '#ff8a1a'); grd.addColorStop(1, '#8c1200'); }
    else { grd.addColorStop(0, '#' + new THREE.Color(HEX[colour]).multiplyScalar(0.8).getHexString()); grd.addColorStop(1, '#' + new THREE.Color(HEX[colour]).multiplyScalar(0.38).getHexString()); }
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    for (const [x, y] of PIPS[n]) {
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
      g.fillStyle = skin === 'gold' ? '#3a2600' : skin === 'fire' ? '#fff2c0' : n === 1 ? '#ffe08a' : '#ffffff';
      g.beginPath(); g.arc(x * 256, y * 256, n === 1 ? 42 : 30, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: skin === 'gold' ? 0.22 : 0.35, metalness: skin === 'gold' ? 0.55 : 0.05, clearcoat: 0.5, clearcoatRoughness: 0.2,
      ...(skin === 'fire' ? { emissive: new THREE.Color('#ff4500'), emissiveMap: t, emissiveIntensity: 0.55 } : {}) });
  });
  return mats;
}

function Dice({ value, nonce, active, colour, onTap, rollStyle }: { value: number; nonce: number; active: boolean; colour: number; onTap: () => void; rollStyle: 'roll' | 'stable' }) {
  const ref = useRef<THREE.Group>(null);
  const skin = useCosmetics().dice;
  const mats = useMemo(() => diceMats(colour, skin), [colour, skin]);
  useEffect(() => () => mats.forEach((m) => { m.map?.dispose(); m.dispose(); }), [mats]);
  const anim = useRef({ t: 1, spin: new THREE.Vector3(), last: nonce, pop: 1, b: 1 });
  const shade = useRef<THREE.Mesh>(null);
  const target = useMemo(() => new THREE.Quaternion().setFromEuler(FACE_NORMALS[value] || FACE_NORMALS[1]), [value]);

  useEffect(() => {
    const a = anim.current;
    if (nonce !== a.last) {
      a.last = nonce;
      if (rollStyle === 'roll') { a.t = 0; a.spin.set(8 + Math.random() * 6, 6 + Math.random() * 8, 7 + Math.random() * 6); sfx.diceRoll(); setTimeout(sfx.diceLand, 850); }
      else { a.pop = 0; ref.current?.quaternion.copy(target); sfx.diceLand(); }
    }
  }, [nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(({ clock }, dt) => {
    const g = ref.current; if (!g) return;
    const a = anim.current;
    if (rollStyle === 'roll' && a.t < 1) {
      a.t = Math.min(1, a.t + dt / 0.9); if (a.t >= 1) a.b = 0;
      const k = 1 - a.t;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a.spin.x * k * k * 2, a.spin.y * k * k * 2, a.spin.z * k * k * 2));
      g.quaternion.copy(target).multiply(q);
      g.position.y = 1.8 + Math.sin(Math.PI * a.t) * 1.3;
      g.scale.setScalar(1.5);
    } else {
      g.quaternion.slerp(target, Math.min(1, dt * 14));
      if (a.b < 1) a.b = Math.min(1, a.b + dt / 0.5);
      // calm: no repeated bouncing / size pulsing once the dice has landed
      g.position.y = 1.8 + (active ? Math.sin(clock.elapsedTime * 2.2) * 0.05 : 0);
      a.pop = Math.min(1, a.pop + dt * 5);
      g.scale.setScalar(1.5 * (1 + Math.sin(Math.PI * a.pop) * 0.12));
    }
    if (shade.current) { const h = g.position.y - 1.8; shade.current.scale.setScalar(Math.max(0.5, 1.1 - h * 0.25)); (shade.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, 0.4 - h * 0.12); }
  });
  return (
    <group>
      <mesh ref={shade} position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.05, 32]} /><meshBasicMaterial color="#000" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.0, 1.25, 48]} /><meshBasicMaterial color={HEX[colour]} transparent opacity={active ? 0.95 : 0.4} />
      </mesh>
      {skin === 'fire' && <>
        <Sparkles count={26} scale={[2.6, 2.6, 2.6]} size={7} speed={1.6} color="#ff6a1a" position={[0, 2.2, 0]} noise={[0, 2, 0]} />
        <pointLight position={[0, 2.6, 0]} color="#ff5a1a" intensity={14} distance={8} />
      </>}
      <group ref={ref} position={[0, 1.8, 0]} scale={1.5} onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); onTap(); }}>
        <mesh geometry={diceGeo} material={mats} castShadow />
      </group>
    </group>
  );
}

export interface LudoSceneProps {
  st: LState; shownDice: number; nonce: number; movable: number[]; canRoll: boolean;
  onPick: (piece: number) => void; onRoll: () => void; rollStyle: 'roll' | 'stable'; lockView: boolean; myColour: number; quality: 'high' | 'medium' | 'low'; idle: boolean;
}

function LudoSceneInner(p: LudoSceneProps) {
  const [ck, setCk] = useState(0); // bumped when the GPU context is restored -> clean remount, no black textures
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
      key={`${p.myColour}-${p.quality}-${p.idle ? 'm' : 'g'}-${p.lockView ? 'L' : 'F'}-${ck}`}
      onCreated={({ gl }) => {
        const el = gl.domElement; (window as any).__gl = gl;
        el.addEventListener('webglcontextlost', (e) => e.preventDefault());
        el.addEventListener('webglcontextrestored', () => setCk((k) => k + 1));
      }}
      shadows={high}
      dpr={p.quality === 'low' ? 1 : p.quality === 'medium' ? [1, 1.5] : [1, 2]}
      camera={{ position: cam, fov: portrait ? 58 : 40 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <FpsCap fps={fpsFor(p.quality)} />
      <color attach="background" args={['#0b0820']} />
      <Backdrop />
      <Podium y={-0.85} r={12} />
      <ambientLight intensity={0.95} />
      <hemisphereLight args={['#ffffff', '#443322', 0.7]} />
      <directionalLight position={[6, 14, 6]} intensity={1.5} castShadow={high} shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} />
      <pointLight position={[-9, 5, -9]} intensity={50} color="#ff6a00" distance={30} />
      <Board />
      {p.st.seats.map((c) => p.st.pos[c].map((r, i) => (
        <Pawn key={`${c}-${i}`} colour={c} piece={i} pos={r} offset={offsets[`${c}-${i}`] || [0, 0]}
          movable={c === p.st.turn && p.movable.includes(i)} onPick={() => p.onPick(i)} shadows={high} dice={p.st.dice} />
      )))}
      <Dice value={p.shownDice} nonce={p.nonce} active={p.canRoll} colour={p.st.turn} onTap={p.onRoll} rollStyle={p.rollStyle} />
      {p.st.winner === null && <TurnGlow colour={p.st.turn} />}
      {p.st.winner !== null && <Confetti />}
      {p.st.seats.map((c) => (<pointLight key={c} position={[YARD_CENTER[c][0] * 1.2, 3, YARD_CENTER[c][1] * 1.2]} color={HEX[c]} intensity={c === p.st.turn ? 26 : 8} distance={10} />))}
      {high && <><Sparkles count={50} scale={[24, 9, 24]} size={3} speed={0.4} color="#ff8a2a" position={[0, 4, 0]} /><Sparkles count={40} scale={[24, 9, 24]} size={3} speed={0.3} color="#9a7cff" position={[0, 5, 0]} /></>}
      <OrbitControls makeDefault enabled={!p.lockView || p.idle} enablePan={false} minDistance={10} maxDistance={46} minPolarAngle={0.3} maxPolarAngle={1.35}
        enableDamping dampingFactor={0.08} autoRotate={p.idle} autoRotateSpeed={0.6} />
    </Canvas>
  );
}

const LudoSceneMemo = memo(LudoSceneInner);
/** Re-renders the 3D tree only when real data changes (not on timer ticks); callbacks always call the latest handlers. */
export default function LudoScene(p: LudoSceneProps) {
  const r = useRef(p); r.current = p;
  const fn = useMemo(() => ({ onPick: (...a: any[]) => (r.current as any).onPick(...a), onRoll: (...a: any[]) => (r.current as any).onRoll(...a) }), []);
  return <LudoSceneMemo {...p} {...(fn as any)} />;
}
