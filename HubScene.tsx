import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { build } from './pieces';
import { faceTex } from './LudoScene';
import { Backdrop } from './Backdrop';
import { FpsCap } from './perf';

function Float({ children, pos, speed = 1, phase = 0, spin = 0.4 }: { children: React.ReactNode; pos: [number, number, number]; speed?: number; phase?: number; spin?: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed + phase;
    if (!g.current) return;
    g.current.position.set(pos[0], pos[1] + Math.sin(t) * 0.35, pos[2]);
    g.current.rotation.y = t * spin;
  });
  return <group ref={g}>{children}</group>;
}

function Piece({ type, color, scale }: { type: string; color: string; scale: number }) {
  const parts = useMemo(() => build(type), [type]);
  return (
    <group scale={scale}>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={p.pos} rotation={p.rot}>
          <meshStandardMaterial color={color} roughness={0.3} metalness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Die() {
  const mats = useMemo(() => [3, 4, 1, 6, 2, 5].map((n) => new THREE.MeshStandardMaterial({ map: faceTex(n), roughness: 0.35 })), []);
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (g.current) { g.current.rotation.x = clock.elapsedTime * 0.5; g.current.rotation.z = clock.elapsedTime * 0.35; } });
  return <group ref={g}><mesh material={mats}><boxGeometry args={[1.4, 1.4, 1.4]} /></mesh></group>;
}

function Rig() {
  useFrame(({ camera }) => { camera.lookAt(0, -2.6, 0); });
  return null;
}

export default function HubScene({ low }: { low: boolean }) {
  return (
    <Canvas dpr={1} camera={{ position: [0, 0.5, 13], fov: 55 }} gl={{ antialias: true }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <FpsCap fps={30} />
      <color attach="background" args={['#0b0820']} />
      <Backdrop />
      <ambientLight intensity={0.9} />
      <hemisphereLight args={['#ffffff', '#553322', 0.7]} />
      <directionalLight position={[5, 8, 6]} intensity={1.6} />
      <pointLight position={[-6, 2, 4]} intensity={60} color="#ff6a00" distance={25} />
      <pointLight position={[6, -1, 3]} intensity={40} color="#7a5cff" distance={25} />
      <Rig />
      <Float pos={[-2.5, 1.2, 0]} speed={0.9} spin={0.5}><Piece type="n" color="#f2e8d5" scale={1.5} /></Float>
      <Float pos={[0, 2.1, -1.5]} speed={0.7} phase={1.4} spin={0.3}><Piece type="k" color="#4a4a5c" scale={1.3} /></Float>
      <Float pos={[2.5, 1.3, 0]} speed={0.8} phase={2.4} spin={0}><group scale={0.8}><Die /></group></Float>
      <Float pos={[-1.0, 0.2, 1.5]} speed={1.1} phase={3} spin={0.7}><Piece type="p" color="#ff7a1a" scale={1.1} /></Float>
      <Float pos={[1.2, 0.2, 1.5]} speed={1.0} phase={4} spin={0.6}><Piece type="r" color="#f2e8d5" scale={1.0} /></Float>
      {false && <Sparkles count={70} scale={[18, 10, 10]} size={3.2} speed={0.35} color="#ff8a2a" position={[0, 1, 0]} />}
    </Canvas>
  );
}
