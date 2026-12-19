import { useMemo } from 'react';
import * as THREE from 'three';

/** Premium sky: deep navy -> violet -> warm horizon glow, with stars. Camera sits inside the sphere. */
export function Backdrop() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
    const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 1024);
    grd.addColorStop(0, '#04050f'); grd.addColorStop(0.28, '#0b0e30'); grd.addColorStop(0.42, '#25125a');
    grd.addColorStop(0.5, '#6b2a8c'); grd.addColorStop(0.56, '#b53a52'); grd.addColorStop(0.62, '#e0642a');
    grd.addColorStop(0.7, '#3a1230'); grd.addColorStop(1, '#08060f');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 160; i++) {
      const y = Math.random() * 470; g.globalAlpha = 0.25 + Math.random() * 0.6; g.fillStyle = '#fff';
      g.beginPath(); g.arc(Math.random() * 512, y, Math.random() * 1.6 + 0.3, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  return (
    <mesh>
      <sphereGeometry args={[90, 40, 28]} />
      <meshBasicMaterial map={tex} side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Glowing round stage under the board. */
export function Podium({ y = -0.75, r = 11.5 }: { y?: number; r?: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh><cylinderGeometry args={[r, r + 0.5, 0.5, 64]} /><meshStandardMaterial color="#0c0e18" metalness={0.8} roughness={0.3} /></mesh>
      <mesh position={[0, 0.27, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[r - 0.25, r, 96]} /><meshBasicMaterial color="#ff7a1a" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[r - 1.1, r - 0.9, 96]} /><meshBasicMaterial color="#7a5cff" transparent opacity={0.7} toneMapped={false} />
      </mesh>
    </group>
  );
}
