import React from 'react';
import { TouchableOpacity } from 'react-native';
import { act, create } from 'react-test-renderer';
import { Rect } from 'react-native-svg';
import { THEME } from '../../constants/Config';
import { PairFallback } from '../DetectionReview';
import { OverlayCanvas } from '../OverlayCanvas';
import { fallbackPairs, identifyDetections, placeTags } from '../tagPlacement';

test('hides permanent outlines and highlights only the selected list-only detection', async () => {
  const objects = identifyDetections([
    { box_2d: [-10, -20, 20, 20], label: 'pair_1' },
    { box_2d: [200, 200, 500, 500], label: 'pair_1' },
    { box_2d: [250, 250, 600, 600], label: 'possible_2' },
    { box_2d: [700, 700, 900, 900], label: 'single' },
  ]);
  let overlay;
  const render = (activeId) => (
    <OverlayCanvas objects={objects} frame={{ width: 200, height: 100 }} activeId={activeId} layout={placeTags(objects, 200, 100)} />
  );
  const outlines = () => overlay.root.findAllByType(Rect).map(({ props }) => props)
    .filter(({ stroke, strokeOpacity }) => strokeOpacity === 0.85 || stroke === THEME.PRIMARY);

  await act(async () => { overlay = create(render()); });
  expect(outlines()).toEqual([]);
  expect(overlay.root.findAllByType(TouchableOpacity).map(({ props }) => props.accessibilityLabel))
    .toEqual(['Item 1, Pair 1', 'Item 2, Pair 1', 'Item 4, Unmatched item']);

  await act(async () => { overlay.update(render(objects[2].id)); });
  expect(outlines()).toHaveLength(1);
  expect(outlines().at(-1)).toMatchObject({
    x: 50, y: 25, width: 70, height: 35, stroke: THEME.PRIMARY, strokeWidth: 2,
  });
});

test('dense fallback keeps both thumbnails together and follows a possible-to-confirmed correction', async () => {
  const objects = identifyDetections([
    { box_2d: [100, 100, 800, 900], label: 'possible_4' },
    { box_2d: [200, 200, 900, 950], label: 'possible_4' },
  ]);
  const image = { uri: 'file:///photo.jpg', width: 800, height: 800 };
  const onSelect = jest.fn();
  let view;
  const render = (items, activeId) => {
    const frame = { width: 60, height: 75 };
    const layout = placeTags(items, frame.width, frame.height);
    return <>
      <OverlayCanvas objects={items} frame={frame} activeId={activeId} layout={layout} />
      <PairFallback groups={fallbackPairs(items, layout)} image={image} activeId={activeId} onSelect={onSelect} />
    </>;
  };
  const buttons = () => view.root.findAllByType(TouchableOpacity);

  await act(async () => { view = create(render(objects)); });
  expect(buttons().map(({ props }) => props.accessibilityLabel))
    .toEqual(['Item 1, Possible pair 4', 'Item 2, Possible pair 4']);
  buttons()[1].props.onPress();
  expect(onSelect).toHaveBeenLastCalledWith(objects[1].id);

  const firstCorrected = objects.map((item, index) => index ? item : { ...item, label: 'pair_4' });
  await act(async () => { view.update(render(firstCorrected, objects[1].id)); });
  expect(buttons()).toHaveLength(0);

  const corrected = firstCorrected.map((item) => ({ ...item, label: 'pair_4' }));
  await act(async () => { view.update(render(corrected, objects[1].id)); });
  expect(buttons().map(({ props }) => props.accessibilityLabel))
    .toEqual(['Item 1, Pair 4', 'Item 2, Pair 4']);
  expect(buttons()[1].props.accessibilityState.selected).toBe(true);
  expect(view.root.findAllByType(Rect).at(-1).props).toMatchObject({
    x: 12, y: 15, width: 45, height: 52.5, stroke: THEME.PRIMARY,
  });
});
