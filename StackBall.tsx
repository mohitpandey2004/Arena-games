import React from 'react';

interface StackBallProps {
  onBack: () => void;
}

export default function StackBall({ onBack }: StackBallProps) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, backgroundColor: '#000' }}>
      <button
        onClick={onBack}
        style={{
          position: 'absolute',
          top: '70px',
          left: '16px',
          zIndex: 60,
          padding: '8px 16px',
          borderRadius: '20px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          color: '#fff',
          border: '1px solid rgba(255, 255, 255, 0.3)',
          backdropFilter: 'blur(8px)',
          fontWeight: 'bold',
          cursor: 'pointer'
        }}
      >
        ← Back
      </button>

      <iframe
        src="/stack-ball-helix-smash.html"
        title="Stack Ball 3D"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block'
        }}
      />
    </div>
  );
}
