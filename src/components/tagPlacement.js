import { projectBox } from './photoGeometry';

export const HIT_SIZE = 44;
export const badgeWidth = (label) => Math.max(22, 6 + 8 * (label.split('_')[1]?.length ?? 0));
export const BADGE_HEIGHT = 20;

const HALF_HIT = HIT_SIZE / 2;
const offsets = [0, -11, 11, -22, 22];
const overlaps = (a, b) => a.left < b.right && a.right > b.left &&
  a.top < b.bottom && a.bottom > b.top;
const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const contains = (rect, point) => point.x >= rect.left && point.x <= rect.right &&
  point.y >= rect.top && point.y <= rect.bottom;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

export function identifyDetections(objects) {
  const repeats = new Map();
  return objects.map((object, index) => {
    const key = object.box_2d.join(',');
    const occurrence = (repeats.get(key) ?? 0) + 1;
    repeats.set(key, occurrence);
    return { ...object, id: `${key}:${occurrence}`, number: index + 1 };
  });
}

export function groupDetections(objects) {
  const groups = new Map();
  for (const item of objects) {
    const key = item.label === 'single' ? item.id : item.label;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

function completePairs(objects) {
  return groupDetections(objects).filter((group) => group.length === 2 && group[0].label !== 'single')
    .sort((a, b) => Number(a[0].label.startsWith('possible_')) - Number(b[0].label.startsWith('possible_')));
}

export function fallbackPairs(objects, layout) {
  const tagged = new Set(layout.filter(({ tag }) => tag).map(({ id }) => id));
  return completePairs(objects).filter((group) => group.some(({ id }) => !tagged.has(id)));
}

// Keep layout in fitted-image coordinates.
export function placeTags(objects, width, height) {
  const frame = { x: 0, y: 0, width, height };
  const items = objects.map(({ id, box_2d }) => {
    const box = projectBox(box_2d, frame);
    return { id, box, anchor: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } };
  });
  const result = items.map((item) => ({ ...item, tag: null }));
  if (width < HIT_SIZE || height < HIT_SIZE) return result;

  const options = new Map(items.map((item, index) => {
    const { anchor, box } = item;
    const { label } = objects[index];
    const single = label === 'single';
    const halfWidth = single ? 8 : badgeWidth(label) / 2 + 1;
    const halfHeight = single ? 8 : BADGE_HEIGHT / 2 + 1;
    const left = Math.max(box.left + halfWidth, HALF_HIT);
    const right = Math.min(box.right - halfWidth, width - HALF_HIT);
    const top = Math.max(box.top + halfHeight, HALF_HIT);
    const bottom = Math.min(box.bottom - halfHeight, height - HALF_HIT);
    const tags = [];
    const seen = new Set();
    const nearest = (x, y, rect) => ({ x: clamp(x, rect.left, rect.right), y: clamp(y, rect.top, rect.bottom) });
    const add = (x, y, inside) => {
      const key = `${x},${y}`;
      if (seen.has(key)) return;
      seen.add(key);
      const badge = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
      const hit = { left: x - HALF_HIT, right: x + HALF_HIT, top: y - HALF_HIT, bottom: y + HALF_HIT };
      if (!inside && contains(box, { x, y })) return;
      const leader = inside ? null : nearest(x, y, box);
      const distance = leader ? Math.hypot(x - leader.x, y - leader.y) : 0;
      if (distance > 54) return;
      const leaderBounds = leader && {
        left: Math.min(leader.x, x), right: Math.max(leader.x, x),
        top: Math.min(leader.y, y), bottom: Math.max(leader.y, y),
      };
      // Neighboring detections can include background. Allow a compact inside badge to cross their edges.
      const maxOverlap = inside && !single ? halfWidth * halfHeight * 2 : 0;
      if (items.some((other) => other !== item &&
          (overlapArea(badge, other.box) > maxOverlap || contains(hit, other.anchor) ||
            (leaderBounds && overlaps(leaderBounds, other.box))))) return;
      tags.push({ x, y, hit, leader });
    };

    if (left <= right && top <= bottom) {
      for (const dx of offsets) {
        for (const dy of offsets) {
          add(clamp(anchor.x + dx, left, right), clamp(anchor.y + dy, top, bottom), true);
        }
      }
    }
    if (!single) {
      const minX = Math.max(HALF_HIT, box.left - 54);
      const maxX = Math.min(width - HALF_HIT, box.right + 54);
      const minY = Math.max(HALF_HIT, box.top - 54);
      const maxY = Math.min(height - HALF_HIT, box.bottom + 54);
      // shortcut: positions sampled every 4 dp, refine if tight gaps cause unnecessary fallbacks.
      for (let x = minX; x <= maxX; x += 4) {
        for (let y = minY; y <= maxY; y += 4) {
          const inside = x >= left && x <= right && y >= top && y <= bottom;
          add(x, y, inside);
        }
      }
    }
    const distance = ({ x, y }) => Math.hypot(x - anchor.x, y - anchor.y);
    tags.sort((a, b) => Number(!!a.leader) - Number(!!b.leader) || distance(a) - distance(b));
    return [item.id, { tags, entry: result[index] }];
  }));

  const placed = [];
  const available = ({ hit }) => !placed.some((other) => overlaps(hit, other));
  const place = (entry, tag) => {
    entry.tag = tag;
    placed.push(tag.hit);
  };

  const accepted = [];
  for (const group of completePairs(objects)) {
    const pair = group.map(({ id }) => options.get(id));
    const [first, second] = pair;
    const secondOptions = second.tags.filter(available);
    const firstTag = first.tags.filter(available).find((tag) =>
      secondOptions.some((other) => !overlaps(tag.hit, other.hit)));
    if (firstTag) {
      place(first.entry, firstTag);
      place(second.entry, secondOptions.find((tag) => !overlaps(firstTag.hit, tag.hit)));
      accepted.push(...pair);
      continue;
    }

    // shortcut: bound rearrangement work on crowded photos, refine if feasible layouts still fall back.
    const candidates = [...accepted, ...pair].sort((a, b) => a.tags.length - b.tags.length);
    const chosen = [];
    let remaining = 12000;
    function fit(index) {
      if (index === candidates.length) return true;
      for (const tag of candidates[index].tags) {
        if (--remaining < 0) return false;
        if (chosen.some((other) => overlaps(tag.hit, other.hit))) continue;
        chosen.push(tag);
        if (fit(index + 1)) return true;
        chosen.pop();
      }
      return false;
    }
    if (fit(0)) {
      placed.length = 0;
      candidates.forEach(({ entry }, index) => place(entry, chosen[index]));
      accepted.push(...pair);
    }
  }

  for (const { id, label } of objects) {
    if (label !== 'single') continue;
    const { tags, entry } = options.get(id);
    const tag = tags.find(available);
    if (tag) place(entry, tag);
  }
  return result;
}
