import React from 'react';
import type {AiVideoRenderProfile} from './render-profile';

export interface AdaptiveRenderGateProps {
  profile: AiVideoRenderProfile;
  expensive?: boolean;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Lets Creator previews omit expensive decorative layers while preserving semantic content.
 * Never use this gate around narration, subtitles, source evidence, or required UI/data.
 */
export const AdaptiveRenderGate: React.FC<AdaptiveRenderGateProps> = ({profile, expensive = true, children, fallback = null}) => {
  const skip = expensive && profile.id === 'preview-fast';
  return <>{skip ? fallback : children}</>;
};
