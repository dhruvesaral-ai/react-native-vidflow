import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  GestureResponderEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Icon, IconName, IconRenderer, palette, PlayerTheme, Shade } from './appearance';
import {
  chaptersFor,
  clamp,
  clock,
  Chapter,
  Options,
  Playback,
  resolutions,
  speeds,
} from './playback';
import type { useVidFlowPlayer } from './index';

export type Panel =
  | 'settings'
  | 'speed'
  | 'quality'
  | 'audio'
  | 'subtitles'
  | 'fit'
  | 'gestures'
  | 'chapters';
export type Feedback = {
  kind: 'volume' | 'brightness' | 'forward' | 'rewind' | 'fit';
  label: string;
  value?: number;
};
export type ControlConfig = {
  title?: string;
  theme?: Partial<PlayerTheme>;
  renderIcon?: IconRenderer;
  chapters?: Chapter[];
  fullscreen?: boolean;
  onFullscreenChange?: (full: boolean) => void;
  onBack?: () => void;
  onPictureInPicture?: () => void;
  insets?: Partial<{ top: number; left: number; right: number; bottom: number }>;
  watermark?: React.ReactNode;
  hiddenControls?: IconName[];
  autoHideMs?: number;
};
type Props = ControlConfig & {
  player: ReturnType<typeof useVidFlowPlayer>;
  event: Playback;
  width: number;
  height: number;
  options: Options;
  update: (patch: Partial<Options>) => void;
  retry: () => void;
  preview?: {
    panel?: Panel;
    feedback?: Feedback;
    locked?: boolean;
    hidden?: boolean;
    seek?: number;
  };
};
const titles: Record<Panel, string> = {
  settings: 'Settings',
  speed: 'Playback speed',
  quality: 'Video quality',
  audio: 'Audio tracks',
  subtitles: 'Subtitles',
  fit: 'Aspect ratio',
  gestures: 'Gestures',
  chapters: 'Chapters',
};
const fill = StyleSheet.absoluteFillObject;
const row = { flexDirection: 'row', alignItems: 'center' } as const;
const center = { alignItems: 'center', justifyContent: 'center' } as const;
const distance = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
};
function Tap({
  label,
  onPress,
  children,
  t,
  selected,
  width = 44,
  style,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  t: PlayerTheme;
  selected?: boolean;
  width?: number;
  style?: object;
}) {
  const [focus, set] = useState(false);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
      onPress={onPress}
      style={({ pressed }) => [
        center,
        {
          minWidth: width,
          minHeight: 44,
          borderRadius: 12,
          backgroundColor: pressed ? t.press : t.clear,
          borderColor: focus ? t.accent : t.clear,
          borderWidth: 2,
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Overlay(p: Props) {
  const {
    event: e,
    player,
    options: o,
    update,
    width: w,
    height: h,
    preview,
    fullscreen: full = false,
  } = p;
  const t = { ...palette, ...p.theme };
  const wide = w >= 580 && w > h,
    small = h < 300,
    inset = full ? p.insets : undefined;
  const font = { fontFamily: t.fontFamily, fontSize: t.fontSize, color: t.text };
  const [visible, show] = useState(!preview?.hidden);
  const [locked, lock] = useState(!!preview?.locked);
  const [panel, open] = useState<Panel | undefined>(preview?.panel);
  const [feedback, setFeedback] = useState<Feedback | undefined>(preview?.feedback);
  const [seek, setSeek] = useState<number | undefined>(preview?.seek);
  const [gestures, enable] = useState(true);
  const [reduce, motion] = useState(true);
  const [reading, reader] = useState(false);
  const [activity, wake] = useState(0);
  const [rail, setRail] = useState(w - 32);
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const flash = useRef(new Animated.Value(1)).current;
  const timers = useRef({ tap: 0, hud: 0 }).current;
  const touch = useRef({
    x: 0,
    y: 0,
    initial: 0,
    side: 'volume' as 'brightness' | 'volume',
    dist: 0,
    moved: false,
    last: 0,
    left: false,
  }).current;
  const duration = e.duration || 0,
    position = seek ?? e.position;
  const finished = e.state === 'ended',
    error = e.state === 'error',
    busy = e.state === 'buffering' || e.state === 'loading';
  const chapters = chaptersFor(p.chapters || [], duration);
  const current = chapters.filter((c) => c.time <= position).pop();
  const heights = resolutions(e.tracks?.heights || []);
  const audio = e.tracks?.audio || [],
    subs = e.tracks?.subtitles || [];
  const ready = visible && !locked && !panel && !feedback;
  const reset = () => wake((v) => v + 1);
  const go = (at: number) => {
    player.seekTo(clamp(at, duration));
    reset();
  };
  const toggle = () => {
    if (finished) {
      go(0);
      player.play();
    } else if (player.paused) player.play();
    else player.pause();
    reset();
  };
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (live) motion(v);
    });
    AccessibilityInfo.isScreenReaderEnabled().then((v) => {
      if (live) reader(v);
    });
    const screen = AccessibilityInfo.addEventListener('screenReaderChanged', reader);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', motion);
    return () => {
      live = false;
      screen.remove();
      sub.remove();
      clearTimeout(timers.tap);
      clearTimeout(timers.hud);
    };
  }, []);
  useEffect(() => {
    if (
      reading ||
      preview ||
      panel ||
      !visible ||
      seek !== undefined ||
      (!locked && (player.paused || busy || error || finished))
    )
      return;
    const id = setTimeout(() => show(false), locked ? 1800 : p.autoHideMs ?? 3500);
    return () => clearTimeout(id);
  }, [
    activity,
    visible,
    player.paused,
    busy,
    error,
    finished,
    locked,
    panel,
    seek,
    p.autoHideMs,
    preview,
    reading,
  ]);
  useEffect(() => {
    if ((finished || error || player.paused) && !locked) show(true);
  }, [finished, error, player.paused, locked]);
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: reduce ? 0 : 170,
      useNativeDriver: true,
    }).start();
  }, [visible, reduce, opacity]);
  function hint(info: Feedback) {
    setFeedback(info);
    clearTimeout(timers.hud);
    flash.stopAnimation();
    flash.setValue(1);
    timers.hud = setTimeout(
      () =>
        Animated.timing(flash, {
          toValue: 0,
          duration: reduce ? 0 : 170,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setFeedback(undefined);
        }),
      850
    );
  }
  function begin(ev: GestureResponderEvent) {
    const a = ev.nativeEvent;
    touch.x = a.locationX;
    touch.y = a.locationY;
    touch.side = touch.x < w / 2 ? 'brightness' : 'volume';
    touch.initial = o[touch.side];
    touch.dist = distance(ev);
    touch.moved = false;
    reset();
  }
  function move(ev: GestureResponderEvent) {
    const d = distance(ev),
      dy = touch.y - ev.nativeEvent.locationY;
    if (!gestures || locked) return;
    if (d) {
      clearTimeout(timers.tap);
      touch.moved = true;
      if (!touch.dist) touch.dist = d;
      if (Math.abs(d - touch.dist) > 24) {
        const fit = d > touch.dist ? 'fill' : 'fit';
        update({ fit });
        hint({ kind: 'fit', label: fit === 'fit' ? 'Fit' : 'Fill' });
        touch.dist = d;
      }
    } else if (!touch.dist && Math.abs(dy) > 8) {
      touch.moved = true;
      clearTimeout(timers.tap);
      const value = clamp(touch.initial + dy / (h * 0.72));
      update({ [touch.side]: value });
      hint({ kind: touch.side, label: Math.round(value * 100) + '%', value });
    }
  }
  function end() {
    if (locked) {
      show(true);
      reset();
      return;
    }
    if (touch.moved) return;
    const now = Date.now(),
      left = touch.x < w / 2;
    if (gestures && duration > 0 && now - touch.last < 300 && touch.left === left) {
      clearTimeout(timers.tap);
      touch.last = 0;
      go(e.position + (left ? -10 : 10));
      hint({ kind: left ? 'rewind' : 'forward', label: '10 s' });
    } else {
      touch.last = now;
      touch.left = left;
      clearTimeout(timers.tap);
      timers.tap = setTimeout(() => show((v) => !v), gestures ? 300 : 0);
    }
  }
  const icon = (name: IconName, size = 22, color = t.text) => (
    <Icon {...{ name, size, color, t }} render={p.renderIcon} />
  );
  const btn = (name: IconName, label: string, action: () => void, size = 22, caption?: string) =>
    p.hiddenControls?.includes(name) ? null : (
      <Tap
        t={t}
        label={label}
        onPress={() => {
          reset();
          action();
        }}
      >
        {caption ? (
          <Text style={[font, { fontSize: 14, fontWeight: '600', paddingHorizontal: 5 }]}>
            {caption}
          </Text>
        ) : (
          icon(name, size)
        )}
      </Tap>
    );
  const setting = (name: Panel) => {
    clearTimeout(timers.tap);
    open(name);
    reset();
  };
  const close = () => {
    open(undefined);
    show(true);
    reset();
  };
  const speed = player.speed + '×',
    quality = o.quality ? o.quality + 'p' : 'Auto';
  const actions: Panel[] = [
    'speed',
    'quality',
    'audio',
    'subtitles',
    'fit',
    'gestures',
    ...(chapters.length ? ['chapters' as const] : []),
  ];
  const detail: Record<Panel, string> = {
    settings: '',
    speed,
    quality,
    audio: audio.find((a) => a.id === o.audio)?.label || 'Default',
    subtitles: subs.find((a) => a.id === o.subtitles)?.label || 'Off',
    fit: o.fit === 'fit' ? 'Fit' : 'Fill',
    gestures: gestures ? 'On' : 'Off',
    chapters: current?.title || '',
  };
  type Item = { label: string; selected?: boolean; action: () => void; name?: Panel };
  function choices(): Item[] {
    switch (panel) {
      case 'speed':
        return speeds.map((rate) => ({
          label: rate + '×',
          selected: player.speed === rate,
          action: () => player.setSpeed(rate),
        }));
      case 'quality':
        return [0, ...heights].map((q) => ({
          label: q
            ? q + 'p' + (q === 1080 ? ' Full HD' : q === 720 ? ' HD' : '')
            : 'Auto (Recommended)',
          selected: o.quality === q,
          action: () => update({ quality: q }),
        }));
      case 'audio':
      case 'subtitles': {
        const k = panel;
        return (
          k === 'audio'
            ? [{ id: 'auto', label: 'Default' }, ...audio]
            : [{ id: 'off', label: 'Off' }, ...subs]
        ).map((a) => ({
          label: a.label,
          selected: o[k] === a.id,
          action: () => update({ [k]: a.id }),
        }));
      }
      case 'fit':
        return ['fit', 'fill'].map((v) => ({
          label: v === 'fit' ? 'Fit' : 'Fill',
          selected: o.fit === v,
          action: () => update({ fit: v }),
        }));
      case 'gestures':
        return [true, false].map((v) => ({
          label: v ? 'Enabled' : 'Disabled',
          selected: gestures === v,
          action: () => enable(v),
        }));
      case 'chapters':
        return chapters.map((c) => ({
          label: clock(c.time) + '   ' + c.title,
          selected: c === current,
          action: () => go(c.time),
        }));
      default:
        return actions
          .filter((name) => !p.hiddenControls?.includes(name))
          .map((name) => ({ name, label: titles[name], action: () => setting(name) }));
    }
  }
  const sheet = panel ? (
    <View
      style={[
        fill,
        {
          backgroundColor: t.veil,
          justifyContent: wide ? 'center' : 'flex-end',
          alignItems: wide ? 'flex-end' : 'stretch',
        },
      ]}
      accessibilityViewIsModal
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close settings"
        onPress={close}
        style={fill}
      />
      <View
        style={{
          backgroundColor: t.panel,
          width: wide ? 312 : '100%',
          maxHeight: wide ? '96%' : '82%',
          marginRight: wide ? Math.max(16, inset?.right || 0) : 0,
          paddingHorizontal: 12,
          paddingTop: 6,
          paddingBottom: wide ? 10 : Math.max(18, p.insets?.bottom || 0),
          borderTopLeftRadius: t.radius,
          borderTopRightRadius: t.radius,
          borderBottomLeftRadius: wide ? t.radius : 0,
          borderBottomRightRadius: wide ? t.radius : 0,
        }}
      >
        <View style={row}>
          {panel !== 'settings' && btn('back', 'All settings', () => setting('settings'))}
          <Text
            style={[
              font,
              {
                fontWeight: '700',
                fontSize: t.fontSize + 2,
                flex: 1,
                marginLeft: panel === 'settings' ? 14 : 0,
              },
            ]}
          >
            {titles[panel]}
          </Text>
          <Tap t={t} label="Close" onPress={close}>
            {icon('close')}
          </Tap>
        </View>
        <ScrollView
          contentContainerStyle={
            wide && panel === 'speed' ? { flexDirection: 'row', flexWrap: 'wrap' } : undefined
          }
          style={{ flexShrink: 1 }}
          key={panel}
          showsVerticalScrollIndicator
        >
          {choices().map((item, i) => (
            <Tap
              key={i}
              t={t}
              selected={item.selected}
              label={item.label}
              style={{
                width: wide && panel === 'speed' ? '50%' : '100%',
                alignItems: 'stretch',
                minHeight: wide ? 44 : 50,
                paddingHorizontal: 12,
              }}
              onPress={() => {
                item.action();
                if (!item.name) close();
              }}
            >
              <View style={[row, { gap: 12 }]}>
                {item.name && icon(item.name, 21)}
                <Text
                  numberOfLines={1}
                  style={[
                    font,
                    {
                      flex: 1,
                      color: item.selected ? t.accent : t.text,
                      fontWeight: item.selected ? '700' : '400',
                    },
                  ]}
                >
                  {item.label}
                </Text>
                {item.name ? (
                  <>
                    <Text
                      numberOfLines={1}
                      style={[font, { fontSize: 13, color: t.secondary, maxWidth: '34%' }]}
                    >
                      {detail[item.name]}
                    </Text>
                    {icon('next', 15, t.secondary)}
                  </>
                ) : item.selected ? (
                  icon('check', 20, t.accent)
                ) : null}
              </View>
            </Tap>
          ))}
        </ScrollView>
      </View>
    </View>
  ) : null;
  const pad = wide ? 24 : 10;
  const seekAt = (ev: GestureResponderEvent) =>
    clamp(ev.nativeEvent.locationX / Math.max(rail, 1)) * duration;
  const timeStyle = {
    ...font,
    fontSize: small ? 12 : 14,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  };
  const progress = duration > 0 ? clamp(position / duration) : 0;
  const centerSize = small ? 52 : 72;
  function skip(left: boolean) {
    const name = left ? 'rewind' : 'forward';
    return !p.hiddenControls?.includes(name) && duration > 0 ? (
      <Tap
        label={left ? 'Rewind 10 seconds' : 'Forward 10 seconds'}
        onPress={() => go(position + (left ? -10 : 10))}
        t={t}
        width={52}
      >
        {icon(name, small ? 29 : 35)}
        <Text
          style={[
            font,
            { position: 'absolute', fontWeight: '700', fontSize: small ? 11 : 13, marginTop: 3 },
          ]}
        >
          10
        </Text>
      </Tap>
    ) : null;
  }
  const fullButton =
    p.onFullscreenChange &&
    btn(
      full ? 'shrink' : 'expand',
      full ? 'Exit fullscreen' : 'Enter fullscreen',
      () => p.onFullscreenChange?.(!full),
      24
    );
  const back = full && p.onFullscreenChange ? () => p.onFullscreenChange?.(false) : p.onBack;
  const network = /NETWORK|CONNECTION|OFFLINE_NETWORK/.test(e.error);
  return (
    <View style={fill} pointerEvents="box-none">
      <View
        style={fill}
        accessible
        accessibilityLabel={locked ? 'Reveal unlock button' : 'Toggle controls'}
        accessibilityRole="button"
        onAccessibilityTap={() => show((v) => !v)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={begin}
        onResponderMove={move}
        onResponderRelease={end}
        onResponderTerminationRequest={() => !locked && !touch.moved}
        onResponderTerminate={() => {
          touch.moved = true;
        }}
      />
      {error && <View pointerEvents="none" style={[fill, { backgroundColor: t.chip }]} />}
      {!!p.watermark && (
        <View style={fill} pointerEvents="none">
          {p.watermark}
        </View>
      )}
      {!panel && !locked && !feedback && (
        <Animated.View
          pointerEvents={ready ? 'box-none' : 'none'}
          accessibilityElementsHidden={!ready}
          importantForAccessibility={ready ? 'auto' : 'no-hide-descendants'}
          style={[fill, { opacity }]}
        >
          <View pointerEvents="none" style={fill}>
            <Shade t={t} />
          </View>
          <View
            pointerEvents="box-none"
            style={[
              fill,
              {
                left: pad + (inset?.left || 0),
                right: pad + (inset?.right || 0),
                top: (inset?.top || 0) + (small ? 1 : 10),
                bottom: (inset?.bottom || 0) + (small ? 0 : 8),
                justifyContent: 'space-between',
              },
            ]}
          >
            <View pointerEvents="box-none" style={row}>
              {back && btn('back', 'Back', back, 24)}
              <Text
                pointerEvents="none"
                numberOfLines={1}
                style={[
                  font,
                  {
                    flex: 1,
                    minWidth: 0,
                    fontSize: small ? 14 : 17,
                    fontWeight: '600',
                    marginHorizontal: 6,
                  },
                ]}
              >
                {p.title}
              </Text>
              {p.onPictureInPicture &&
                w >= 350 &&
                btn('pip', 'Picture in picture', p.onPictureInPicture)}
              {btn('lock', 'Lock screen', () => {
                lock(true);
                show(false);
              })}
              {btn('settings', 'Settings', () => setting('settings'))}
            </View>
            {!error && (
              <View pointerEvents="box-none">
                <View
                  style={[row, { justifyContent: 'space-between', paddingHorizontal: 6 }]}
                  pointerEvents="box-none"
                >
                  <Text style={timeStyle}>
                    {clock(position)}
                    <Text style={{ color: t.secondary }}> / {clock(duration)}</Text>
                  </Text>
                  {!!current && wide && (
                    <Tap
                      t={t}
                      label="Chapters"
                      onPress={() => setting('chapters')}
                      style={{ flexShrink: 1, marginLeft: 6 }}
                    >
                      <Text style={[font, { fontSize: 13 }]} numberOfLines={1}>
                        {current.title}
                      </Text>
                    </Tap>
                  )}
                  {!wide && (
                    <View style={row}>
                      {w >= 315 &&
                        btn('speed', 'Playback speed', () => setting('speed'), 22, speed)}
                      {w >= 350 &&
                        btn('quality', 'Video quality', () => setting('quality'), 22, quality)}
                      {fullButton}
                    </View>
                  )}
                </View>
                <View
                  onLayout={(ev) => setRail(ev.nativeEvent.layout.width)}
                  style={{
                    height: 44,
                    marginTop: small ? -10 : -6,
                    marginHorizontal: 8,
                    justifyContent: 'center',
                  }}
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel="Seek"
                  accessibilityValue={{
                    min: 0,
                    max: duration,
                    now: clamp(position, duration),
                    text: clock(position),
                  }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={(a) =>
                    go(position + (a.nativeEvent.actionName === 'increment' ? 10 : -10))
                  }
                  onStartShouldSetResponder={() => duration > 0}
                  onResponderGrant={(ev) => setSeek(seekAt(ev))}
                  onResponderMove={(ev) => setSeek(seekAt(ev))}
                  onResponderRelease={(ev) => {
                    go(seekAt(ev));
                    setSeek(undefined);
                  }}
                  onResponderTerminate={() => setSeek(undefined)}
                >
                  <View
                    style={{ height: 4, borderRadius: 3, backgroundColor: t.track }}
                    pointerEvents="none"
                  >
                    <View
                      style={[
                        fill,
                        {
                          width: ((duration > 0 ? clamp((e.buffered || 0) / duration) * 100 : 0) +
                            '%') as any,
                          backgroundColor: t.buffer,
                          borderRadius: 3,
                        },
                      ]}
                    />
                    <View
                      style={[
                        fill,
                        {
                          width: (progress * 100 + '%') as any,
                          backgroundColor: t.accent,
                          borderRadius: 3,
                        },
                      ]}
                    />
                    {chapters
                      .filter((c) => c.time > 0)
                      .map((c) => (
                        <View
                          key={c.time}
                          style={{
                            position: 'absolute',
                            left: ((100 * c.time) / duration + '%') as any,
                            width: 3,
                            height: 4,
                            backgroundColor: t.background,
                          }}
                        />
                      ))}
                    <View
                      style={{
                        position: 'absolute',
                        left: (progress * 100 + '%') as any,
                        top: -4,
                        marginLeft: -6,
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: t.accent,
                      }}
                    />
                  </View>
                </View>
                {wide && (
                  <View style={[row, { justifyContent: 'space-between' }]}>
                    <View style={row}>
                      {!p.hiddenControls?.includes('speed') && (
                        <Tap
                          t={t}
                          label="Playback speed"
                          onPress={() => setting('speed')}
                          style={{ ...row, gap: 7, paddingHorizontal: 8 }}
                        >
                          {icon('speed')}
                          <Text style={font}>{speed}</Text>
                        </Tap>
                      )}
                      {btn('quality', 'Video quality', () => setting('quality'), 22, quality)}
                      {btn('audio', 'Audio tracks', () => setting('audio'))}
                      {btn('subtitles', 'Subtitles', () => setting('subtitles'))}
                    </View>
                    <View style={row}>
                      {btn('fit', 'Aspect ratio', () => setting('fit'))}
                      {fullButton}
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
          {seek === undefined && !busy && !error && (
            <View
              style={[fill, center, { bottom: small ? 30 : wide ? 52 : 10 }]}
              pointerEvents="box-none"
            >
              <View pointerEvents="box-none" style={[row, { gap: wide ? 66 : w < 320 ? 12 : 32 }]}>
                {!finished && skip(true)}
                <Tap
                  label={finished ? 'Replay' : player.paused ? 'Play' : 'Pause'}
                  t={t}
                  onPress={toggle}
                  width={centerSize}
                  style={{
                    height: centerSize,
                    borderRadius: centerSize / 2,
                    backgroundColor: t.veil,
                  }}
                >
                  {icon(finished ? 'replay' : player.paused ? 'play' : 'pause', small ? 32 : 44)}
                </Tap>
                {!finished && skip(false)}
              </View>
            </View>
          )}
        </Animated.View>
      )}
      {!panel && !locked && busy && (
        <View pointerEvents="none" style={[fill, center]}>
          <ActivityIndicator size="large" color={t.accent} />
        </View>
      )}
      {!panel && !locked && error && (
        <View style={[fill, center, { top: 44 + (inset?.top || 0), gap: 6 }]}>
          {icon(network ? 'network' : 'replay', 26)}
          <Text style={[font, { fontWeight: '600' }]}>
            {network ? 'Connection lost' : 'Couldn’t play video'}
          </Text>
          <Tap
            t={t}
            label="Retry"
            onPress={p.retry}
            style={{ paddingHorizontal: 22, backgroundColor: t.accent, borderRadius: 22 }}
          >
            <Text style={[font, { fontWeight: '700' }]}>Retry</Text>
          </Tap>
        </View>
      )}
      {locked && visible && (
        <View pointerEvents="box-none" style={[fill, center]}>
          <Tap
            label="Unlock screen"
            t={t}
            onPress={() => {
              lock(false);
              show(true);
              reset();
            }}
            style={{ backgroundColor: t.chip, width: 52, height: 52, borderRadius: 26 }}
          >
            {icon('unlock', 24)}
          </Tap>
        </View>
      )}
      {feedback && !locked && (
        <Animated.View
          pointerEvents="none"
          style={[
            fill,
            center,
            {
              opacity: flash,
              alignItems:
                feedback.kind === 'fit'
                  ? 'center'
                  : feedback.kind === 'volume' || feedback.kind === 'forward'
                  ? 'flex-end'
                  : 'flex-start',
              paddingHorizontal: feedback.value === undefined ? w * 0.12 : 22,
            },
          ]}
        >
          <View
            style={[
              center,
              { gap: 8, padding: 10, borderRadius: t.radius, backgroundColor: t.chip },
            ]}
          >
            {icon(feedback.kind, 22)}
            {feedback.value !== undefined && (
              <View
                style={{
                  height: small ? 68 : 114,
                  width: 5,
                  borderRadius: 3,
                  justifyContent: 'flex-end',
                  backgroundColor: t.track,
                }}
              >
                <View
                  style={{
                    height: (feedback.value * 100 + '%') as any,
                    backgroundColor: t.text,
                    borderRadius: 3,
                  }}
                />
              </View>
            )}
            <Text style={[timeStyle, { fontSize: 12 }]}>{feedback.label}</Text>
          </View>
        </Animated.View>
      )}
      {seek !== undefined && (
        <View pointerEvents="none" style={[fill, center]}>
          <View
            style={[
              center,
              { backgroundColor: t.chip, padding: 14, borderRadius: t.radius, gap: 5 },
            ]}
          >
            <Text style={[timeStyle, { fontWeight: '600', fontSize: 20 }]}>{clock(seek)}</Text>
            {!!current && <Text style={font}>{current.title}</Text>}
          </View>
        </View>
      )}
      {sheet &&
        (preview ? (
          sheet
        ) : (
          <Modal
            visible
            transparent
            animationType={reduce ? 'none' : 'fade'}
            supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
            onRequestClose={close}
            statusBarTranslucent
          >
            {sheet}
          </Modal>
        ))}
    </View>
  );
}
