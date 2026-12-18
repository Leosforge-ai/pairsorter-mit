import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { THEME } from '../../constants/Config';
import { DetectionThumbnail } from '../DetectionReview';

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(async () => ({ uri: 'file:///crop.png' })),
  SaveFormat: { PNG: 'png' },
}));

const image = { uri: 'file:///photo.jpg', width: 200, height: 200 };

beforeEach(() => manipulateAsync.mockClear());

test.each([
  [[100, 146, 904, 354], { originX: 30, originY: 20, width: 40, height: 160 }, 14, 56],
  [[400, 400, 550, 1100], { originX: 80, originY: 80, width: 120, height: 30 }, 56, 14],
])('crops source pixels inside %j before scaling and letterboxing', async (box_2d, crop, width, height) => {
  let thumbnail;
  await act(async () => {
    thumbnail = create(<DetectionThumbnail item={{ box_2d }} image={image} />);
  });
  expect(manipulateAsync).toHaveBeenCalledWith(image.uri, [{ crop }], { format: SaveFormat.PNG });
  expect(StyleSheet.flatten(thumbnail.toJSON().props.style)).toMatchObject({
    width: 56, height: 56, alignItems: 'center', justifyContent: 'center',
    backgroundColor: THEME.BADGE_SINGLE,
  });
  expect(thumbnail.toJSON().children[0].props.style).toEqual({ overflow: 'hidden', width, height });
  expect(thumbnail.root.findByType(Image).props.source).toEqual({ uri: 'file:///crop.png' });
});

test('renders only the neutral tile when the box collapses at the photo edge', async () => {
  let thumbnail;
  await act(async () => {
    thumbnail = create(<DetectionThumbnail item={{ box_2d: [100, 1000, 900, 1100] }} image={image} />);
  });
  expect(manipulateAsync).not.toHaveBeenCalled();
  expect(thumbnail.toJSON().children).toBeNull();
});
