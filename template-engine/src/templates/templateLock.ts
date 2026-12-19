import locks from './template-locks.json';
import type {CameraMove, MotionMode, SceneRole, SceneTransition} from '../director/types';

type RoleMap<T> = Record<SceneRole, T>;

export type TemplateLock = {
  headlineMax: RoleMap<number>;
  bodyMax: RoleMap<number>;
  minSceneSeconds: RoleMap<number>;
  mediaFit: 'cover' | 'contain';
  motionMode: MotionMode;
  allowedCameraMoves: CameraMove[];
  allowedTransitions: SceneTransition[];
  cameraByRole: RoleMap<CameraMove>;
  transitionByRole: RoleMap<SceneTransition>;
  roleVariants: RoleMap<string>;
};

const mergeRoleMap = <T,>(base: RoleMap<T>, override?: Partial<RoleMap<T>>): RoleMap<T> => ({...base, ...(override || {})});

export const getTemplateLock = (templateId: string): TemplateLock => {
  const category = templateId.startsWith('news/') ? 'news' : 'creative';
  const base = locks.defaults[category] as TemplateLock;
  const override = (locks.templates as Record<string, Partial<TemplateLock>>)[templateId] || {};
  return {
    ...base,
    ...override,
    headlineMax: mergeRoleMap(base.headlineMax, override.headlineMax),
    bodyMax: mergeRoleMap(base.bodyMax, override.bodyMax),
    minSceneSeconds: mergeRoleMap(base.minSceneSeconds, override.minSceneSeconds),
    cameraByRole: mergeRoleMap(base.cameraByRole, override.cameraByRole),
    transitionByRole: mergeRoleMap(base.transitionByRole, override.transitionByRole),
    roleVariants: mergeRoleMap(base.roleVariants, override.roleVariants),
    allowedCameraMoves: (override.allowedCameraMoves || base.allowedCameraMoves) as CameraMove[],
    allowedTransitions: (override.allowedTransitions || base.allowedTransitions) as SceneTransition[],
  };
};

export const lockText = (value: string | undefined, maxChars: number) => {
  const clean = String(value || '').replace(/\s+/g, ' ').trim();
  if (maxChars <= 0) return '';
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, Math.max(1, maxChars - 1));
  const boundary = cut.lastIndexOf(' ');
  return `${cut.slice(0, boundary > maxChars * 0.58 ? boundary : cut.length).trimEnd()}…`;
};

export const lockedCameraMove = (templateId: string, role: SceneRole, requested?: CameraMove): CameraMove => {
  const lock = getTemplateLock(templateId);
  return requested && lock.allowedCameraMoves.includes(requested) ? requested : lock.cameraByRole[role];
};

export const lockedTransition = (templateId: string, role: SceneRole, requested?: SceneTransition): SceneTransition => {
  const lock = getTemplateLock(templateId);
  return requested && lock.allowedTransitions.includes(requested) ? requested : lock.transitionByRole[role];
};
