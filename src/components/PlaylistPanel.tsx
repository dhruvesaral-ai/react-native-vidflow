import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon, palette, type IconRenderer, type PlayerTheme } from '../appearance';
import { clock } from '../playback';
import type { PlaylistItem } from '../types/phase6';
import type { Insets } from '../watermark';

export function PlaylistPanel({
  visible,
  items,
  currentIndex,
  shuffle,
  repeatMode,
  wide,
  insets,
  theme,
  renderIcon,
  onSelect,
  onToggleShuffle,
  onCycleRepeat,
  onClose,
}: {
  visible: boolean;
  items: PlaylistItem[];
  currentIndex: number;
  shuffle: boolean;
  repeatMode: 'off' | 'one' | 'all';
  wide: boolean;
  insets?: Insets;
  theme?: Partial<PlayerTheme>;
  renderIcon?: IconRenderer;
  onSelect: (index: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onClose: () => void;
}) {
  if (!visible) return null;
  const t = { ...palette, ...theme };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View
        accessibilityViewIsModal
        style={[
          StyleSheet.absoluteFillObject,
          {
            backgroundColor: t.veil,
            justifyContent: wide ? 'center' : 'flex-end',
            alignItems: wide ? 'flex-end' : 'stretch',
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close playlist"
          onPress={onClose}
          style={StyleSheet.absoluteFillObject}
        />
        <View
          style={{
            backgroundColor: t.panel,
            width: wide ? 330 : '100%',
            maxHeight: wide ? '96%' : '80%',
            marginRight: wide ? Math.max(16, insets?.right || 0) : 0,
            paddingHorizontal: 14,
            paddingTop: 10,
            paddingBottom: wide ? 12 : Math.max(18, insets?.bottom || 0),
            borderTopLeftRadius: t.radius,
            borderTopRightRadius: t.radius,
            borderBottomLeftRadius: wide ? t.radius : 0,
            borderBottomRightRadius: wide ? t.radius : 0,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: t.fontFamily, fontSize: t.fontSize + 2, fontWeight: '700', color: t.text, flex: 1 }}>
              Playlist ({items.length})
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle shuffle"
              onPress={onToggleShuffle}
              style={{
                minHeight: 36,
                paddingHorizontal: 10,
                borderRadius: 10,
                justifyContent: 'center',
                backgroundColor: shuffle ? t.accent : t.chip,
              }}
            >
              <Text style={{ fontFamily: t.fontFamily, fontSize: 12, fontWeight: '600', color: t.text }}>
                Shuffle
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cycle repeat mode"
              onPress={onCycleRepeat}
              style={{
                minHeight: 36,
                paddingHorizontal: 10,
                borderRadius: 10,
                justifyContent: 'center',
                backgroundColor: repeatMode !== 'off' ? t.accent : t.chip,
              }}
            >
              <Text style={{ fontFamily: t.fontFamily, fontSize: 12, fontWeight: '600', color: t.text }}>
                Repeat: {repeatMode}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="close" size={20} t={t} render={renderIcon} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator>
            {items.map((item, idx) => {
              const active = idx === currentIndex;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    onSelect(idx);
                    onClose();
                  }}
                  style={({ pressed }) => ({
                    minHeight: 48,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    backgroundColor: pressed ? t.press : active ? 'rgba(59,130,246,0.16)' : t.clear,
                  })}
                >
                  <Text
                    style={{
                      fontFamily: t.fontFamily,
                      fontSize: 13,
                      fontWeight: '700',
                      color: active ? t.accent : t.secondary,
                      width: 24,
                    }}
                  >
                    {idx + 1}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: t.fontFamily,
                      fontSize: t.fontSize,
                      fontWeight: active ? '700' : '400',
                      color: active ? t.accent : t.text,
                      flex: 1,
                    }}
                  >
                    {item.title || item.id}
                  </Text>
                  {item.duration !== undefined && item.duration > 0 && (
                    <Text style={{ fontFamily: t.fontFamily, fontSize: 12, color: t.secondary }}>
                      {clock(item.duration)}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
