import { memo, useEffect, useMemo, useRef } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry, RoomEnvironment } from 'three-stdlib';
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
  cam: { el: number; yaw: number; zoom: number; base: number; multi: boolean };   // camera: elevation (rad), extra yaw, zoom, base yaw (pi for the 2nd online player)
}

// ---------- board texture (warm wood, orange-brown lines, red baseline circles, rosette centre) ----------
let _board: THREE.CanvasTexture | null = null;
/** The big wood texture is painted once and reused for every new game (painting it again froze phones for ~1 s). */
const boardTexture = () => (_board ||= paintBoard());
function paintBoard() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, S); grd.addColorStop(0, '#efc08a'); grd.addColorStop(0.5, '#e8b57a'); grd.addColorStop(1, '#dfa86d');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  // fine horizontal wood grain
  for (let i = 0; i < 900; i++) {
    const y = Math.random() * S, a = 0.025 + Math.random() * 0.07;
    g.strokeStyle = Math.random() < 0.55 ? `rgba(150,85,35,${a})` : `rgba(255,236,200,${a * 0.9})`; g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + (Math.random() - 0.5) * 26, S * 0.66, y + (Math.random() - 0.5) * 26, S, y + (Math.random() - 0.5) * 20); g.stroke();
  }
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(130,70,20,${0.02 + Math.random() * 0.03})`; g.fillRect(0, Math.random() * S, S, 14 + Math.random() * 50); }
  const u = S / (HALF * 2), P = (v: number) => (v + HALF) * u;
  const LINE = '#c27a3c';
  g.strokeStyle = LINE; g.lineWidth = 4; g.lineCap = 'round';
  const stadium = (cx: number, cy: number, horiz: boolean) => {
    const L = BASE_X, r = 0.3;
    g.beginPath();
    if (horiz) { g.moveTo(P(cx - L), P(cy - r)); g.lineTo(P(cx + L), P(cy - r)); g.arc(P(cx + L), P(cy), r * u, -Math.PI / 2, Math.PI / 2); g.lineTo(P(cx - L), P(cy + r)); g.arc(P(cx - L), P(cy), r * u, Math.PI / 2, -Math.PI / 2); }
    else { g.moveTo(P(cx - r), P(cy - L)); g.lineTo(P(cx - r), P(cy + L)); g.arc(P(cx), P(cy + L), r * u, Math.PI, 0, true); g.lineTo(P(cx + r), P(cy - L)); g.arc(P(cx), P(cy - L), r * u, 0, Math.PI, true); }
    g.closePath(); g.stroke();
    for (const sg of [-L, L]) { // golden dots with a brown ring
      const x = P(horiz ? cx + sg : cx), y = P(horiz ? cy : cy + sg);
      g.beginPath(); g.arc(x, y, 0.3 * u, 0, Math.PI * 2); g.fillStyle = '#eaa728'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#c9772c'; g.stroke();
    }
    g.lineWidth = 4; g.strokeStyle = LINE;
  };
  stadium(0, BASE_Y, true); stadium(0, -BASE_Y, true); stadium(BASE_Y, 0, false); stadium(-BASE_Y, 0, false);
  // carved centre mandala (engraved, slightly darker than the wood)
  const ENG = 'rgba(160,88,36,0.75)';
  g.strokeStyle = ENG; g.lineWidth = 3;
  const ring = (r: number, w = 3) => { g.lineWidth = w; g.beginPath(); g.arc(P(0), P(0), r * u, 0, Math.PI * 2); g.stroke(); };
  ring(1.8, 5); ring(1.62, 2.5); ring(0.95, 3); ring(0.62, 3); ring(0.34, 3);
  for (let k = 0; k < 12; k++) { // outer petals
    const a = (k * Math.PI) / 6; g.save(); g.translate(P(0), P(0)); g.rotate(a);
    g.beginPath(); g.ellipse(0, -1.28 * u, 0.2 * u, 0.3 * u, 0, 0, Math.PI * 2); g.lineWidth = 2.6; g.stroke();
    g.beginPath(); g.moveTo(0, -0.97 * u); g.lineTo(-0.14 * u, -1.16 * u); g.lineTo(0, -1.6 * u); g.lineTo(0.14 * u, -1.16 * u); g.closePath(); g.lineWidth = 2.2; g.stroke(); g.restore();
  }
  for (let k = 0; k < 8; k++) { // inner petals
    const a = (k * Math.PI) / 4; g.save(); g.translate(P(0), P(0)); g.rotate(a);
    g.beginPath(); g.ellipse(0, -0.48 * u, 0.1 * u, 0.2 * u, 0, 0, Math.PI * 2); g.lineWidth = 2.4; g.stroke(); g.restore();
  }
  g.beginPath(); g.arc(P(0), P(0), 0.2 * u, 0, Math.PI * 2); g.fillStyle = 'rgba(200,100,40,0.35)'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

const lathe = (r: number, h: number) => {
  const q: [number, number][] = [[0, 0], [r * 0.9, 0], [r, h * 0.12], [r, h * 0.78], [r * 0.93, h], [r * 0.8, h], [r * 0.76, h * 0.84], [r * 0.64, h * 0.84], [r * 0.6, h], [r * 0.48, h], [r * 0.44, h * 0.84], [r * 0.2, h * 0.84], [0, h * 0.84]];
  return new THREE.LatheGeometry(q.map(([x, y]) => new THREE.Vector2(x, y)), 40);
};
const coinGeo = lathe(COIN_R, 0.12);
const strikerGeo = (() => { const r = STRIKER_R, h = 0.14; const q: [number, number][] = [[0, 0], [r * 0.92, 0], [r, h * 0.15], [r, h * 0.85], [r * 0.92, h], [0, h]]; return new THREE.LatheGeometry(q.map(([x, y]) => new THREE.Vector2(x, y)), 48); })();
const COL: Record<string, string> = { W: '#f6e9d2', B: '#25262b', Q: '#d6212e' };

function rosetteTex() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.fillStyle = '#fbf3e3'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.strokeStyle = '#d98b4a'; g.lineWidth = 3;
  for (let k = 0; k < 12; k++) { g.save(); g.rotate((k * Math.PI) / 6); g.beginPath(); g.ellipse(0, -62, 20, 46, 0, 0, Math.PI * 2); g.stroke(); g.restore(); }
  g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fillStyle = '#e8a35a'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const arrowTex = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 16; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,220,80,0.15)'); gr.addColorStop(0.5, '#ffb02e'); gr.addColorStop(1, '#ff3b1e');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 16); return new THREE.CanvasTexture(c);
})();
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,0.5)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();

function Env() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new (RoomEnvironment as any)(), 0.04).texture;
    scene.environment = env; (scene as any).environmentIntensity = 0.55;
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Pieces({ ctl, shadows }: { ctl: Ctl; shadows: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const mats = useMemo(() => {
    const m = (color: string, extra: object = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, ...extra });
    return {
      W: m(COL.W), B: m(COL.B, { roughness: 0.2 }), Q: m(COL.Q, { emissive: '#500008', emissiveIntensity: 0.25 }),
      S: m('#f7efe0', { roughness: 0.22 }),
      sh: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      decal: new THREE.MeshBasicMaterial({ map: rosetteTex(), toneMapped: false }),
    };
  }, []);
  const acc = useRef(0);
  const sc = useRef<number[]>([]);
  useEffect(() => { sc.current = []; acc.current = 0; }, [ctl]);   // a new game re-uses this canvas: start with every coin at full size
  useFrame((_, dt) => {
    const c = ctl;
    if (c.running) {
      acc.current += Math.min(dt, 0.034);   // never try to catch up more than ~8 steps: slow phones play slightly slower instead of freezing
      const STEP = 1 / 240;
      while (acc.current >= STEP) { step(c.bodies, STEP, c.events); acc.current -= STEP; }
      if (c.events.length) {
        const evs = c.events.splice(0);
        for (const e of evs) {
          if (e.t === 'hit') c.shake = Math.max(c.shake, Math.min(0.12, e.v * 0.007));
          else if (e.t === 'pocket' || e.t === 'striker') { c.shake = Math.max(c.shake, 0.14); c.fx.push({ x: e.x ?? 0, y: e.y ?? 0, big: e.k === 'Q' }); }
        }
        const top = evs.sort((a, b) => b.v - a.v).slice(0, 2);
        for (const e of top) { if (e.t === 'hit') sfx.chit(e.v); else if (e.t === 'wall') sfx.cwall(e.v); else sfx.cpocket(); }
      }
      let mx = 0; for (const b of c.bodies) if (b.alive) mx = Math.max(mx, Math.hypot(b.vx, b.vy));
      sfx.slide(mx);
      if (!moving(c.bodies)) { acc.current = 0; c.running = false; sfx.slideStop(); setTimeout(c.onSettled, 250); }
    }
    for (const b of c.bodies) {
      const o = refs.current[b.id]; if (!o) continue;
      const cur = sc.current[b.id] ?? 1;
      const nxt = cur + ((b.alive ? 1 : 0) - cur) * Math.min(1, dt * 9);
      sc.current[b.id] = nxt;
      o.visible = nxt > 0.03;
      o.position.set(b.x, b.alive ? 0.002 : -0.2 * (1 - nxt), b.y);
      o.scale.set(nxt, Math.max(0.01, nxt), nxt);
      if (!b.alive) o.rotation.y += dt * 14;
    }
  });
  return (
    <group>
      {ctl.bodies.map((b) => (
        <group key={b.id} ref={(m) => { refs.current[b.id] = m; }} position={[b.x, 0.002, b.y]}>
          <mesh geometry={b.kind === 'S' ? strikerGeo : coinGeo} material={mats[b.kind]} castShadow={shadows} />
          {b.kind === 'S' && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.142, 0]} material={mats.decal}><circleGeometry args={[STRIKER_R * 0.86, 40]} /></mesh>}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.04, 0.003, 0.06]} material={mats.sh}><planeGeometry args={[b.r * 3.2, b.r * 3.2]} /></mesh>
        </group>))}
    </group>
  );
}

/** white dotted guide + orange power arrow like the reference game */
function Aim({ ctl }: { ctl: Ctl }) {
  const N = 34, M = 6, B = 6;
  const dots = useRef<THREE.Mesh[]>([]);
  const cdots = useRef<THREE.Mesh[]>([]);
  const ddots = useRef<THREE.Mesh[]>([]);
  const bdots = useRef<THREE.Mesh[]>([]);
  const ghost = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  const shaft = useRef<THREE.Mesh>(null);
  const head = useRef<THREE.Mesh>(null);
  const hideAll = () => { [dots, cdots, ddots, bdots].forEach((r) => r.current.forEach((m) => m && (m.visible = false))); if (ghost.current) ghost.current.visible = false; if (arrow.current) arrow.current.visible = false; };
  useFrame(({ clock }) => {
    const a = ctl.aim, s = ctl.bodies.find((b) => b.id === 0)!;
    const on = a.on && !ctl.running;
    const show = !ctl.running && s.alive;
    const k = 1 + Math.sin(clock.elapsedTime * 4) * 0.05;
    if (ring.current) { ring.current.visible = show; ring.current.position.set(s.x, 0.16, s.y); ring.current.scale.set(k, k, k); }
    if (halo.current) { halo.current.visible = show; halo.current.position.set(s.x, 0.012, s.y); halo.current.scale.set(k, k, k); }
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
    const len = ctl.assist ? best : Math.min(best, 1.6 + a.power * 3);
    const n = Math.min(N, Math.floor(len / 0.3));
    for (let i = 0; i < N; i++) {
      const m = dots.current[i]; if (!m) continue;
      m.visible = i < n; const t = 0.62 + i * 0.3; m.position.set(s.x + dx * t, 0.15, s.y + dy * t);
    }
    for (let i = 0; i < B; i++) { const m = bdots.current[i]; if (!m) continue; m.visible = i < Math.floor(a.power * B * 1.1); const t = 0.5 + i * 0.28; m.position.set(s.x - dx * t, 0.15, s.y - dy * t); m.scale.setScalar(1 - i * 0.1); }
    // power arrow
    if (arrow.current && shaft.current && head.current) {
      arrow.current.visible = true; arrow.current.position.set(s.x, 0.17, s.y); arrow.current.rotation.y = -a.ang;
      const L = 0.5 + a.power * 1.9; shaft.current.scale.x = L; shaft.current.position.x = STRIKER_R + 0.08; head.current.position.x = STRIKER_R + 0.08 + L + 0.12;
    }
    const px = s.x + dx * best, py = s.y + dy * best;
    if (ghost.current) { ghost.current.visible = ctl.assist; ghost.current.position.set(px, 0.05, py); }
    for (let i = 0; i < M; i++) { if (cdots.current[i]) cdots.current[i].visible = false; if (ddots.current[i]) ddots.current[i].visible = false; }
    if (ctl.assist && hit) {
      let nx = hit.x - px, ny = hit.y - py; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      for (let i = 0; i < 5; i++) { const m = cdots.current[i]; if (!m) continue; m.visible = true; m.position.set(hit.x + nx * (0.35 + i * 0.3), 0.15, hit.y + ny * (0.35 + i * 0.3)); }
      const dot = dx * nx + dy * ny; let tx = dx - dot * nx, ty = dy - dot * ny; const tl = Math.hypot(tx, ty);
      if (tl > 0.05) { tx /= tl; ty /= tl; for (let i = 0; i < 3; i++) { const m = ddots.current[i]; if (!m) continue; m.visible = true; m.position.set(px + tx * (0.4 + i * 0.3), 0.15, py + ty * (0.4 + i * 0.3)); } }
    }
  });
  const dm = (col: string, r: number) => (<><sphereGeometry args={[r, 10, 8]} /><meshBasicMaterial color={col} toneMapped={false} /></>);
  return (
    <group>
      {Array.from({ length: N }).map((_, i) => (<mesh key={i} ref={(m) => { if (m) dots.current[i] = m; }} visible={false}>{dm('#ffffff', 0.06)}</mesh>))}
      {Array.from({ length: B }).map((_, i) => (<mesh key={'b' + i} ref={(m) => { if (m) bdots.current[i] = m; }} visible={false}>{dm('#2a2e55', 0.05)}</mesh>))}
      {Array.from({ length: M }).map((_, i) => (<mesh key={'c' + i} ref={(m) => { if (m) cdots.current[i] = m; }} visible={false}>{dm('#ff6a3c', 0.07)}</mesh>))}
      {Array.from({ length: M }).map((_, i) => (<mesh key={'d' + i} ref={(m) => { if (m) ddots.current[i] = m; }} visible={false}>{dm('#8fe0ff', 0.05)}</mesh>))}
      <mesh ref={ghost} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[STRIKER_R - 0.045, STRIKER_R, 40]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.95} toneMapped={false} /></mesh>
      <group ref={arrow} visible={false}>
        <mesh ref={shaft} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1, 0.2]} onUpdate={(g) => g.translate(0.5, 0, 0)} /><meshBasicMaterial map={arrowTex} transparent toneMapped={false} /></mesh>
        <mesh ref={head} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.22, 0.4, 3]} /><meshBasicMaterial color="#ff3b1e" toneMapped={false} /></mesh>
      </group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[STRIKER_R + 0.03, STRIKER_R + 0.11, 48]} /><meshBasicMaterial color="#ffc22e" transparent opacity={0.95} toneMapped={false} /></mesh>
      <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[STRIKER_R + 0.35, 40]} /><meshBasicMaterial color="#ffb52e" transparent opacity={0.22} toneMapped={false} depthWrite={false} /></mesh>
    </group>
  );
}

function Fx({ ctl }: { ctl: Ctl }) {
  const N = 90;
  const refs = useRef<THREE.Mesh[]>([]);
  const P = useRef(Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 })));
  const next = useRef(0);
  useFrame((_, dt) => {
    while (ctl.fx.length) {
      const f = ctl.fx.shift()!; const cnt = f.big ? 30 : 16;
      for (let i = 0; i < cnt; i++) {
        const p = P.current[next.current++ % N]; const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * (f.big ? 4 : 3);
        p.x = f.x * 0.97; p.z = f.y * 0.97; p.y = 0.3; p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 2 + Math.random() * 3; p.max = p.life = 0.5 + Math.random() * 0.5;
      }
    }
    for (let i = 0; i < N; i++) {
      const p = P.current[i], m = refs.current[i]; if (!m) continue;
      if (p.life <= 0) { m.visible = false; continue; }
      p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      m.visible = p.life > 0; m.position.set(p.x, Math.max(0.3, p.y), p.z); m.scale.setScalar(Math.max(0.01, p.life / p.max));
    }
  });
  return (<group>{Array.from({ length: N }).map((_, i) => (
    <mesh key={i} ref={(m) => { if (m) refs.current[i] = m; }} visible={false}><sphereGeometry args={[0.07, 6, 6]} /><meshBasicMaterial color={i % 3 === 0 ? '#ffffff' : '#ffc23a'} toneMapped={false} /></mesh>))}</group>
  );
}

function Rig({ ctl }: { ctl: Ctl }) {
  const { camera, size } = useThree();
  const cur = useRef({ el: ctl.cam.el, yaw: ctl.cam.yaw, zoom: ctl.cam.zoom });
  const dist = useRef(10);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    cam.fov = 40;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    dist.current = Math.max(6.2 / (t * Math.min(aspect, 1.2)), 6.4 / t);
    cam.updateProjectionMatrix();
  }, [camera, size]);
  useFrame((_, dt) => {
    const c = ctl.cam, k = Math.min(1, dt * 7), u = cur.current;
    u.el += (c.el - u.el) * k; u.yaw += (c.yaw - u.yaw) * k; u.zoom += (c.zoom - u.zoom) * k;
    const th = u.yaw + c.base, d = dist.current * u.zoom, ce = Math.cos(u.el);
    let sx = 0, sz = 0;
    if (ctl.shake > 0.002) { sx = (Math.random() - 0.5) * ctl.shake; sz = (Math.random() - 0.5) * ctl.shake; ctl.shake *= 0.86; } else ctl.shake = 0;
    camera.position.set(Math.sin(th) * ce * d + sx, Math.sin(u.el) * d, Math.cos(th) * ce * d + sz);
    camera.lookAt(0, -0.2, 0);
  });
  return null;
}

/** two-finger gesture: drag = turn / tilt the board view, pinch = zoom */
function Orbit({ ctl }: { ctl: Ctl }) {
  const { gl } = useThree();
  useEffect(() => {
    const el = gl.domElement, pts = new Map<number, { x: number; y: number }>();
    let last: { mx: number; my: number; d: number } | null = null;
    const metrics = () => { const [a, b] = [...pts.values()]; return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
    const down = (e: PointerEvent) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { ctl.cam.multi = true; ctl.aim.on = false; last = metrics(); } };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && last) {
        const m = metrics();
        ctl.cam.yaw = Math.max(-1.0, Math.min(1.0, ctl.cam.yaw + (m.mx - last.mx) * 0.005));
        ctl.cam.el = Math.max(0.62, Math.min(1.54, ctl.cam.el + (m.my - last.my) * 0.005));
        if (last.d > 10) ctl.cam.zoom = Math.max(0.7, Math.min(1.3, ctl.cam.zoom * (last.d / Math.max(10, m.d))));
        last = m;
      }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) { last = null; } if (pts.size === 0) ctl.cam.multi = false; };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, [gl, ctl]);
  return null;
}

function Board() {
  const tex = useMemo(boardTexture, []);
  const rail = useMemo(() => new RoundedBoxGeometry(11.2, 0.3, 0.4, 4, 0.08), []);
  const cap = useMemo(() => new RoundedBoxGeometry(1.7, 0.1, 0.36, 4, 0.1), []);
  const gold = <meshStandardMaterial color="#ffc21a" metalness={0.35} roughness={0.38} />;
  const navy = <meshPhysicalMaterial color="#4a2a62" roughness={0.65} metalness={0.05} clearcoat={0.25} />;
  const rails: [number, number, number][] = [[0, -5.2, 0], [0, 5.2, 0], [-5.2, 0, Math.PI / 2], [5.2, 0, Math.PI / 2]];
  return (
    <group>
      <mesh position={[0, -0.36, 0]}><boxGeometry args={[11.5, 0.6, 11.5]} />{navy}</mesh>
      <mesh position={[0, -0.8, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[19, 19]} /><meshBasicMaterial map={shadowTex} transparent opacity={0.8} depthWrite={false} /></mesh>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[10.04, 10.04]} /><meshPhysicalMaterial map={tex} roughness={0.5} clearcoat={0.3} clearcoatRoughness={0.4} /></mesh>
      {rails.map(([x, z, r], i) => <mesh key={i} geometry={rail} position={[x, 0.06, z]} rotation={[0, r, 0]} >{navy}</mesh>)}
      {/* golden corner brackets */}
      {[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([sx, sy], i) => ([
        <mesh key={'a' + i} geometry={cap} position={[sx * 4.42, 0.25, sy * 5.2]}>{gold}</mesh>,
        <mesh key={'b' + i} geometry={cap} position={[sx * 5.2, 0.25, sy * 4.42]} rotation={[0, Math.PI / 2, 0]}>{gold}</mesh>]))}
      {POCKETS.map(([px, py], i) => (
        <group key={'p' + i} position={[px * 1.0, 0, py * 1.0]}>
          <mesh position={[0, 0.34, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.5, 48]} /><meshBasicMaterial color="#08080a" /></mesh>
          <mesh position={[0, 0.341, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.5, 0.56, 48]} /><meshBasicMaterial color="#1c1d20" /></mesh>
        </group>))}
    </group>
  );
}

/** Adaptive frame loop: full speed while something moves or the player touches, slow when the board is still; none when hidden. */
function Driver({ ctl, fps, menu }: { ctl: Ctl; fps: number; menu: boolean }) {
  const advance = useThree((s) => s.advance);
  const setFrameloop = useThree((s) => s.setFrameloop);
  const get = useThree((s) => s.get);
  useEffect(() => {
    setFrameloop('never');
    const base = get().clock.elapsedTime, t0 = performance.now();
    let raf = 0, last = 0, wake = performance.now();
    const w = () => { wake = performance.now(); };
    window.addEventListener('pointerdown', w, true); window.addEventListener('pointermove', w, true); window.addEventListener('input', w, true);
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const act = menu || ctl.running || ctl.aim.on || ctl.fx.length > 0 || ctl.shake > 0.01 || t - wake < 1200;
      const f = act ? fps : 12;
      if (t - last >= 1000 / f - 3) { last = t; advance(base + (t - t0) / 1000); }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointerdown', w, true); window.removeEventListener('pointermove', w, true); window.removeEventListener('input', w, true); setFrameloop('always'); };
  }, [ctl, fps, menu, advance, setFrameloop, get]);
  return null;
}

function CarromSceneInner({ ctl, shadows, quality = 'high', menu = false }: { ctl: Ctl; shadows: boolean; sparkles?: boolean; quality?: 'high' | 'medium' | 'low'; menu?: boolean }) {
  const dragging = useRef(false);
  const down = (e: ThreeEvent<PointerEvent>) => { dragging.current = true; (e.target as any).setPointerCapture?.(e.pointerId); ctl.onDown(e.point.x, e.point.z); };
  const move = (e: ThreeEvent<PointerEvent>) => { if (dragging.current) ctl.onMove(e.point.x, e.point.z); };
  const up = () => { if (dragging.current) { dragging.current = false; ctl.onUp(); } };
  void BASE_Y; void BASE_X;
  return (
    <Canvas flat shadows={false} dpr={quality === 'low' ? 1 : quality === 'medium' ? [1, 1.5] : [1, 2]} camera={{ fov: 40, near: 1.5, far: 90, position: [0, 12, 3] }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} onCreated={({ gl }) => { (window as any).__gl = gl; }} style={{ position: 'absolute', inset: 0, touchAction: 'none' }}>
      <Driver ctl={ctl} fps={quality === 'high' ? 60 : quality === 'medium' ? 45 : 30} menu={menu} />
      <Env />
      <Rig ctl={ctl} />
      <Orbit ctl={ctl} />
      <ambientLight intensity={0.9} />
      <hemisphereLight args={['#ffffff', '#886644', 0.5]} />
      <directionalLight position={[-3, 14, 4]} intensity={1.5} castShadow={false} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.02}
        shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      <Board />
      <Pieces ctl={ctl} shadows={false} />
      <Aim ctl={ctl} />
      <Fx ctl={ctl} />
      <mesh position={[0, 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} visible={false}>
        <planeGeometry args={[80, 80]} /><meshBasicMaterial />
      </mesh>
    </Canvas>
  );
}

export default memo(CarromSceneInner);
