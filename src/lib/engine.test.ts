import { describe, expect, it } from 'vitest';
import { convertRigBodyType, createBlankProject, defaultIKTarget, partArtSize } from './templates';
import { evaluateScene, sampleTrack, solveTwoBoneIK, findCameraTrack } from './evaluate';
import { detectBeats } from './beat';
import { serializeProject, parseProjectText } from './fileio';
import { matCompose, matMul, matApply } from './math';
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

  it('round-trips through save and load', () => {
    const p = createBlankProject('Round Trip', 'regular', '16:9');
    p.tracks.push({
      id: 'track_camera',
      kind: 'camera',
      keys: [
        { id: 'cam1', time: 0, value: { x: 0, y: 0, zoom: 1 }, easing: 'linear' },
        { id: 'cam2', time: 2, value: { x: 0, y: 0, zoom: 2 }, easing: 'linear' },
      ],
    });
    const loaded = parseProjectText(serializeProject(p));
    expect(loaded.name).toBe('Round Trip');
    expect(loaded.characters.length).toBe(1);
    expect(loaded.tracks.length).toBe(1);
    const cam = findCameraTrack(loaded);
    expect(sampleTrack(cam, 1)).toMatchObject({ zoom: 1.5 });
    expect(evaluateScene(loaded, 0).characters.length).toBe(1);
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

  it('computes a default IK target at the lower-bone tip', () => {
    const upper = basePart({
      id: 'upper',
      role: 'upperArmR',
      rest: { x: 100, y: -10, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      bone: { x: 0, y: 100 },
    });
    const lower = basePart({
      id: 'lower',
      role: 'lowerArmR',
      parentId: 'upper',
      rest: { x: 0, y: 100, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      bone: { x: 0, y: 80 },
    });
    const t = defaultIKTarget(upper, lower);
    expect(Number.isFinite(t.x)).toBe(true);
    expect(t.x).toBeCloseTo(100, 1);
    expect(t.y).toBeCloseTo(170, 1);
  });
});

describe('beat detection', () => {
  it('finds a steady 120 BPM pulse', () => {
    const sampleRate = 12000;
    const duration = 6;
    const samples = new Float32Array(sampleRate * duration);
    for (let beat = 0; beat < duration / 0.5; beat++) {
      const start = Math.floor(beat * 0.5 * sampleRate);
      let phase = 0;
      for (let i = 0; i < 0.3 * sampleRate && start + i < samples.length; i++) {
        const t = i / sampleRate;
        const freq = 46 + 120 * Math.exp(-t * 32);
        phase += (2 * Math.PI * freq) / sampleRate;
        const env = Math.exp(-t * 10.5) * (1 - Math.exp(-t * 900));
        samples[start + i] += Math.sin(phase) * env * 0.85;
      }
    }
    const res = detectBeats([samples], sampleRate, duration);
    expect(res.bpm).toBeGreaterThan(117);
    expect(res.bpm).toBeLessThan(123);
    expect(res.beats.length).toBeGreaterThanOrEqual(11);
    expect(res.beats.length).toBeLessThanOrEqual(13);
  });
});

describe('artwork sizing and body types', () => {
  it('fits a large picture into the part slot and applies the art scale', () => {
    const part = { slotSize: { w: 64, h: 116 } };
    const size = partArtSize(part, { width: 2000, height: 1000 });
    expect(size.w).toBeCloseTo(64, 3);
    expect(size.h).toBeCloseTo(32, 3);
    const bigger = partArtSize({ slotSize: { w: 64, h: 116 }, artScale: 2 }, { width: 2000, height: 1000 });
    expect(bigger.w).toBeCloseTo(128, 3);
    expect(bigger.h).toBeCloseTo(64, 3);
    expect(partArtSize(part, undefined)).toEqual({ w: 64, h: 116 });
  });

  it('evaluates a large imported picture at slot size', () => {
    const p = createBlankProject('Art', 'regular', '16:9');
    const rig = p.characters[0].bodies[0];
    const torso = rig.parts.find((x) => x.role === 'torso')!;
    const slot = { ...torso.slotSize };
    p.images.big = {
      id: 'big',
      name: 'big',
      mime: 'image/png',
      dataUrl: 'data:image/png;base64,',
      width: 3000,
      height: 2000,
      bytes: 1,
      createdAt: 'now',
    };
    torso.imageId = 'big';
    const ev = evaluateScene(p, 0).characters[0].parts.find((x) => x.partId === torso.id)!;
    const fit = Math.min(slot.w / 3000, slot.h / 2000);
    expect(ev.width).toBeCloseTo(3000 * fit, 4);
    expect(ev.height).toBeCloseTo(2000 * fit, 4);
    expect(ev.width).toBeLessThanOrEqual(slot.w + 1e-6);
    expect(ev.height).toBeLessThanOrEqual(slot.h + 1e-6);
  });

  it('converts a rig to another body type and keeps artwork', () => {
    const p = createBlankProject('Convert', 'regular', '16:9');
    const rig = p.characters[0].bodies[0];
    const torso = rig.parts.find((x) => x.role === 'torso')!;
    const head = rig.parts.find((x) => x.role === 'head')!;
    torso.imageId = 'torso_img';
    head.imageId = 'head_img';
    rig.face.variants.eyes[0].imageId = 'eyes_img';
    rig.parts.push({ ...basePart({ id: 'hat', name: 'Hat', role: 'extra', parentId: head.id }), extra: true, imageId: 'hat_img' });

    const noArms = convertRigBodyType(rig, 'noArms');
    expect(noArms.id).toBe(rig.id);
    expect(noArms.parts.some((x) => x.role.includes('Arm'))).toBe(false);
    const keptTorso = noArms.parts.find((x) => x.role === 'torso')!;
    expect(keptTorso.id).toBe(torso.id);
    expect(keptTorso.imageId).toBe('torso_img');
    const hat = noArms.parts.find((x) => x.extra)!;
    expect(hat.parentId).toBe(noArms.parts.find((x) => x.role === 'head')!.id);
    expect(hat.imageId).toBe('hat_img');
    expect(noArms.face.variants.eyes[0].imageId).toBe('eyes_img');

    const objectShow = convertRigBodyType(rig, 'objectShow');
    expect(objectShow.parts.some((x) => x.role === 'head')).toBe(false);
    expect(objectShow.face.parentPartId).toBe(objectShow.parts.find((x) => x.role === 'torso')!.id);
    expect(objectShow.parts.filter((x) => !x.visible).length).toBe(12);
    expect(objectShow.parts.find((x) => x.role === 'torso')!.imageId).toBe('torso_img');

    const backToRegular = convertRigBodyType(noArms, 'regular');
    expect(backToRegular.parts.some((x) => x.role === 'upperArmR')).toBe(true);
    expect(backToRegular.parts.some((x) => x.role.includes('Arm') && x.imageId !== null)).toBe(false);
  });
});
