import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, StyleSheet, Text, View } from 'react-native';
import {
  clampOpacity,
  computeFixedPosition,
  computeSafeBounds,
  computeTilePositions,
  estimateWatermarkSize,
  normalizeInterval,
  pickRandomPosition,
  type Insets,
  type Point,
  type SafeBounds,
  type Size,
  type WatermarkConfig,
} from './watermark';

function renderWatermarkBody(item: WatermarkConfig) {
  if (item.type === 'text') {
    return (
      <Text
        numberOfLines={2}
        style={{
          color: item.color ?? '#FFFFFF',
          fontSize: item.fontSize ?? 14,
          fontFamily: item.fontFamily,
          fontWeight: '600',
          textShadowColor: 'rgba(0,0,0,0.45)',
          textShadowOffset: { width: 0, height: 1 },
          textShadowRadius: 2,
        }}
      >
        {item.text}
      </Text>
    );
  }
  if (item.type === 'image') {
    return (
      <Image
        source={item.source}
        resizeMode="contain"
        style={{
          width: item.width ?? 80,
          height: item.height ?? 40,
        }}
      />
    );
  }
  return <>{item.render ? item.render() : item.component}</>;
}

function SingleWatermark({
  item,
  bounds,
  reduceMotion,
}: {
  item: WatermarkConfig;
  bounds: SafeBounds;
  reduceMotion: boolean;
}) {
  const mode = item.mode ?? 'fixed';
  const opacity = clampOpacity(item.opacity);
  const rotation = typeof item.rotation === 'number' && Number.isFinite(item.rotation) ? item.rotation : 0;
  const interval = normalizeInterval(item.interval);
  const shouldAnimate = item.animated !== false && !reduceMotion;

  const estimated = useMemo(() => estimateWatermarkSize(item), [item]);
  const [measured, setMeasured] = useState<Size>(estimated);
  const itemSize = item.type === 'text' ? measured : estimated;

  const initialPoint = useMemo(() => {
    if (mode === 'floating') {
      return pickRandomPosition(bounds, itemSize);
    }
    return computeFixedPosition(item.position, bounds, itemSize);
  }, [mode, bounds.left, bounds.top, bounds.width, bounds.height, item.position, itemSize.width, itemSize.height]);

  const pos = useRef(new Animated.ValueXY(initialPoint)).current;
  const currentRef = useRef<Point>(initialPoint);

  useEffect(() => {
    currentRef.current = initialPoint;
    pos.stopAnimation();
    pos.setValue(initialPoint);
  }, [initialPoint.x, initialPoint.y, pos]);

  useEffect(() => {
    if (mode !== 'floating') return;
    const timer = setInterval(() => {
      const next = pickRandomPosition(bounds, itemSize, currentRef.current);
      currentRef.current = next;
      if (shouldAnimate) {
        Animated.timing(pos, {
          toValue: next,
          duration: 600,
          useNativeDriver: true,
        }).start();
      } else {
        pos.setValue(next);
      }
    }, interval);
    return () => clearInterval(timer);
  }, [mode, interval, shouldAnimate, bounds.left, bounds.top, bounds.width, bounds.height, itemSize.width, itemSize.height, pos]);

  const tilePoints = useMemo(() => {
    if (mode !== 'tiled') return [];
    return computeTilePositions(bounds, itemSize, item.tileSpacing);
  }, [mode, bounds.left, bounds.top, bounds.width, bounds.height, itemSize.width, itemSize.height, item.tileSpacing]);

  if (mode === 'tiled') {
    return (
      <>
        {tilePoints.map((pt, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: pt.x,
              top: pt.y,
              opacity,
              transform: [{ rotate: `${rotation}deg` }],
            }}
          >
            {renderWatermarkBody(item)}
          </View>
        ))}
      </>
    );
  }

  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(ev) => {
        if (item.type !== 'text') return;
        const { width, height } = ev.nativeEvent.layout;
        if (Math.abs(width - measured.width) > 2 || Math.abs(height - measured.height) > 2) {
          setMeasured({ width, height });
        }
      }}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        opacity,
        transform: [
          { translateX: pos.x },
          { translateY: pos.y },
          { rotate: `${rotation}deg` },
        ],
      }}
    >
      {renderWatermarkBody(item)}
    </Animated.View>
  );
}

export function WatermarkLayer({
  watermarks,
  legacyWatermark,
  width,
  height,
  insets,
  hasControls,
}: {
  watermarks?: WatermarkConfig[];
  legacyWatermark?: React.ReactNode;
  width: number;
  height: number;
  insets?: Insets;
  hasControls: boolean;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);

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

  if ((!watermarks || !watermarks.length) && !legacyWatermark) return null;
  if (width <= 0 || height <= 0) return null;

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={StyleSheet.absoluteFill}
    >
      {legacyWatermark ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {legacyWatermark}
        </View>
      ) : null}
      {watermarks?.map((item, idx) => {
        const bounds = computeSafeBounds(
          width,
          height,
          insets,
          hasControls,
          item.safeArea !== false
        );
        return (
          <SingleWatermark
            key={item.id ?? `${item.type}-${idx}`}
            item={item}
            bounds={bounds}
            reduceMotion={reduceMotion}
          />
        );
      })}
    </View>
  );
}
