import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SubtitleCue, SubtitleStyle } from '../types/phase6';
import type { Insets } from '../watermark';

function hexWithOpacity(color: string, opacity: number): string {
  const clean = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, opacity))})`;
  }
  return clean;
}

export function SubtitleRenderer({
  cues,
  style,
  controlsVisible,
  insets,
}: {
  cues: SubtitleCue[];
  style?: SubtitleStyle;
  controlsVisible: boolean;
  insets?: Insets;
}) {
  if (!cues.length) return null;

  const fontSize = style?.fontSize ?? 16;
  const bgOpacity = style?.backgroundOpacity ?? 0.65;
  const bgColor = hexWithOpacity(style?.backgroundColor ?? '#000000', bgOpacity);
  const baseOffset = style?.bottomOffset ?? 16;
  const clearance = controlsVisible ? 68 : 0;
  const position = style?.position ?? 'bottom';

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        StyleSheet.absoluteFillObject,
        {
          justifyContent: position === 'top' ? 'flex-start' : 'flex-end',
          alignItems: 'center',
          paddingTop: position === 'top' ? (insets?.top || 0) + baseOffset + (controlsVisible ? 44 : 0) : 12,
          paddingBottom:
            position === 'bottom' ? (insets?.bottom || 0) + baseOffset + clearance : 12,
          paddingLeft: (insets?.left || 0) + 16,
          paddingRight: (insets?.right || 0) + 16,
        },
      ]}
    >
      <View style={{ gap: 4, alignItems: 'center', maxWidth: '92%' }}>
        {cues.map((cue, idx) => (
          <View
            key={cue.id ?? idx}
            style={{
              backgroundColor: bgColor,
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
            }}
          >
            <Text
              numberOfLines={style?.maxLines ?? 3}
              style={{
                fontFamily: style?.fontFamily,
                fontSize,
                lineHeight: style?.lineHeight ?? Math.round(fontSize * 1.35),
                color: style?.color ?? '#FFFFFF',
                opacity: style?.textOpacity ?? 1,
                textAlign: style?.textAlign ?? 'center',
                textShadowColor: style?.textShadowColor ?? style?.outlineColor ?? 'rgba(0,0,0,0.85)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: style?.textShadowRadius ?? style?.outlineWidth ?? 2,
              }}
            >
              {cue.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
