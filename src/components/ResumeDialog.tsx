import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { palette, type PlayerTheme } from '../appearance';
import { clock } from '../playback';
import type { WatchProgress } from '../types/phase6';

export function ResumeDialog({
  progress,
  onResume,
  onStartOver,
  renderCustom,
  theme,
}: {
  progress: WatchProgress;
  onResume: () => void;
  onStartOver: () => void;
  renderCustom?: (info: {
    progress: WatchProgress;
    resume: () => void;
    startOver: () => void;
  }) => React.ReactNode;
  theme?: Partial<PlayerTheme>;
}) {
  const t = { ...palette, ...theme };
  if (renderCustom) {
    return (
      <View style={[StyleSheet.absoluteFillObject, { justifyContent: 'center', alignItems: 'center', backgroundColor: t.veil }]}>
        {renderCustom({ progress, resume: onResume, startOver: onStartOver })}
      </View>
    );
  }

  return (
    <View
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFillObject,
        { justifyContent: 'center', alignItems: 'center', backgroundColor: t.veil, padding: 16 },
      ]}
    >
      <View
        style={{
          maxWidth: 320,
          width: '100%',
          backgroundColor: t.panel,
          borderRadius: t.radius,
          padding: 18,
          gap: 10,
        }}
      >
        <Text style={{ fontFamily: t.fontFamily, fontSize: t.fontSize + 1, fontWeight: '700', color: t.text }}>
          Resume watching?
        </Text>
        <Text style={{ fontFamily: t.fontFamily, fontSize: 13, color: t.secondary }}>
          Continue from {clock(progress.position)}
          {progress.duration > 0 ? ` of ${clock(progress.duration)}` : ''}.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start over"
            onPress={onStartOver}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? t.press : t.chip,
            })}
          >
            <Text style={{ fontFamily: t.fontFamily, fontWeight: '600', color: t.text }}>Start over</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Resume playback"
            onPress={onResume}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? t.press : t.accent,
            })}
          >
            <Text style={{ fontFamily: t.fontFamily, fontWeight: '700', color: t.text }}>Resume</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
