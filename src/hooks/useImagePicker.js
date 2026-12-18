import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';

export const useImagePicker = () => {
  const [image, setImage] = useState(null);

  const pickImage = useCallback(async (useCamera = true) => {
    if (useCamera) {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return null;
    } else if (Platform.OS !== 'android') {
      const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!granted) return null;
    }

    let asset;
    let uri;
    if (!useCamera && Platform.OS === 'android') {
      // Work around the native photo picker failing when it opens some Android library images.
      let selected;
      try {
        selected = await File.pickFileAsync(null, 'image/*');
      } catch (error) {
        if (error?.code === 'ERR_PICKER_CANCELLED') return null;
        throw error;
      }
      uri = selected.uri;
    } else {
      const options = { mediaTypes: ['images'], quality: 0.7, base64: false };
      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.length) return null;
      asset = result.assets[0];
      uri = asset.uri;
    }

    const context = ImageManipulator.ImageManipulator.manipulate(uri);
    let rendered;
    let imageInfo;
    try {
      const { width, height } = asset ?? (rendered = await context.renderAsync());
      if (Math.max(width, height) > 800) {
        rendered?.release();
        rendered = undefined;
        context.resize(width >= height ? { width: 800 } : { height: 800 });
      }
      rendered ??= await context.renderAsync();
      const { uri: preparedUri, base64 } = await rendered.saveAsync({
        base64: true, format: ImageManipulator.SaveFormat.JPEG, compress: 0.7,
      });
      imageInfo = { uri: preparedUri, base64: base64.replace(/[\r\n]+/g, ''),
        width: rendered.width, height: rendered.height };
    } finally {
      rendered?.release();
      context.release();
    }

    setImage(imageInfo);
    return imageInfo;
  }, []);

  return { image, pickImage };
};
