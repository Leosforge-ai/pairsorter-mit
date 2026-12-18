import { fallbackPairs, groupDetections, identifyDetections, placeTags } from '../tagPlacement';

const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const detections = (...boxes) => identifyDetections(boxes.map((box_2d) => ({ box_2d, label: 'single' })));

test('uses the interior center of an asymmetric box', () => {
  const [item] = placeTags(detections([100, 200, 400, 800]), 400, 300);
  expect(item.anchor).toEqual({ x: 200, y: 75 });
  expect(item.tag).toMatchObject(item.anchor);
});

test('clips boxes and preserves a full touch target near the image edge', () => {
  const [item] = placeTags(detections([-50, -30, 180, 180]), 300, 240);
  expect(item.box).toEqual({ left: 0, top: 0, right: 54, bottom: 43.199999999999996 });
  expect(item.tag.hit.top).toBe(0);
  expect(item.tag.hit.right - item.tag.hit.left).toBe(44);
});

test('keeps a compact badge centered across a shallow overlap and moves it for deeper overlap', () => {
  const objects = detections([400, 300, 600, 500], [400, 428, 600, 900], [700, 700, 950, 950]);
  objects[0].label = objects[2].label = 'pair_12';
  const [first, neighbor, second] = placeTags(objects, 400, 300);
  expect(first.tag).toMatchObject({ ...first.anchor, leader: null });
  const shifted = objects.map((item, index) => index === 1
    ? { ...item, box_2d: [400, 385, 600, 900] } : item);
  const [displaced] = placeTags(shifted, 400, 300);
  expect(displaced.tag.x).toBeLessThan(first.tag.x);
  expect(displaced.tag.leader).toBeNull();
  expect(second.tag).toMatchObject(second.anchor);
  for (const [a, b] of [[first, neighbor], [first, second], [neighbor, second]]) {
    expect(overlap(a.tag.hit, b.tag.hit)).toBe(false);
  }
});

test('keeps dense fallback rows distinct and keeps the selected box associated with each row', () => {
  const objects = detections([300, 300, 650, 650], [300, 300, 650, 650], [310, 320, 640, 655]);
  objects[0].label = objects[2].label = 'pair_12';
  const layout = placeTags(objects, 80, 100);
  expect(fallbackPairs(objects, layout)).toEqual([[objects[0], objects[2]]]);
  const rows = groupDetections(objects).flat();
  expect(rows.map(({ number }) => number)).toEqual([1, 3, 2]);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(3);
  expect(layout.find(({ id }) => id === rows[1].id).box).toEqual({
    left: 25.6, top: 31, right: 52.400000000000006, bottom: 64,
  });
  const corrected = objects.map((item) => item.id === rows[1].id ? { ...item, label: 'single' } : item);
  expect(groupDetections(corrected).flat().map(({ id }) => id)).toEqual(objects.map(({ id }) => id));
});

test('places a small edge box with a leader and keeps an orphan list-only', () => {
  const objects = detections([0, 0, 20, 20], [720, 340, 800, 450], [200, 200, 500, 500],
    [700, 700, 950, 950]);
  objects[0].label = objects[2].label = 'pair_12';
  objects[3].label = 'possible_4';

  const layout = placeTags(objects, 320, 280);
  expect(layout.map(({ tag }) => !!tag)).toEqual([true, true, true, false]);
  expect(layout[0].tag.leader).toEqual({ x: 6.4, y: 5.6000000000000005 });
  expect(fallbackPairs(objects, layout)).toEqual([]);
  expect(groupDetections(objects)).toEqual([[objects[0], objects[2]], [objects[1]], [objects[3]]]);
});

test('fits both numbered tags for every Gemini benchmark pair at ordinary phone width', () => {
  const objects = detections(
    [92, 149, 227, 460],
    [729, 680, 871, 972],
    [38, 517, 202, 868],
    [581, 252, 821, 563],
    [175, 217, 381, 515],
    [592, 653, 762, 968],
    [175, 30, 502, 248],
    [192, 572, 360, 765],
    [302, 272, 477, 552],
    [433, 125, 702, 557],
    [371, 620, 619, 735],
    [42, 825, 583, 973],
    [700, 402, 858, 620],
    [844, 425, 973, 663],
    [862, 47, 960, 247],
  );
  for (let index = 0; index < 6; index++) objects[index].label = `pair_${1 + Math.floor(index / 2)}`;
  const layout = placeTags(objects, 340, 340 * 762 / 800);
  expect(fallbackPairs(objects, layout)).toEqual([]);
  expect(layout.slice(0, 6).every(({ tag }) => tag)).toBe(true);
  for (const [index, { tag }] of layout.entries()) {
    if (!tag) continue;
    for (const other of layout.slice(index + 1)) {
      if (other.tag) expect(overlap(tag.hit, other.tag.hit)).toBe(false);
    }
  }
});
