import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { palette, type PlayerTheme } from '../appearance';
import type { PlaylistItem } from '../types/phase6';

export function AutoplayCountdown({
  nextItem,
  secondsRemaining,
  onPlayNow,
  onCancel,
  renderCustom,
  theme,
}: {
  nextItem: PlaylistItem;
  secondsRemaining: number;
  onPlayNow: () => void;
  onCancel: () => void;
  renderCustom?: (info: {
    item: PlaylistItem;
    secondsRemaining: number;
    cancel: () => void;
    playNow: () => void;
  }) => React.ReactNode;
  theme?: Partial<PlayerTheme>;
}) {
  const t = { ...palette, ...theme };
  if (renderCustom) {
    return (
      <View style={[StyleSheet.absoluteFillObject, { justifyContent: 'center', alignItems: 'center', backgroundColor: t.veil }]}>
        {renderCustom({ item: nextItem, secondsRemaining, cancel: onCancel, playNow: onPlayNow })}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        StyleSheet.absoluteFillObject,
        { justifyContent: 'center', alignItems: 'center', backgroundColor: t.veil, padding: 16 },
      ]}
    >
      <View
        style={{
          maxWidth: 340,
          width: '100%',
          backgroundColor: t.panel,
          borderRadius: t.radius,
          padding: 18,
          gap: 8,
        }}
      >
        <Text style={{ fontFamily: t.fontFamily, fontSize: 12, color: t.secondary, fontWeight: '600' }}>
          UP NEXT IN {secondsRemaining}S
        </Text>
        <Text
          numberOfLines={2}
          style={{ fontFamily: t.fontFamily, fontSize: t.fontSize + 1, fontWeight: '700', color: t.text }}
        >
          {nextItem.title || nextItem.id}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel autoplay"
            onPress={onCancel}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? t.press : t.chip,
            })}
          >
            <Text style={{ fontFamily: t.fontFamily, fontWeight: '600', color: t.text }}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play next video now"
            onPress={onPlayNow}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? t.press : t.accent,
            })}
          >
            <Text style={{ fontFamily: t.fontFamily, fontWeight: '700', color: t.text }}>Play now</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
