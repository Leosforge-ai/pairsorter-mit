import React, { memo } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import Svg, { G, Rect, Line, Text as SvgText } from 'react-native-svg';
import { THEME } from '../constants/Config';
import { BADGE_HEIGHT, badgeWidth, HIT_SIZE } from './tagPlacement';

export function detectionLabel(label) {
  const [type, number] = label.split('_');
  if (type === 'pair') return `Pair ${number}`;
  if (type === 'possible') return `Possible pair ${number}`;
  return 'Unmatched item';
}

const PairBadgeVisual = memo(({ obj, x, y, isActive }) => {
  const labelStr = obj.label;
  const width = badgeWidth(labelStr);
  const isPair = labelStr.startsWith('pair');
  const isPossible = labelStr.startsWith('possible');
  const isSingle = labelStr === 'single';

  const labelText = labelStr.split('_')[1] || (isSingle ? "" : "?");
  const badgeColor = isPair ? THEME.BADGE_PAIR : (isPossible ? THEME.BADGE_POSSIBLE : THEME.BADGE_SINGLE);

  return (
    <G pointerEvents="none">
      {isSingle ? (
        <G transform={`translate(${x}, ${y})`}>
          <Line x1="-6" y1="-6" x2="6" y2="6" stroke={THEME.ERROR} strokeWidth="2.5" />
          <Line x1="6" y1="-6" x2="-6" y2="6" stroke={THEME.ERROR} strokeWidth="2.5" />
        </G>
      ) : (
        <G transform={`translate(${x}, ${y})`}>
          <Rect
            x={-(width / 2)} y={-(BADGE_HEIGHT / 2)}
            width={width} height={BADGE_HEIGHT}
            fill={badgeColor} rx={8}
            stroke={isActive ? THEME.TEXT_LIGHT : "rgba(0,0,0,0.1)"}
            strokeWidth={isActive ? 2 : 1}
          />
          <SvgText
            y={5} fill={THEME.BACKGROUND}
            fontSize="14" fontWeight="bold" textAnchor="middle"
          >
            {labelText}
          </SvgText>
        </G>
      )}
    </G>
  );
});
PairBadgeVisual.displayName = 'PairBadgeVisual';

export const OverlayCanvas = memo(({ objects, frame, layout, onToggle, onFocus, activeId }) => {
  const { width, height } = frame;
  const selected = layout.find(({ id }) => id === activeId);
  if (!layout.length) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width} pointerEvents="none" style={StyleSheet.absoluteFill}>
        {selected && (
          <Rect
            x={selected.box.left} y={selected.box.top}
            width={selected.box.right - selected.box.left} height={selected.box.bottom - selected.box.top}
            fill="#00CFD526" stroke={THEME.PRIMARY} strokeWidth={2}
          />
        )}
        {layout.map(({ id, tag }) => tag?.leader && (
          <G key={id} pointerEvents="none">
            <Line x1={tag.leader.x} y1={tag.leader.y} x2={tag.x} y2={tag.y}
              stroke={THEME.BACKGROUND} strokeWidth={4} />
            <Line x1={tag.leader.x} y1={tag.leader.y} x2={tag.x} y2={tag.y}
              stroke={THEME.TEXT_LIGHT} strokeWidth={2} />
          </G>
        ))}
        {layout.map(({ id, tag }, index) => tag && (
          <PairBadgeVisual key={id} obj={objects[index]} x={tag.x} y={tag.y} isActive={activeId === id} />
        ))}
      </Svg>
      {layout.map(({ id, tag }, index) => tag && (
        <TouchableOpacity
          key={id}
          accessibilityRole="button"
          accessibilityLabel={`Item ${objects[index].number}, ${detectionLabel(objects[index].label)}`}
          accessibilityHint="Edit this item's label"
          accessibilityState={{ selected: activeId === id }}
          onFocus={() => onFocus(id)}
          onPress={() => onToggle(id)}
          style={{ position: 'absolute', left: tag.hit.left, top: tag.hit.top, width: HIT_SIZE, height: HIT_SIZE }}
        />
      ))}
    </View>
  );
});
OverlayCanvas.displayName = 'OverlayCanvas';
