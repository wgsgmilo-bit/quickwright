import type { Mat2D, Rig, RigPart } from './types';
import { IDENTITY, matApply, matCompose, matInvert, matMul } from './math';

export function restLocalMatrix(part: RigPart): Mat2D {
  return matCompose(
    part.rest.x,
    part.rest.y,
    part.rest.rotation,
    part.rest.scaleX * (part.flipX ? -1 : 1),
    part.rest.scaleY,
  );
}

/** Rest-pose matrix of a part container in rig space (ignores animation and IK). */
export function restRigMatrix(rig: Rig, partId: string): Mat2D | null {
  const byId = new Map(rig.parts.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const walk = (id: string): Mat2D | null => {
    if (seen.has(id)) return null;
    seen.add(id);
    const part = byId.get(id);
    if (!part) return null;
    const local = restLocalMatrix(part);
    if (!part.parentId) return local;
    const parent = walk(part.parentId);
    return parent ? matMul(parent, local) : local;
  };
  return walk(partId);
}

/** Sum of rest rotations along the ancestor chain, including the part itself. */
export function restWorldRotation(rig: Rig, partId: string): number {
  const byId = new Map(rig.parts.map((p) => [p.id, p]));
  let total = 0;
  let cur = byId.get(partId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    total += cur.rest.rotation;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return total;
}

/** Returns true when `parentId` is safe as the new parent of `partId` (no cycles). */
export function canReparentTo(rig: Rig, partId: string, parentId: string | null): boolean {
  if (!parentId) return true;
  if (parentId === partId) return false;
  const byId = new Map(rig.parts.map((p) => [p.id, p]));
  let cur = byId.get(parentId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    if (cur.id === partId) return false;
    seen.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return true;
}

/**
 * Re-parent a part while keeping its rest-pose position and rotation in rig space.
 * Returns the new rest position/rotation, or null when the move would create a cycle.
 */
export function computeReparentRest(
  rig: Rig,
  partId: string,
  newParentId: string | null,
): { x: number; y: number; rotation: number } | null {
  if (!canReparentTo(rig, partId, newParentId)) return null;
  const part = rig.parts.find((p) => p.id === partId);
  if (!part) return null;
  const oldMat = restRigMatrix(rig, partId);
  if (!oldMat) return null;
  const pivotRig = matApply(oldMat, 0, 0);
  const parentMat = newParentId ? restRigMatrix(rig, newParentId) ?? IDENTITY : IDENTITY;
  const local = matApply(matInvert(parentMat), pivotRig.x, pivotRig.y);
  const oldWorldRot = restWorldRotation(rig, partId);
  const parentRot = newParentId ? restWorldRotation(rig, newParentId) : 0;
  return {
    x: Math.round(local.x * 100) / 100,
    y: Math.round(local.y * 100) / 100,
    rotation: Math.round((oldWorldRot - parentRot) * 100) / 100,
  };
}

/** Re-order helper: bring a part one step forward/backward in draw order by swapping z values. */
export function swapZ(rig: Rig, partId: string, direction: 'up' | 'down' | 'top' | 'bottom'): void {
  const sorted = [...rig.parts].sort((a, b) => a.z - b.z);
  const index = sorted.findIndex((p) => p.id === partId);
  if (index < 0) return;
  const part = sorted[index];
  const renormalize = () => {
    sorted.forEach((p, i) => {
      p.z = (i + 1) * 10;
    });
  };
  if (direction === 'top') {
    sorted.splice(index, 1);
    sorted.push(part);
    renormalize();
    return;
  }
  if (direction === 'bottom') {
    sorted.splice(index, 1);
    sorted.unshift(part);
    renormalize();
    return;
  }
  const target = direction === 'up' ? index + 1 : index - 1;
  if (target < 0 || target >= sorted.length) return;
  const a = sorted[index].z;
  sorted[index].z = sorted[target].z;
  sorted[target].z = a;
}

/** Check that a part's parent chain is valid (used when loading projects). */
export function repairRig(rig: Rig): void {
  const ids = new Set(rig.parts.map((p) => p.id));
  for (const p of rig.parts) {
    if (p.parentId && (!ids.has(p.parentId) || p.parentId === p.id)) p.parentId = null;
  }
  // Break deeper cycles by walking up from each part.
  const byId = new Map(rig.parts.map((p) => [p.id, p]));
  for (const p of rig.parts) {
    const seen = new Set<string>([p.id]);
    let cur = p.parentId ? byId.get(p.parentId) : undefined;
    while (cur) {
      if (seen.has(cur.id)) {
        p.parentId = null;
        break;
      }
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  if (rig.face.parentPartId && !ids.has(rig.face.parentPartId)) {
    rig.face.parentPartId = rig.parts.find((p) => p.role === 'head' || p.role === 'torso')?.id ?? null;
  }
  rig.ikChains = rig.ikChains.filter(
    (c) => ids.has(c.upperPartId) && ids.has(c.lowerPartId) && c.upperPartId !== c.lowerPartId,
  );
}
