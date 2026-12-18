const WHOLE_FLOOR = 0.80;
const CONFIRMED_MARGIN = 0.02;

function margin(matrix, a, b) {
  let competitor = -Infinity;
  for (let other = 0; other < matrix.length; other++) {
    if (other !== a && other !== b) {
      competitor = Math.max(competitor, matrix[a][other], matrix[b][other]);
    }
  }
  return matrix[a][b] - competitor;
}

export function classifyLocalCrops({ baseline, whole, allMasked }) {
  const count = baseline.length;
  const labels = Array(count).fill('single');
  let group = 0;
  for (let a = 0; a < count; a++) {
    for (let b = a + 1; b < count; b++) {
      if (!(whole[a][b] > WHOLE_FLOOR)) continue;
      const weakestMargin = Math.min(margin(baseline, a, b), margin(whole, a, b));
      if (!(weakestMargin > 0)) continue;
      // A two-crop batch gives no runner-up. Opaque crops retain their backgrounds.
      const confirmed = allMasked && count >= 3 && weakestMargin > CONFIRMED_MARGIN;
      labels[a] = labels[b] = `${confirmed ? 'pair' : 'possible'}_${++group}`;
    }
  }
  return labels;
}
