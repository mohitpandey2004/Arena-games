import { useEffect } from 'react';

// 3D Jigsaw Master runs as its own self-contained page (public/jigsaw.html) inside a full-screen frame.
export default function JigsawMaster({ onBack }: { onBack: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#1a0d2a' }}>
      <iframe title="3D Jigsaw Master" src="/jigsaw.html" allow="autoplay; fullscreen" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 'calc(max(0px, env(safe-area-inset-top)) + 44px)', width: '100%', height: 'calc(100% - max(0px, env(safe-area-inset-top)) - 44px)', border: 0 }} />
      <button onClick={onBack} aria-label="Back to games"
        style={{ position: 'absolute', left: 10, top: 'calc(max(0px, env(safe-area-inset-top)) + 4px)', zIndex: 60, height: 36, padding: '0 14px', borderRadius: 18, border: '1px solid rgba(255,255,255,.4)', background: 'rgba(20,10,50,.6)', color: '#fff', fontWeight: 800, fontSize: 14, backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
        ← Games
      </button>
    </div>
  );
}
