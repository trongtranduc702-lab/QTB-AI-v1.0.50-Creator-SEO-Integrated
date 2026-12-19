import React from 'react';
import type {PreviewQuality} from './quality';

export const PreviewQualityBadge: React.FC<{quality?: PreviewQuality}> = ({quality = 'balanced'}) => (
  <div style={{
    position: 'absolute', right: 28, top: 28, zIndex: 60,
    border: '1px solid rgba(255,255,255,.16)', borderRadius: 999,
    background: 'rgba(5,7,13,.62)', backdropFilter: 'blur(12px)',
    padding: '8px 13px', color: 'rgba(255,255,255,.72)',
    fontSize: 16, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase',
  }}>
    Preview · {quality}
  </div>
);
