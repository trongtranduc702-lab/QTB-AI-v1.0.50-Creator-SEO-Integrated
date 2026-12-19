import {freeStyleTransition} from '../free-style/transitions';
import type {AiVideoTransitionPlan} from './quality';

export const aiVideoTransition = (plan: AiVideoTransitionPlan) => {
  switch (plan.kind) {
    case 'slide-left': return freeStyleTransition.energeticSlide('from-left', plan.durationInFrames);
    case 'slide-right': return freeStyleTransition.energeticSlide('from-right', plan.durationInFrames);
    case 'wipe-left': return freeStyleTransition.directionalWipe('from-left', plan.durationInFrames);
    case 'wipe-right': return freeStyleTransition.directionalWipe('from-right', plan.durationInFrames);
    case 'flip-left': return freeStyleTransition.technicalFlip('from-left', plan.durationInFrames);
    case 'flip-right': return freeStyleTransition.technicalFlip('from-right', plan.durationInFrames);
    case 'fade':
    default: return freeStyleTransition.softFade(plan.durationInFrames);
  }
};
