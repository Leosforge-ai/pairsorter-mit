import { AI_COORDINATE_SCALE } from '../constants/Config';

const clamp = (value, max) => Math.min(max, Math.max(0, value));

export function fitPhoto(image, viewer) {
  if (!image || !(image.width > 0 && image.height > 0 && viewer.width > 0 && viewer.height > 0)) {
    return null;
  }
  const scale = Math.min(viewer.width / image.width, viewer.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (viewer.width - width) / 2, y: (viewer.height - height) / 2, width, height };
}

export function projectBox([ymin, xmin, ymax, xmax], frame) {
  const x = (n) => frame.x + clamp(n, AI_COORDINATE_SCALE) / AI_COORDINATE_SCALE * frame.width;
  const y = (n) => frame.y + clamp(n, AI_COORDINATE_SCALE) / AI_COORDINATE_SCALE * frame.height;
  return { left: x(xmin), top: y(ymin), right: x(xmax), bottom: y(ymax) };
}
