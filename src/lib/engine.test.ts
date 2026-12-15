import { describe, expect, it } from 'vitest';
import { buildStarterProject, createBlankProject, defaultIKTarget } from './templates';
import { evaluateScene, sampleTrack, solveTwoBoneIK, findCameraTrack } from './evaluate';
import { detectBeats } from './beat';
import { serializeProject, parseProjectText } from './fileio';
import { matCompose, matMul, matApply, RAD, DEG, IDENTITY } from './math';
import type { RigPart } from './types';
import { DEFAULT_PART_POSE } from './types';

function basePart(over: Partial<RigPart>): RigPart {
  return {
    id: 'p',
    name: 'p',
    role: 'extra',
    imageId: null,
    parentId: null,
    pivot: { x: 0.5, y: 0.5 },
    rest: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    bone: { x: 0, y: 80 },
    z: 1,
    visible: true,
    tint: '',
    flipX: false,
    rotationLimit: null,
    slotSize: { w: 100, h: 100 },
    ...over,
  };
}

describe('starter project', () => {
  it('contains one sample per body type and valid starter tracks', () => {
    const p = buildStarterProject();
    expect(p.characters.map((c) => c.bodyType)).toEqual(['regular', 'noArms', 'objectShow']);
    expect(p.characters[2].bodies.map((b) => b.name)).toEqual(['Closed', 'Open']);
    expect(p.audioClips.length).toBe(1);
    expect(p.beatGrid?.bpm).toBe(120);
    expect(p.tracks.length).toBeGreaterThan(10);
    // No arms character has no arm parts at all.
    const noa = p.characters[1];
    expect(noa.bodies[0].parts.some((part) => part.role.includes('Arm'))).toBe(false);
    // Object show has no head, and faces attach to the body.
    const orby = p.characters[2];
    for (const body of orby.bodies) {
      expect(body.parts.some((part) => part.role === 'head')).toBe(false);
      const host = body.parts.find((part) => part.id === body.face.parentPartId);
      expect(host?.role).toBe('torso');
    }
  });

  it('evaluates animation, face swaps and body swaps over time', () => {
    const p = buildStarterProject();
    const s0 = evaluateScene(p, 0);
    const orby0 = s0.characters.find((c) => c.id === 'char_orby')!;
    expect(orby0.rigName).toBe('Closed');
    expect(orby0.faceState.eyes).toBe('orby_eyes_open_v');
    expect(orby0.faces.length).toBe(3);

    const s21 = evaluateScene(p, 2.1);
    const orby21 = s21.characters.find((c) => c.id === 'char_orby')!;
    expect(orby21.rigName).toBe('Open');
    expect(orby21.faceState.eyes).toBe('orby_eyes_wide_v');
    expect(orby21.faceState.mouth).toBe('orby_mouth_open_v');

    const s25 = evaluateScene(p, 2.5);
    expect(s25.characters.find((c) => c.id === 'char_orby')!.faceState.eyes).toBe('orby_eyes_happy_v');

    // Noa floats up at 0.5s.
    const noa05 = evaluateScene(p, 0.5).characters.find((c) => c.id === 'char_noa')!;
    const noaTorso = noa05.parts.find((x) => x.partId === 'noa_part_torso')!;
    expect(noaTorso.pose.y).toBeCloseTo(-16, 1);

    // Pip's arm raises via keyframes.
    const pip05 = evaluateScene(p, 0.5).characters.find((c) => c.id === 'char_pip')!;
    expect(pip05.parts.find((x) => x.partId === 'pip_part_upperArmR')!.pose.rotation).toBeCloseTo(-128, 0);
  });

  it('round-trips through save and load', () => {
    const p = buildStarterProject();
    const text = serializeProject(p);
    const loaded = parseProjectText(text);
    expect(loaded.name).toBe(p.name);
    expect(loaded.characters.length).toBe(3);
    expect(loaded.tracks.length).toBe(p.tracks.length);
    expect(loaded.images.pip_head.dataUrl).toBe(p.images.pip_head.dataUrl);
    const cam = findCameraTrack(loaded);
    expect(sampleTrack(cam, 3.2)).toMatchObject({ zoom: 1.034 });
  });
});

