import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { THEME } from '../constants/Config';

const sections = [
  ['pair', 'Confirmed candidates'],
  ['possible', 'Possible pairs'],
  ['single', 'Unmatched'],
];

export function LocalCropReview({ crops, labels, onReview }) {
  function card(index) {
    return (
      <TouchableOpacity key={index} disabled={!labels.length} onPress={() => onReview(index)}
        accessibilityLabel={`Review crop ${index + 1}`} style={styles.card}>
        <Image source={{ uri: crops[index] }} resizeMode="contain" style={styles.image} />
        <Text style={styles.text}>Crop {index + 1}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {!labels.length ? (
        <View style={styles.row}>{crops.map((_, index) => card(index))}</View>
      ) : sections.map(([prefix, title]) => {
        const groups = new Map();
        labels.forEach((label, index) => {
          const [type, number] = label.split('_');
          if (type !== prefix) return;
          const items = groups.get(number) || [];
          items.push(index);
          groups.set(number, items);
        });
        return (
          <View key={prefix} style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
            {groups.size === 0 && <Text style={styles.text}>None</Text>}
            {[...groups].map(([number, indices]) => (
              <View key={number || 'unmatched'}>
                {number && (
                  <Text style={styles.text}>
                    Pair {number}{indices.length !== 2 ? ' · needs two crops' : ''}
                  </Text>
                )}
                <View style={styles.row}>{indices.map(card)}</View>
              </View>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'stretch' },
  content: { padding: 8, gap: 12 },
  section: { gap: 8 },
  heading: { color: THEME.TEXT_LIGHT, fontSize: 18, fontWeight: '700' },
  text: { color: THEME.TEXT_LIGHT },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { width: '47%', backgroundColor: '#343434', borderRadius: 8, padding: 8, gap: 4 },
  image: { height: 85, backgroundColor: '#808080' },
});
