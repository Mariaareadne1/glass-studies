import { describe, expect, test } from 'vitest';
import { isTile, LOOK_INDEX, LOOKS, lookStore, PATTERN_INDEX, patternStore } from '../glass/looks';
import { SolarController } from '../components/controls/SolarToggle/solarController';
import { ThermalController } from '../components/controls/ThermalSlider/thermalController';
import { sceneCtx } from './support/sceneCtx';

describe('V4 surface looks', () => {
  test('the store accepts only known looks and every look has a shader index', () => {
    lookStore.set('reeded');
    expect(lookStore.get()).toBe('reeded');
    lookStore.set('chrome' as never);
    expect(lookStore.get()).toBe('reeded');
    lookStore.reset();
    expect(lookStore.get()).toBe('ceramic');
    for (const l of LOOKS) expect(LOOK_INDEX[l.id]).toBeTypeOf('number');
    expect(isTile('liquid')).toBe(false);
    expect(isTile('window')).toBe(true);
  });

  test('tiles are rigid: a moving Solar tile never stretches, the liquid thumb does', () => {
    const run = (look: 'frosted' | 'liquid') => {
      const c = new SolarController(false);
      c.setLook(look);
      c.setOn(true);
      let maxStretch = 0;
      for (let i = 0; i < 40; i++) {
        c.step(1 / 60);
        const thumb = c.scene(sceneCtx()).layers[1].shapes[0];
        maxStretch = Math.max(maxStretch, Math.abs(thumb.hw / thumb.hh - 1), Math.abs(thumb.skew));
      }
      return maxStretch;
    };
    expect(run('frosted')).toBe(0);
    expect(run('liquid')).toBeGreaterThan(0.02);
  });

  test('scenes carry the look; windows sit on the icon tiles only', () => {
    const s = new SolarController(false);
    s.setLook('window');
    const sc = s.scene(sceneCtx());
    expect(sc.look).toBe(LOOK_INDEX.window);
    expect(sc.layers[1].shapes[0].window).toBeDefined();
    expect(sc.layers[0].shapes[0].window).toBeUndefined();
    const t = new ThermalController(22);
    t.setLook('reeded');
    expect(t.scene(sceneCtx()).look).toBe(LOOK_INDEX.reeded);
  });

  test('glass blocks: every shape carries a moulded face; the chosen pattern reaches the icon block', () => {
    const s = new SolarController(false);
    s.setLook('block');
    s.setPattern('diamond');
    const sc = s.scene(sceneCtx());
    expect(sc.look).toBe(LOOK_INDEX.block);
    expect(sc.layers[1].shapes[0].block).toEqual({ pattern: PATTERN_INDEX.diamond, seed: 4.7 });
    expect(sc.layers[0].shapes[0].block?.pattern).toBe(PATTERN_INDEX.reeds);
    const t = new ThermalController(22);
    t.setLook('block');
    t.setPattern('clear');
    const ts = t.scene(sceneCtx());
    expect(ts.layers[0].shapes.every((sh) => sh.block)).toBe(true);
    expect(ts.layers[0].shapes[1].block?.pattern).toBe(PATTERN_INDEX.clear);
    expect(patternStore.get()).toBe('wave');
  });

  test('glazed ceramic: Solar sits in a recessed tray, its tile glaze turns from cobalt to honey; Thermal glazes every shape', () => {
    const s = new SolarController(false);
    s.setLook('ceramic');
    const night = s.scene(sceneCtx());
    expect(night.look).toBe(LOOK_INDEX.ceramic);
    expect(night.layers[0].shapes[0].ceramic?.recessed).toBe(true);
    const nightGlaze = night.layers[1].shapes[0].ceramic!.glaze;
    expect(nightGlaze[2]).toBeGreaterThan(nightGlaze[0]); // blue by night
    s.setOn(true);
    for (let i = 0; i < 120; i++) s.step(1 / 60);
    const dayGlaze = s.scene(sceneCtx()).layers[1].shapes[0].ceramic!.glaze;
    expect(dayGlaze[0]).toBeGreaterThan(dayGlaze[2]); // warm by day
    const t = new ThermalController(22);
    t.setLook('ceramic');
    const ts = t.scene(sceneCtx());
    expect([...ts.layers[0].shapes, ...ts.layers[1].shapes].every((sh) => sh.ceramic)).toBe(true);
    expect(ts.layers[0].shapes[0].ceramic?.recessed).toBe(true);
    expect(ts.layers[0].shapes[1].ceramic?.recessed).toBeFalsy();
  });
});
