import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PieceData, squareToXZ } from './game';

const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28);
const BASE: [number, number][] = [[0, 0], [0.36, 0], [0.36, 0.05], [0.32, 0.09], [0.29, 0.13]];

interface Part { geo: THREE.BufferGeometry; pos?: [number, number, number]; rot?: [number, number, number]; }
const cache: Record<string, Part[]> = {};

function knightShape() {
  const s = new THREE.Shape();
  const pts: [number, number][] = [
    [-0.22, 0], [0.24, 0], [0.22, 0.2], [0.16, 0.34], [0.36, 0.4], [0.41, 0.52], [0.28, 0.62],
    [0.14, 0.82], [0.05, 0.74], [-0.06, 0.78], [-0.16, 0.55], [-0.26, 0.25],
  ];
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -0.1);
  return g;
}

export function build(type: string): Part[] {
  if (cache[type]) return cache[type];
  let parts: Part[] = [];
  const sph = (r: number) => new THREE.SphereGeometry(r, 20, 16);
  const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
  switch (type) {
    case 'p':
      parts = [
        { geo: lathe([...BASE, [0.22, 0.2], [0.14, 0.38], [0.13, 0.5], [0.21, 0.54], [0.21, 0.58], [0, 0.58]]) },
        { geo: sph(0.18), pos: [0, 0.72, 0] },
      ]; break;
    case 'r': {
      parts = [{ geo: lathe([...BASE, [0.25, 0.2], [0.2, 0.5], [0.2, 0.62], [0.3, 0.68], [0.3, 0.84], [0, 0.84]]) }];
      for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) parts.push({ geo: box(0.12, 0.14, 0.12), pos: [x, 0.9, z] });
      break;
    }
    case 'n':
      parts = [
        { geo: lathe([...BASE, [0.28, 0.2], [0.22, 0.24], [0, 0.24]]) },
        { geo: knightShape(), pos: [0, 0.2, 0] },
      ]; break;
    case 'b':
      parts = [
        { geo: lathe([...BASE, [0.24, 0.2], [0.16, 0.4], [0.12, 0.62], [0.2, 0.68], [0.15, 0.74], [0, 0.74]]) },
        { geo: (() => { const g = sph(0.17); g.scale(1, 1.55, 1); return g; })(), pos: [0, 0.96, 0] },
        { geo: sph(0.05), pos: [0, 1.25, 0] },
      ]; break;
    case 'q': {
      parts = [
        { geo: lathe([...BASE, [0.26, 0.2], [0.17, 0.5], [0.13, 0.85], [0.25, 0.95], [0.31, 1.05], [0.22, 1.1], [0, 1.1]]) },
        { geo: sph(0.1), pos: [0, 1.2, 0] },
      ];
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; parts.push({ geo: sph(0.05), pos: [Math.cos(a) * 0.27, 1.14, Math.sin(a) * 0.27] }); }
      break;
    }
    case 'k':
      parts = [
        { geo: lathe([...BASE, [0.26, 0.2], [0.18, 0.5], [0.14, 0.9], [0.27, 1.0], [0.3, 1.1], [0.2, 1.18], [0, 1.18]]) },
        { geo: box(0.09, 0.34, 0.09), pos: [0, 1.4, 0] },
        { geo: box(0.26, 0.09, 0.09), pos: [0, 1.44, 0] },
      ]; break;
  }
  cache[type] = parts;
  return parts;
}

const WHITE = new THREE.Color('#f2e8d5');
const BLACK = new THREE.Color('#4a4a5c');

interface Props {
  piece: PieceData;
  selected: boolean;
  onPick: (sq: string) => void;
  castShadow: boolean;
}

export function PieceMesh({ piece, selected, onPick, castShadow }: Props) {
  const group = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const anim = useRef({ from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, h: 0.5, dur: 0.4, init: false, dying: 0, scale: 1 });
  const parts = useMemo(() => build(piece.type), [piece.type]);
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: piece.color === 'w' ? WHITE : BLACK,
      metalness: piece.color === 'w' ? 0.1 : 0.3,
      roughness: piece.color === 'w' ? 0.4 : 0.35,
      emissive: new THREE.Color('#ff6a00'),
      emissiveIntensity: 0,
    });
    return m;
  }, [piece.color]);

  useEffect(() => () => mat.dispose(), [mat]);

  useEffect(() => {
    const g = group.current; if (!g) return;
    const [x, z] = squareToXZ(piece.square);
    const a = anim.current;
    a.to.set(x, 0, z);
    if (!a.init) { g.position.copy(a.to); a.init = true; return; }
    a.from.copy(g.position); a.from.y = 0;
    const dist = a.from.distanceTo(a.to);
    a.t = 0; a.dur = 0.3 + Math.min(0.5, dist * 0.08);
    a.h = piece.type === 'n' ? 1.1 : 0.45;
  }, [piece.square, piece.type]);

  useEffect(() => { if (piece.dead) anim.current.dying = 0.28; }, [piece.dead]);

  useFrame((_, dt) => {
    const g = group.current, i = inner.current; if (!g || !i) return;
    const a = anim.current;
    if (a.t < 1) {
      a.t = Math.min(1, a.t + dt / a.dur);
      const e = a.t < 0.5 ? 2 * a.t * a.t : 1 - Math.pow(-2 * a.t + 2, 2) / 2;
      g.position.lerpVectors(a.from, a.to, e);
      g.position.y = Math.sin(Math.PI * a.t) * a.h;
    }
    const ty = selected ? 0.28 : 0;
    i.position.y += (ty - i.position.y) * Math.min(1, dt * 14);
    mat.emissiveIntensity += ((selected ? 0.45 : 0) - mat.emissiveIntensity) * Math.min(1, dt * 10);
    if (piece.dead) {
      if (a.dying > 0) { a.dying -= dt; return; }
      a.scale = Math.max(0, a.scale - dt * 3.2);
      g.scale.setScalar(a.scale);
      g.position.y += dt * 1.6;
      g.rotation.y += dt * 8;
      if (a.scale <= 0) g.visible = false;
    }
  });

  const rotY = piece.type === 'n' ? (piece.color === 'w' ? Math.PI / 2 : -Math.PI / 2) : 0;

  return (
    <group
      ref={group}
      onClick={(e) => { if (e.delta > 6 || piece.dead) return; e.stopPropagation(); onPick(piece.square); }}
    >
      <group ref={inner} rotation={[0, rotY, 0]}>
        {parts.map((p, idx) => (
          <mesh key={idx} geometry={p.geo} material={mat} position={p.pos} rotation={p.rot} castShadow={castShadow} />
        ))}
      </group>
    </group>
  );
}
