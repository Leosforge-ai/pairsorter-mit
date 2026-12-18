import { classifyLocalCrops } from '../localRule';

function matrix(ab, ac, bc) {
  return [[1, ab, ac], [ab, 1, bc], [ac, bc, 1]];
}

it('requires a margin over competitors at both endpoints and in both views', () => {
  const whole = matrix(.85, .60, .75);
  expect(classifyLocalCrops({ whole, baseline: matrix(.82, .70, .79), allMasked: true }))
    .toEqual(['pair_1', 'pair_1', 'single']);
  expect(classifyLocalCrops({ whole, baseline: matrix(.82, .70, .81), allMasked: true }))
    .toEqual(['possible_1', 'possible_1', 'single']);
  expect(classifyLocalCrops({ whole, baseline: matrix(.82, .70, .82), allMasked: true }))
    .toEqual(['single', 'single', 'single']);
  expect(classifyLocalCrops({ whole, baseline: matrix(.82, .70, .83), allMasked: true }))
    .toEqual(['single', 'single', 'single']);
});

it('applies the strict whole-view floor and downgrades opaque or two-crop inputs', () => {
  const baseline = matrix(.85, .70, .75);
  expect(classifyLocalCrops({ whole: matrix(.80, .70, .75), baseline, allMasked: true }))
    .toEqual(['single', 'single', 'single']);
  expect(classifyLocalCrops({ whole: baseline, baseline, allMasked: false }))
    .toEqual(['possible_1', 'possible_1', 'single']);
  const two = [[1, .9], [.9, 1]];
  expect(classifyLocalCrops({ whole: two, baseline: two, allMasked: true }))
    .toEqual(['possible_1', 'possible_1']);
});
