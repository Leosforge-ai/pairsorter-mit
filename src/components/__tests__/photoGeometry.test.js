import { fitPhoto, projectBox } from '../photoGeometry';

test.each([
  [{ width: 800, height: 480 }, { x: 0, y: 142, width: 360, height: 216 }],
  [{ width: 480, height: 800 }, { x: 30, y: 0, width: 300, height: 500 }],
])('projects asymmetric boxes through the fitted frame %j', (image, expected) => {
  const frame = fitPhoto(image, { width: 360, height: 500 });
  expect(frame).toEqual(expected);
  const box = projectBox([130, 270, 460, 710], frame);
  expect((box.left - frame.x) / frame.width).toBeCloseTo(0.27, 12);
  expect((box.right - frame.x) / frame.width).toBeCloseTo(0.71, 12);
  expect((box.top - frame.y) / frame.height).toBeCloseTo(0.13, 12);
  expect((box.bottom - frame.y) / frame.height).toBeCloseTo(0.46, 12);
  expect(((box.left + box.right) / 2 - frame.x) / frame.width).toBeCloseTo(0.49, 12);
  expect(((box.top + box.bottom) / 2 - frame.y) / frame.height).toBeCloseTo(0.295, 12);
  expect(projectBox([-12, -30, 1010, 1030], frame)).toEqual({
    left: frame.x, top: frame.y, right: frame.x + frame.width, bottom: frame.y + frame.height,
  });
});
