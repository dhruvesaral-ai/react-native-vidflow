import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { palette, type PlayerTheme } from '../appearance';
import type { LiveState } from '../types/phase6';

export function LiveIndicator({
  live,
  showIndicator = true,
  showGoLive = true,
  onGoLive,
  theme,
}: {
  live?: LiveState;
  showIndicator?: boolean;
  showGoLive?: boolean;
  onGoLive?: () => void;
  theme?: Partial<PlayerTheme>;
}) {
  if (!live?.isLive || (!showIndicator && !showGoLive)) return null;
  const t = { ...palette, ...theme };
  const atEdge = live.atLiveEdge;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {showIndicator && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 6,
            backgroundColor: t.chip,
          }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 3.5,
              backgroundColor: atEdge ? '#EF4444' : t.secondary,
            }}
          />
          <Text
            style={{
              fontFamily: t.fontFamily,
              fontSize: 11,
              fontWeight: '700',
              color: t.text,
              letterSpacing: 0.5,
            }}
          >
            {live.ended ? 'ENDED' : 'LIVE'}
          </Text>
        </View>
      )}
      {showGoLive && !atEdge && !live.ended && onGoLive && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go to live edge"
          onPress={onGoLive}
          style={({ pressed }) => ({
            minHeight: 30,
            paddingHorizontal: 10,
            borderRadius: 6,
            justifyContent: 'center',
            backgroundColor: pressed ? t.press : t.accent,
          })}
        >
          <Text style={{ fontFamily: t.fontFamily, fontSize: 11, fontWeight: '700', color: t.text }}>
            Go Live
          </Text>
        </Pressable>
      )}
    </View>
  );
}
