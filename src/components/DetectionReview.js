import React, { useEffect, useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { SafeAreaView } from 'react-native-safe-area-context';
import { THEME } from '../constants/Config';
import { detectionLabel } from './OverlayCanvas';
import { projectBox } from './photoGeometry';
import { groupDetections } from './tagPlacement';

export function DetectionThumbnail({ item, image, size = 56 }) {
  const { left, top, right, bottom } = projectBox(item.box_2d, {
    x: 0, y: 0, width: image.width, height: image.height,
  });
  const originX = Math.ceil(left);
  const originY = Math.ceil(top);
  const width = Math.floor(right) - originX;
  const height = Math.floor(bottom) - originY;
  const scale = size / Math.max(width, height);
  const { uri } = image;
  const cropKey = JSON.stringify([uri, originX, originY, width, height]);
  const [crop, setCrop] = useState(null);

  useEffect(() => {
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return;
    let active = true;
    // Crop before scaling so image filtering cannot sample neighboring pixels.
    manipulateAsync(uri, [{ crop: { originX, originY, width, height } }], { format: SaveFormat.PNG })
      .then(({ uri: cropUri }) => {
        if (active) setCrop({ key: cropKey, uri: cropUri });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [cropKey, uri, originX, originY, width, height]);

  return (
    <View accessible={false} style={[styles.thumbnail, { width: size, height: size }]}>
      {crop?.key === cropKey && (
        <View style={{ overflow: 'hidden', width: width * scale, height: height * scale }}>
          <Image accessible={false} source={{ uri: crop.uri }} resizeMode="contain"
            style={StyleSheet.absoluteFill} />
        </View>
      )}
    </View>
  );
}

export function PairFallback({ groups, image, activeId, onSelect }) {
  return (
    <View style={styles.fallback}>
      <ScrollView horizontal contentContainerStyle={styles.fallbackGroups}>
        {groups.map((group) => {
          const [type, number] = group[0].label.split('_');
          return (
            <View key={group[0].id} style={styles.fallbackGroup}>
              {group.map((item) => (
                <TouchableOpacity key={item.id} accessibilityRole="button"
                  accessibilityLabel={`Item ${item.number}, ${detectionLabel(item.label)}`}
                  accessibilityHint="Highlight this item on the photo"
                  accessibilityState={{ selected: activeId === item.id }}
                  onPress={() => onSelect(item.id)}
                  style={[styles.fallbackItem, activeId === item.id && styles.selected]}>
                  <DetectionThumbnail item={item} image={image} size={48} />
                  <Text style={[styles.fallbackNumber, {
                    backgroundColor: type === 'pair' ? THEME.BADGE_PAIR : THEME.BADGE_POSSIBLE,
                  }]}>{number}</Text>
                </TouchableOpacity>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function reviewGroupLabel(group) {
  if (group.length === 1 && group[0].label !== 'single') return 'Needs partner';
  if (group.length > 2) return 'Review group';
  return detectionLabel(group[0].label);
}

export function DetectionReview({ objects, image, activeId, onSelect, onClose }) {
  return (
    <Modal onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <TouchableOpacity accessibilityRole="button" onPress={onClose} style={styles.row}>
          <Text style={styles.close}>Back to photo</Text>
        </TouchableOpacity>
        <Text accessibilityRole="header" style={styles.title}>Review detections</Text>
        <ScrollView>
          {groupDetections(objects).map((group) => (
            <View key={group[0].id} style={styles.group}>
              {group[0].label !== 'single' && (
                <Text accessibilityRole="header" style={styles.groupTitle}>
                  {reviewGroupLabel(group)} · {group.length} {group.length === 1 ? 'item' : 'items'}
                </Text>
              )}
              {group.map((item) => {
                const label = `Item ${item.number}, ${reviewGroupLabel(group)}`;
                const selected = activeId === item.id;
                return (
                  <TouchableOpacity key={item.id} accessibilityRole="button"
                    accessibilityLabel={label} accessibilityHint="Highlight this item on the photo"
                    accessibilityState={{ selected }} onPress={() => onSelect(item.id)}
                    style={[styles.row, selected && styles.selected]}>
                    <DetectionThumbnail item={item} image={image} />
                    <Text style={styles.text}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fallback: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 70 },
  fallbackGroups: { gap: 12, alignItems: 'center' },
  fallbackGroup: { flexDirection: 'row', gap: 2, padding: 2, backgroundColor: THEME.BADGE_SINGLE, borderRadius: 6 },
  fallbackItem: { alignItems: 'center', borderWidth: 2, borderColor: 'transparent', borderRadius: 5 },
  fallbackNumber: {
    position: 'absolute', bottom: 0, paddingHorizontal: 4, borderRadius: 4,
    color: THEME.BACKGROUND, fontSize: 14, fontWeight: 'bold',
  },
  screen: { flex: 1, backgroundColor: THEME.BACKGROUND, paddingHorizontal: 16 },
  title: { color: THEME.TEXT_LIGHT, fontSize: 24, fontWeight: 'bold', marginVertical: 12 },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: THEME.BADGE_SINGLE },
  groupTitle: { color: THEME.PRIMARY, fontWeight: 'bold', marginTop: 8, marginLeft: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, minHeight: 48 },
  selected: { borderWidth: 2, borderColor: THEME.PRIMARY },
  thumbnail: {
    overflow: 'hidden', borderRadius: 4, backgroundColor: THEME.BADGE_SINGLE,
    alignItems: 'center', justifyContent: 'center',
  },
  text: { color: THEME.TEXT_LIGHT, flexShrink: 1 },
  close: { color: THEME.PRIMARY },
});
