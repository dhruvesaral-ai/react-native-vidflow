import React, { useState } from 'react';
import { ActivityIndicator, I18nManager, Image, Text, View } from 'react-native';
import { palette, type PlayerTheme } from '../appearance';
import { clock, type Chapter } from '../playback';
import type { ResolvedThumbnail, ThumbnailsConfig } from '../types/phase6';
import type { Insets } from '../watermark';

export function clampPreviewLeft(
  pointerX: number,
  previewWidth: number,
  containerWidth: number,
  insets?: Insets
): number {
  const minLeft = 8 + (insets?.left || 0);
  const maxLeft = Math.max(minLeft, containerWidth - previewWidth - 8 - (insets?.right || 0));
  return Math.max(minLeft, Math.min(maxLeft, pointerX - previewWidth / 2));
}

export function ThumbnailPreview({
  config,
  time,
  pointerX,
  containerWidth,
  bottomOffset,
  insets,
  thumbnail,
  loading,
  chapter,
  theme,
}: {
  config?: ThumbnailsConfig;
  time: number;
  pointerX: number;
  containerWidth: number;
  bottomOffset: number;
  insets?: Insets;
  thumbnail: ResolvedThumbnail | null;
  loading: boolean;
  chapter?: Chapter;
  theme?: Partial<PlayerTheme>;
}) {
  const t = { ...palette, ...theme };
  const width = config?.width ?? 160;
  const height = config?.height ?? 90;
  const borderRadius = config?.borderRadius ?? 8;
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);

  const effectiveX = I18nManager.isRTL ? containerWidth - pointerX : pointerX;
  const left = clampPreviewLeft(effectiveX, width, containerWidth, insets);
  const formattedTime = config?.formatTime ? config.formatTime(time) : clock(time);

  if (config?.renderThumbnail) {
    return (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left,
          bottom: bottomOffset,
        }}
      >
        {config.renderThumbnail({ time, thumbnail, loading, chapter })}
      </View>
    );
  }

  const sprite = thumbnail?.sprite;
  const showImage = !!thumbnail?.uri && !failed;
  const scaleX = sprite ? width / sprite.width : 1;
  const scaleY = sprite ? height / sprite.height : 1;

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        bottom: bottomOffset,
        width: showImage || loading ? width : undefined,
        alignItems: 'center',
        gap: 4,
      }}
    >
      {(showImage || loading) && (
        <View
          style={{
            width,
            height,
            borderRadius,
            overflow: 'hidden',
            backgroundColor: t.panel,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.2)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {showImage &&
            (sprite ? (
              <View style={{ width, height, overflow: 'hidden' }}>
                <Image
                  source={{ uri: thumbnail.uri }}
                  onLoad={(e) => {
                    const src = e.nativeEvent.source;
                    if (src?.width > 0 && src?.height > 0) {
                      setImageSize({ width: src.width, height: src.height });
                    }
                  }}
                  onError={() => setFailed(true)}
                  style={{
                    position: 'absolute',
                    left: -sprite.x * scaleX,
                    top: -sprite.y * scaleY,
                    width: (imageSize?.width ?? sprite.x + sprite.width) * scaleX,
                    height: (imageSize?.height ?? sprite.y + sprite.height) * scaleY,
                  }}
                />
              </View>
            ) : (
              <Image
                source={{ uri: thumbnail.uri }}
                resizeMode="cover"
                onError={() => setFailed(true)}
                style={{ width, height }}
              />
            ))}
          {loading && !showImage && <ActivityIndicator size="small" color={t.accent} />}
        </View>
      )}
      <View
        style={{
          backgroundColor: t.chip,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 8,
          alignItems: 'center',
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily,
            fontSize: 13,
            fontWeight: '600',
            color: t.text,
            fontVariant: ['tabular-nums'],
          }}
        >
          {formattedTime}
        </Text>
        {!!chapter?.title && (
          <Text
            numberOfLines={1}
            style={{
              fontFamily: t.fontFamily,
              fontSize: 11,
              color: t.secondary,
              maxWidth: width,
            }}
          >
            {chapter.title}
          </Text>
        )}
      </View>
    </View>
  );
}
