import test from 'node:test';
import assert from 'node:assert/strict';
import { FINE_MUSCLES, FINE_MUSCLE_IDS, type BodyView } from './muscles.ts';
import { BODY, BODY_VIEWS, SHORT_LABELS, describeRegion, heatColour, luminance, nearestView, regionsForView, viewsForMuscle } from './body.ts';

const ids = new Set<string>(FINE_MUSCLE_IDS);

test('every fine muscle is drawn in at least one view', () => {
  for (const id of FINE_MUSCLE_IDS) assert.ok(viewsForMuscle(id).length > 0, `${id} has no region`);
});

test('region ids are valid, unique per view, and have non-empty paths and anchors', () => {
  for (const v of BODY_VIEWS) {
    const seen = new Set<string>();
    for (const r of regionsForView(v)) {
      assert.ok(ids.has(r.id), `unknown id ${r.id}`);
      assert.ok(!seen.has(r.id), `duplicate ${r.id} in ${v}`);
      seen.add(r.id);
      assert.equal(r.view, v);
      assert.ok(r.paths.length > 0);
      for (const d of r.paths) assert.match(d, /^M[\d.\-\s,]/, `${r.id} path should be an SVG path`);
      assert.ok(r.labelAnchor.x >= BODY[v].minX && r.labelAnchor.x <= BODY[v].minX + BODY[v].width, `${r.id} anchor x`);
      assert.ok(r.labelAnchor.y >= BODY[v].minY && r.labelAnchor.y <= BODY[v].minY + BODY[v].height, `${r.id} anchor y`);
      assert.ok(r.thickness > 0);
    }
  }
});

test('drawn views match the views declared in muscles.ts', () => {
  for (const m of FINE_MUSCLES) {
    const drawn = viewsForMuscle(m.id).sort();
    assert.deepEqual(drawn, [...m.views].sort(), `${m.id}: drawn ${drawn} vs declared ${m.views}`);
  }
});

test('short labels exist for every muscle', () => {
  for (const id of FINE_MUSCLE_IDS) assert.ok(SHORT_LABELS[id]);
});

test('both views share one viewBox size and the silhouette and context are present', () => {
  assert.equal(BODY.front.width, BODY.back.width);
  assert.equal(BODY.front.height, BODY.back.height);
  for (const v of BODY_VIEWS) {
    assert.ok(BODY[v].silhouette.length > 100);
    assert.ok(BODY[v].context.some((c) => c.id === 'head'));
  }
});

test('heatColour is clamped, valid hex and monotonic in lightness', () => {
  assert.equal(heatColour(-5), heatColour(0));
  assert.equal(heatColour(7), heatColour(1));
  assert.equal(heatColour(NaN), heatColour(0));
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const c = heatColour(i / 100);
    assert.match(c, /^#[0-9a-f]{6}$/);
    const l = luminance(c);
    assert.ok(l >= prev - 1e-9, `luminance dips at ${i / 100}`);
    prev = l;
  }
  assert.ok(luminance(heatColour(1)) > luminance(heatColour(0)) * 3);
});

test('nearestView picks the view that shows most of the muscles', () => {
  assert.equal(nearestView(['pec_upper', 'biceps', 'abs_upper']), 'front');
  assert.equal(nearestView(['lats', 'rhomboids', 'glute_max']), 'back');
  assert.equal(nearestView([]), 'front');
  assert.equal(nearestView(['lats', 'lats', 'pec_mid', 'abs_lower']), 'front');
  const v: BodyView = nearestView(['hamstrings_lateral', 'gastrocnemius']);
  assert.equal(v, 'back');
});

test('describeRegion gives role or value text', () => {
  assert.equal(describeRegion('pec_upper', 'targeting', 'primary', undefined), 'Upper chest (clavicular pec), primary muscle');
  assert.equal(describeRegion('pec_upper', 'heatmap', undefined, 0.5, '7.5 effective sets'), 'Upper chest (clavicular pec), 7.5 effective sets');
  assert.match(describeRegion('pec_upper', 'heatmap', undefined, 0), /no training/);
});
