import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconRenderer, palette, type PlayerTheme } from './appearance';
import type { SecurityFallbackInfo, SecurityViolationType } from './security';
import type { Insets } from './watermark';

const titles: Record<SecurityViolationType, string> = {
  screenshot: 'Screenshot detected',
  screen_recording: 'Screen recording detected',
  external_display: 'External display restricted',
  airplay: 'AirPlay restricted',
  drm_output_protection: 'Output protection required',
  license_expired: 'License expired',
};

export function SecurityFallback({
  reason,
  message,
  canRetry,
  retry,
  busy,
  theme,
  renderIcon,
  renderFallback,
  onBack,
  insets,
}: {
  reason: SecurityViolationType;
  message: string;
  canRetry: boolean;
  retry: () => void;
  busy?: boolean;
  theme?: Partial<PlayerTheme>;
  renderIcon?: IconRenderer;
  renderFallback?: (info: SecurityFallbackInfo) => React.ReactNode;
  onBack?: () => void;
  insets?: Insets;
}) {
  const t = { ...palette, ...theme };
  const [reduceMotion, setReduceMotion] = useState(true);
  const [focused, setFocused] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (active) setReduceMotion(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: reduceMotion ? 0 : 160,
      useNativeDriver: true,
    }).start();
  }, [fade, reduceMotion, reason]);

  const info: SecurityFallbackInfo = { reason, message, canRetry, retry };

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: t.background,
          opacity: fade,
          justifyContent: 'center',
          alignItems: 'center',
          paddingTop: (insets?.top || 0) + 16,
          paddingBottom: (insets?.bottom || 0) + 16,
          paddingLeft: (insets?.left || 0) + 20,
          paddingRight: (insets?.right || 0) + 20,
        },
      ]}
    >
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={({ pressed }) => ({
            position: 'absolute',
            top: (insets?.top || 0) + 10,
            left: (insets?.left || 0) + 10,
            minWidth: 44,
            minHeight: 44,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? t.press : t.clear,
          })}
        >
          <Icon name="back" size={24} t={t} render={renderIcon} />
        </Pressable>
      )}
      {renderFallback ? (
        renderFallback(info)
      ) : (
        <View
          style={{
            maxWidth: 360,
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 20,
            paddingVertical: 18,
            borderRadius: t.radius,
            backgroundColor: t.panel,
          }}
        >
          <Icon name="shield" size={28} t={t} color={t.accent} render={renderIcon} />
          <Text
            style={{
              fontFamily: t.fontFamily,
              fontSize: t.fontSize + 1,
              fontWeight: '700',
              color: t.text,
              textAlign: 'center',
            }}
          >
            {titles[reason]}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily,
              fontSize: Math.max(13, t.fontSize - 1),
              color: t.secondary,
              textAlign: 'center',
            }}
          >
            {message}
          </Text>
          {canRetry && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={busy ? 'Checking security status' : 'Retry and resume'}
              disabled={busy}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onPress={retry}
              style={({ pressed }) => ({
                marginTop: 6,
                minWidth: 112,
                minHeight: 44,
                paddingHorizontal: 20,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? t.press : t.accent,
                borderWidth: 2,
                borderColor: focused ? t.text : t.clear,
                opacity: busy ? 0.65 : 1,
              })}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily,
                  fontSize: t.fontSize,
                  fontWeight: '700',
                  color: t.text,
                }}
              >
                {busy ? 'Checking…' : 'Retry'}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </Animated.View>
  );
}
