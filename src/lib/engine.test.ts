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
    const sp = createBlankProject('SouthPark', 'southPark', '9:16');
    expect(sp.settings.width).toBe(720);
    expect(sp.settings.height).toBe(1280);
    const spRig = sp.characters[0].bodies[0];
    const regHead = reg.characters[0].bodies[0].parts.find((p) => p.role === 'head')!;
    const spHead = spRig.parts.find((p) => p.role === 'head')!;
    // South Park is a big-head cutout rig with visible arms and legs.
    expect(spHead.slotSize.w).toBeGreaterThan(regHead.slotSize.w);
    expect(spRig.parts.some((p) => p.role === 'upperArmR')).toBe(true);
    expect(spRig.parts.every((p) => p.visible)).toBe(true);
    expect(spRig.parts.filter((p) => p.imageId === null).length).toBe(14);
    const obj = createBlankProject('Obj', 'objectShow', '1:1');
    expect(obj.characters[0].bodies[0].parts.some((p) => p.role === 'head')).toBe(false);
    // Optional limbs exist but start hidden on a blank object-show character.
    const hiddenLimbs = obj.characters[0].bodies[0].parts.filter((p) => p.visible === false);
    expect(hiddenLimbs.length).toBe(12);
  });

  it('opens legacy No Arms projects as South Park with arms added', () => {
    const p = createBlankProject('Legacy', 'southPark', '16:9');
    const raw = JSON.parse(serializeProject(p));
    const rig = raw.characters[0].bodies[0];
    rig.parts = rig.parts.filter((x: any) => !String(x.role).includes('Arm'));
    rig.ikChains = rig.ikChains.filter((c: any) => !String(c.name).startsWith('Arm'));
    raw.characters[0].bodyType = 'noArms';
    const loaded = parseProjectText(JSON.stringify(raw));
    expect(loaded.characters[0].bodyType).toBe('southPark');
    const loadedRig = loaded.characters[0].bodies[0];
    expect(loadedRig.id).toBe(rig.id);
    expect(loadedRig.parts.some((x) => x.role === 'upperArmR' && x.visible)).toBe(true);
    expect(loadedRig.ikChains.some((c) => c.name === 'Arm R IK')).toBe(true);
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

  it('converts a rig to another body type and keeps artwork and geometry', () => {
    const p = createBlankProject('Convert', 'regular', '16:9');
    const rig = p.characters[0].bodies[0];
    const torso = rig.parts.find((x) => x.role === 'torso')!;
    const head = rig.parts.find((x) => x.role === 'head')!;
    const arm = rig.parts.find((x) => x.role === 'upperArmR')!;
    torso.imageId = 'torso_img';
    head.imageId = 'head_img';
    arm.rest.x = 123;
    arm.slotSize = { w: 90, h: 90 };
    rig.face.variants.eyes[0].imageId = 'eyes_img';
    rig.face.offset = { x: 4, y: -40 };
    rig.parts.push({ ...basePart({ id: 'hat', name: 'Hat', role: 'extra', parentId: head.id }), extra: true, imageId: 'hat_img' });

    const south = convertRigBodyType(rig, 'southPark');
    expect(south.id).toBe(rig.id);
    const keptTorso = south.parts.find((x) => x.role === 'torso')!;
    expect(keptTorso.id).toBe(torso.id);
    expect(keptTorso.imageId).toBe('torso_img');
    expect(keptTorso.rest).toEqual(torso.rest);
    expect(keptTorso.pivot).toEqual(torso.pivot);
    // Custom part geometry survives a body type change.
    const keptArm = south.parts.find((x) => x.role === 'upperArmR')!;
    expect(keptArm.rest.x).toBe(123);
    expect(keptArm.slotSize).toEqual({ w: 90, h: 90 });
    const hat = south.parts.find((x) => x.extra)!;
    expect(hat.parentId).toBe(south.parts.find((x) => x.role === 'head')!.id);
    expect(hat.imageId).toBe('hat_img');
    expect(south.face.variants.eyes[0].imageId).toBe('eyes_img');
    expect(south.face.offset).toEqual({ x: 4, y: -40 });
    expect(south.face.parentPartId).toBe(south.parts.find((x) => x.role === 'head')!.id);

    const objectShow = convertRigBodyType(rig, 'objectShow');
    expect(objectShow.parts.some((x) => x.role === 'head')).toBe(false);
    expect(objectShow.face.parentPartId).toBe(objectShow.parts.find((x) => x.role === 'torso')!.id);
    expect(objectShow.parts.filter((x) => !x.visible).length).toBe(12);
    const osTorso = objectShow.parts.find((x) => x.role === 'torso')!;
    expect(osTorso.imageId).toBe('torso_img');
    expect(osTorso.slotSize).toEqual(torso.slotSize);
    expect(objectShow.parts.find((x) => x.extra)!.parentId).toBe(osTorso.id);

    const backToRegular = convertRigBodyType(objectShow, 'regular');
    expect(backToRegular.parts.some((x) => x.role === 'head')).toBe(true);
    expect(backToRegular.parts.find((x) => x.role === 'head')!.imageId).toBeNull();
    expect(backToRegular.parts.some((x) => x.role.includes('Arm') && x.imageId !== null)).toBe(false);
  });

  it('stacks brows, eyes and mouth at separate face positions', () => {
    const p = createBlankProject('Face', 'regular', '16:9');
    const rig = p.characters[0].bodies[0];
    for (const id of ['brows_img', 'eyes_img', 'mouth_img']) {
      p.images[id] = { id, name: id, mime: 'image/png', dataUrl: 'data:image/png;base64,', width: 80, height: 40, bytes: 1, createdAt: 'now' };
    }
    rig.face.variants.brows = [{ id: 'b1', name: 'B', imageId: 'brows_img' }];
    rig.face.variants.eyes = [{ id: 'e1', name: 'E', imageId: 'eyes_img' }];
    rig.face.variants.mouth = [{ id: 'm1', name: 'M', imageId: 'mouth_img' }];
    p.characters[0].faceState = { brows: 'b1', eyes: 'e1', mouth: 'm1' };
    const faces = evaluateScene(p, 0).characters[0].faces;
    expect(faces.length).toBe(3);
    const center = (slot: string) => {
      const f = faces.find((x) => x.slot === slot)!;
      return matApply(f.matrix, f.width / 2, f.height / 2);
    };
    expect(center('brows').y).toBeLessThan(center('eyes').y);
    expect(center('mouth').y).toBeGreaterThan(center('eyes').y);
    expect(Math.abs(center('eyes').x - center('mouth').x)).toBeLessThan(0.01);
    // Mouth images never grow wider than the head slot.
    expect(faces.find((x) => x.slot === 'mouth')!.width).toBeLessThanOrEqual(rig.parts.find((x) => x.role === 'head')!.slotSize.w);
  });
});