describe('blank scaffolds', () => {
  it('creates body-type specific rigs', () => {
    const reg = createBlankProject('Reg', 'regular', '16:9');
    expect(reg.characters[0].bodies[0].parts.filter((p) => p.imageId === null).length).toBe(14);
    const noArms = createBlankProject('NoArms', 'noArms', '9:16');
    expect(noArms.settings.width).toBe(720);
    expect(noArms.settings.height).toBe(1280);
    expect(noArms.characters[0].bodies[0].parts.some((p) => p.role.includes('Arm'))).toBe(false);
    const obj = createBlankProject('Obj', 'objectShow', '1:1');
    expect(obj.characters[0].bodies[0].parts.some((p) => p.role === 'head')).toBe(false);
    // Optional limbs exist but start hidden on a blank object-show character.
    const hiddenLimbs = obj.characters[0].bodies[0].parts.filter((p) => p.visible === false);
    expect(hiddenLimbs.length).toBe(12);
  });
});

describe('two-bone IK', () => {
  it('places the lower-bone tip on the target', () => {
    const upper = basePart({
      id: 'upper',
      rest: { x: 10, y: -20, rotation: 15, scaleX: 1, scaleY: 1, opacity: 1 },
      bone: { x: 0, y: 100 },
    });
    const lower = basePart({
      id: 'lower',
      parentId: 'upper',
      rest: { x: 0, y: 100, rotation: 10, scaleX: 1, scaleY: 1, opacity: 1 },
      bone: { x: 0, y: 80 },
    });
    const pose = { ...DEFAULT_PART_POSE };
    const parentMat = matCompose(0, 0, 25, 1, 1);
    for (const target of [
      { x: 90, y: 60 },
      { x: -70, y: 70 },
      { x: 20, y: 150 },
    ]) {
      const sol = solveTwoBoneIK(upper, lower, pose, pose, parentMat, target, 1)!;
      expect(sol).not.toBeNull();
      const u = matCompose(upper.rest.x, upper.rest.y, upper.rest.rotation + sol.upperDelta, 1, 1);
      const l = matCompose(lower.rest.x, lower.rest.y, lower.rest.rotation + sol.lowerDelta, 1, 1);
      const tip = matApply(matMul(parentMat, matMul(u, l)), lower.bone.x, lower.bone.y);
      expect(Math.hypot(tip.x - target.x, tip.y - target.y)).toBeLessThan(0.5);
    }
  });

  it('computes sensible default targets for starter chains', () => {
    const p = buildStarterProject();
    const pip = p.characters[0].bodies[0];
    const upper = pip.parts.find((x) => x.id === 'pip_part_upperArmR')!;
    const lower = pip.parts.find((x) => x.id === 'pip_part_lowerArmR')!;
    const t = defaultIKTarget(upper, lower);
    expect(Number.isFinite(t.x)).toBe(true);
    expect(t.x).toBeGreaterThan(100);
  });
});

describe('beat detection', () => {
  it('finds the 120 BPM grid in the demo beat', () => {
    const p = buildStarterProject();
    const asset = p.audioAssets[p.audioClips[0].assetId];
    const b64 = asset.dataUrl.split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const dataStart = 44;
    const samples = new Float32Array((bytes.length - dataStart) / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(dataStart + i * 2, true) / 32768;
    const res = detectBeats([samples], asset.sampleRate, asset.duration);
    expect(res.bpm).toBeGreaterThan(117);
    expect(res.bpm).toBeLessThan(123);
    expect(res.beats.length).toBeGreaterThanOrEqual(11);
    expect(res.beats.length).toBeLessThanOrEqual(13);
    // Ensure this module's degree helpers are wired correctly.
    expect(RAD * DEG).toBeCloseTo(1, 9);
    expect(IDENTITY).toEqual([1, 0, 0, 1, 0, 0]);
  });
});
