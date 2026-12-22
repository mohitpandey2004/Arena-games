import { Suspense, memo, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { FpsCap, fpsFor } from './perf';
import { OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { PieceData, squareToXZ } from './game';
import { PieceMesh } from './pieces';
import { Backdrop } from './Backdrop';
import { useTheme } from './themes';

export interface SceneProps {
  pieces: PieceData[];
  selected: string | null;
  legal: { to: string; capture: boolean }[];
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
  hint: { from: string; to: string } | null;
  onSquare: (sq: string) => void;
  viewFrom: 'w' | 'b';
  quality: 'high' | 'medium' | 'low';
  idle: boolean;
}

const files = 'abcdefgh';

function labelTexture(text: string) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff7a1a'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

function Labels({ flip }: { flip: boolean }) {
  const items = useMemo(() => {
    const out: { t: THREE.Texture; pos: [number, number, number] }[] = [];
    for (let i = 0; i < 8; i++) {
      out.push({ t: labelTexture(files[i]), pos: [i - 3.5, 0.011, 4.45] });
      out.push({ t: labelTexture(String(i + 1)), pos: [-4.45, 0.011, 3.5 - i] });
    }
    return out;
  }, []);
  return (
    <group rotation={[0, 0, 0]}>
      {items.map((it, i) => (
        <mesh key={i} position={[it.pos[0], 0.02, it.pos[2]]} rotation={[-Math.PI / 2, 0, flip ? Math.PI : 0]}>
          <planeGeometry args={[0.45, 0.45]} />
          <meshBasicMaterial map={it.t} transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Square({ sq, color, onSquare }: { sq: string; color: string; onSquare: (s: string) => void }) {
  const [x, z] = squareToXZ(sq);
  return (
    <mesh position={[x, -0.1, z]} receiveShadow onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); onSquare(sq); }}>
      <boxGeometry args={[1, 0.2, 1]} />
      <meshStandardMaterial color={color} roughness={0.5} metalness={0.1} />
    </mesh>
  );
}

function Mark({ sq, color, opacity = 0.55 }: { sq: string; color: string; opacity?: number }) {
  const [x, z] = squareToXZ(sq);
  return (
    <mesh position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

function SceneInner(p: SceneProps) {
  const high = p.quality === 'high';
  const th = useTheme().chess;
  const squares = useMemo(() => {
    const out: { sq: string; color: string }[] = [];
    for (let f = 0; f < 8; f++) for (let r = 1; r <= 8; r++) out.push({ sq: files[f] + r, color: (f + r) % 2 === 0 ? th.dark : th.light });
    return out;
  }, [th]);
  const camZ = p.viewFrom === 'w' ? 9.5 : -9.5;

  const [ck, setCk] = useState(0);
  return (
    <Canvas
      key={p.viewFrom + p.quality + (p.idle ? 'm' : 'g') + ck}
      onCreated={({ gl }) => {
        const el = gl.domElement; (window as any).__gl = gl;
        el.addEventListener('webglcontextlost', (e) => e.preventDefault());
        el.addEventListener('webglcontextrestored', () => setCk((k) => k + 1));
      }}
      shadows={high}
      dpr={p.quality === 'low' ? 1 : p.quality === 'medium' ? [1, 1.5] : [1, 2]}
      camera={{ position: [0, 11.5, camZ * 1.25], fov: window.innerWidth < window.innerHeight ? 58 : 42 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <FpsCap fps={fpsFor(p.quality)} />
      <color attach="background" args={['#0b0820']} />
      <Backdrop />
      <ambientLight intensity={0.9} />
      <hemisphereLight args={['#ffffff', '#443322', 0.7]} />
      <directionalLight
        position={[6, 12, 5]} intensity={1.7} castShadow={high}
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-7} shadow-camera-right={7}
        shadow-camera-top={7} shadow-camera-bottom={-7} shadow-bias={-0.0004}
      />
      <pointLight position={[-7, 4, -6]} intensity={40} color="#ff6a00" distance={22} />
      <pointLight position={[7, 3, 7]} intensity={22} color="#ffb347" distance={20} />

      <Suspense fallback={null}>
        {/* base platform */}
        <mesh position={[0, -0.62, 0]} receiveShadow>
          <cylinderGeometry args={[7.2, 7.6, 0.5, 64]} />
          <meshStandardMaterial color="#12141c" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.36, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[6.9, 0.05, 12, 96]} />
          <meshStandardMaterial color={th.edge} emissive={th.edge} emissiveIntensity={2.2} />
        </mesh>
        {/* frame */}
        <mesh position={[0, -0.22, 0]} receiveShadow>
          <boxGeometry args={[9.3, 0.22, 9.3]} />
          <meshStandardMaterial color="#1b1d27" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.105, 0]}>
          <boxGeometry args={[8.5, 0.02, 8.5]} />
          <meshStandardMaterial color={th.edge} emissive={th.edge} emissiveIntensity={1.2} />
        </mesh>
        {squares.map((s) => <Square key={s.sq} sq={s.sq} color={s.color} onSquare={p.onSquare} />)}
        <Labels flip={p.viewFrom === 'b'} />

        {p.lastMove && <><Mark sq={p.lastMove.from} color="#ffcf3a" opacity={0.4} /><Mark sq={p.lastMove.to} color="#ffcf3a" opacity={0.5} /></>}
        {p.hint && <><Mark sq={p.hint.from} color="#35d07f" opacity={0.6} /><Mark sq={p.hint.to} color="#35d07f" opacity={0.7} /></>}
        {p.checkSquare && <Mark sq={p.checkSquare} color="#ff2d2d" opacity={0.75} />}
        {p.selected && <Mark sq={p.selected} color="#ff8a2a" opacity={0.75} />}
        {p.legal.map((m) => {
          const [x, z] = squareToXZ(m.to);
          return (
            <mesh key={m.to} position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}
              onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); p.onSquare(m.to); }}>
              {m.capture ? <ringGeometry args={[0.34, 0.46, 32]} /> : <circleGeometry args={[0.15, 24]} />}
              <meshBasicMaterial color={m.capture ? '#ff3b30' : '#ff9a3c'} transparent opacity={0.9} />
            </mesh>
          );
        })}

        {p.pieces.map((pc) => (
          <PieceMesh key={pc.id} piece={pc} selected={p.selected === pc.square && !pc.dead} onPick={p.onSquare} castShadow={high} />
        ))}

        {p.quality === 'high' && <Sparkles count={70} scale={[16, 7, 16]} size={3.2} speed={0.4} color="#ff8a2a" position={[0, 3, 0]} />}
      </Suspense>

      <OrbitControls
        makeDefault enablePan={false} minDistance={8} maxDistance={22}
        minPolarAngle={0.35} maxPolarAngle={1.38} enableDamping dampingFactor={0.08}
        autoRotate={p.idle} autoRotateSpeed={0.7}
        target={[0, 0, 0]}
      />
    </Canvas>
  );
}

const SceneMemo = memo(SceneInner);
/** Re-renders the 3D tree only when real data changes (not on timer ticks); callbacks always call the latest handlers. */
export default function Scene(p: SceneProps) {
  const r = useRef(p); r.current = p;
  const fn = useMemo(() => ({ onSquare: (...a: any[]) => (r.current as any).onSquare(...a) }), []);
  return <SceneMemo {...p} {...(fn as any)} />;
}
