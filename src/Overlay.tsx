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
import { motionNow, verticalLevel } from './motion';
import { displayPosition, seekBounds, seekPosition } from './playback/SeekSession';
import { PlaybackClock, useTimeline } from './components/TimelineMotion';
import { LiveIndicator } from './components/LiveIndicator';
import { ThumbnailPreview } from './components/ThumbnailPreview';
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
import type {
  ExternalSubtitleTrack,
  LiveConfig,
  LiveState,
  LoopRange,
  PlayerSlotRenderers,
  ResolvedThumbnail,
  ThumbnailsConfig,
} from './types/phase6';
import type { useVidFlowPlayer } from './hooks/useVidFlowPlayer';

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
  seekSource?: string;
  pendingSeek?: number;
  brightnessLevel?: Animated.Value;
  progressIntervalMs?: number;
  update: (patch: Partial<Options>) => void;
  retry: () => void;
  onSeek?: (from: number, to: number) => void;
  onControlsVisibilityChange?: (visible: boolean) => void;
  thumbnails?: ThumbnailsConfig;
  scrubThumbnail?: ResolvedThumbnail | null;
  scrubLoading?: boolean;
  onScrubThumbnail?: (time: number) => void;
  loopRange?: LoopRange;
  loopCount?: number;
  live?: LiveState;
  liveConfig?: LiveConfig;
  onGoLive?: () => void;
  playlistControls?: {
    hasPrevious: boolean;
    hasNext: boolean;
    onPrevious: () => void;
    onNext: () => void;
    onOpenPlaylist: () => void;
  };
  castingButton?: {
    show: boolean;
    connected: boolean;
    onPress: () => void;
  };
  externalSubtitles?: ExternalSubtitleTrack[];
  selectedExternalSubtitleId?: string;
  onSelectExternalSubtitle?: (id: string) => void;
  slots?: PlayerSlotRenderers;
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
  const pending = p.pendingSeek;
  const drag = useRef<{start: number; end: number; width: number; origin: number} | null>(null);
  const [level] = useState(() => new Animated.Value(preview?.feedback?.value ?? 0));
  const [seekX, setSeekX] = useState<number>(0);
  const [gestures, enable] = useState(true);
  const [reduce, motion] = useState(true);
  const [reading, reader] = useState(false);
  const [activity, wake] = useState(0);
  const [rail, setRail] = useState(w - 32);
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const flash = useRef(new Animated.Value(1)).current;
  const timers = useRef<{
    tap?: ReturnType<typeof setTimeout>;
    hud?: ReturnType<typeof setTimeout>;
  }>({}).current;
  const touch = useRef({
    x: 0,
    y: 0,
    initial: 0,
    level: 0,
    adjusting: false,
    lastUpdate: 0,
    side: 'volume' as 'brightness' | 'volume',
    dist: 0,
    moved: false,
    last: 0,
    left: false,
  }).current;
  const bounds = seekBounds(e);
  const {start, end: duration} = drag.current ?? bounds;
  const span = duration - start;
  const position = displayPosition(e.position, seek, pending);
  const interval = p.progressIntervalMs ?? 1000;
  const running = visible && !panel && !locked && !feedback && !preview &&
    !player.paused && e.state === 'playing' && seek === undefined && pending === undefined;
  const rate = running ? player.speed : 0;
  const {played, loaded} = useTimeline(clamp(position - start, span), span, rate, interval,
    seek !== undefined && !preview, Math.max(0, (e.buffered || 0) - start));
  const shifts = React.useMemo(() => {
    const pixels = (v: Animated.Value, start: number, end: number) =>
      v.interpolate({inputRange: [0, 1], outputRange: [start, end], extrapolate: 'clamp'});
    return {
      volume: pixels(level, small ? 68 : 114, 0),
      played: pixels(played, -rail, 0),
      thumb: pixels(played, 0, rail),
      loaded: pixels(loaded, -rail, 0),
    };
  }, [level, loaded, played, rail, small]);
  function cancelDrag() {
    if (!drag.current) return;
    drag.current = null;
    setSeek(undefined);
  }
  React.useLayoutEffect(cancelDrag, [p.seekSource, full, w, h]);
  React.useLayoutEffect(() => {
    if (e.state === 'error') cancelDrag();
  }, [e.state]);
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
    if (bounds.end <= bounds.start) return;
    const target = Math.max(bounds.start, clamp(at, bounds.end));
    p.onSeek?.(e.position, target);
    player.seekTo(target);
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
      if (timers.tap) clearTimeout(timers.tap);
      if (timers.hud) clearTimeout(timers.hud);
      flash.stopAnimation();
      opacity.stopAnimation();
    };
  }, []);
  useEffect(() => {
    if (
      reading ||
      preview ||
      panel ||
      !visible ||
      seek !== undefined || pending !== undefined ||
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
    pending,
    p.autoHideMs,
    preview,
    reading,
  ]);
  useEffect(() => {
    if ((finished || error || player.paused) && !locked) show(true);
  }, [finished, error, player.paused, locked]);
  useEffect(() => {
    p.onControlsVisibilityChange?.(visible && !panel && !locked && !feedback);
  }, [visible, panel, locked, feedback, p.onControlsVisibilityChange]);
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: reduce ? 0 : 170,
      useNativeDriver: true,
    }).start();
  }, [visible, reduce, opacity]);
  function hint(info: Feedback) {
    setFeedback(info);
    if (timers.hud) clearTimeout(timers.hud);
    if (!feedback || !touch.adjusting) {
      flash.stopAnimation();
      flash.setValue(1);
    }
    if (touch.adjusting) return;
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
    touch.lastUpdate = 0;
    touch.adjusting = false;
    touch.dist = distance(ev);
    touch.moved = false;
    reset();
  }
  function move(ev: GestureResponderEvent) {
    const d = distance(ev),
      dy = touch.y - ev.nativeEvent.locationY;
    if (!gestures || locked) return;
    if (d) {
      finishLevel();
      if (timers.tap) clearTimeout(timers.tap);
      touch.moved = true;
      if (!touch.dist) touch.dist = d;
      if (Math.abs(d - touch.dist) > 24) {
        const fit = d > touch.dist ? 'fill' : 'fit';
        update({ fit });
        hint({ kind: 'fit', label: fit === 'fit' ? 'Fit' : 'Fill' });
        touch.dist = d;
      }
    } else if (!touch.dist && (touch.adjusting || Math.abs(dy) > 8)) {
      touch.moved = true;
      if (timers.tap) clearTimeout(timers.tap);
      const value = verticalLevel(touch.initial, dy, h);
      const now = motionNow();
      if (!touch.adjusting) {
        flash.stopAnimation();
        flash.setValue(1);
      }
      touch.adjusting = true;
      touch.level = value;
      level.setValue(value);
      if (touch.side === 'brightness') p.brightnessLevel?.setValue(value);
      // Only the meter and dimmer need every touch sample.
      if (!touch.lastUpdate || now - touch.lastUpdate >= 32) {
        touch.lastUpdate = now;
        if (touch.side === 'volume') update({volume: value});
        hint({kind: touch.side, label: Math.round(value * 100) + '%', value});
      }
    }
  }
  function finishLevel() {
    if (!touch.adjusting) return;
    touch.adjusting = false;
    const value = touch.level;
    update({[touch.side]: value});
    hint({kind: touch.side, label: Math.round(value * 100) + '%', value});
  }
  function end() {
    finishLevel();
    if (locked) {
      show(true);
      reset();
      return;
    }
    if (touch.moved) return;
    const now = Date.now(),
      left = touch.x < w / 2;
    if (gestures && span > 0 && now - touch.last < 300 && touch.left === left) {
      if (timers.tap) clearTimeout(timers.tap);
      touch.last = 0;
      go(position + (left ? -10 : 10));
      hint({ kind: left ? 'rewind' : 'forward', label: '10 s' });
    } else {
      touch.last = now;
      touch.left = left;
      if (timers.tap) clearTimeout(timers.tap);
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
    if (timers.tap) clearTimeout(timers.tap);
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
        return [{ id: 'auto', label: 'Default' }, ...audio].map((a) => ({
          label: a.label,
          selected: o.audio === a.id,
          action: () => update({ audio: a.id }),
        }));
      case 'subtitles': {
        const ext = (p.externalSubtitles || []).map((t) => ({
          id: 'ext:' + t.id,
          label: t.title || t.language,
          selected: p.selectedExternalSubtitleId === t.id,
          action: () => {
            p.onSelectExternalSubtitle?.(t.id);
            update({ subtitles: 'off' });
          },
        }));
        const native = subs.map((a) => ({
          id: a.id,
          label: a.label,
          selected: !p.selectedExternalSubtitleId && o.subtitles === a.id,
          action: () => {
            p.onSelectExternalSubtitle?.('');
            update({ subtitles: a.id });
          },
        }));
        return [
          {
            label: 'Off',
            selected: !p.selectedExternalSubtitleId && o.subtitles === 'off',
            action: () => {
              p.onSelectExternalSubtitle?.('');
              update({ subtitles: 'off' });
            },
          },
          ...ext,
          ...native,
        ];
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
  function dragTime(ev: GestureResponderEvent) {
    const active = drag.current!;
    return seekPosition(ev.nativeEvent.pageX - active.origin, active.width, active);
  }
  const timeStyle = {
    ...font,
    fontSize: small ? 12 : 14,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  };
  const lastPreview = useRef(-Infinity);
  const lastLabel = useRef(-Infinity);
  const lastSecond = useRef(-1);
  function scrub(ev: GestureResponderEvent, initial = false) {
    if (initial) {
      drag.current = {...bounds, width: rail, origin: ev.nativeEvent.pageX - ev.nativeEvent.locationX};
      played.stopAnimation();
    }
    const active = drag.current;
    if (!active) return;
    const time = dragTime(ev);
    const x = clamp(ev.nativeEvent.pageX - active.origin, active.width);
    played.setValue(x / Math.max(1, active.width));
    const now = motionNow();
    // The thumb receives every sample. A plain label only needs new seconds.
    const second = Math.floor(time);
    if (initial || (p.thumbnails?.enabled ? now - lastLabel.current >= 16 : second !== lastSecond.current)) {
      lastSecond.current = second;
      lastLabel.current = now;
      setSeek(time);
      if (p.thumbnails?.enabled) setSeekX(pad + (inset?.left || 0) + 8 + x);
    }
    if (p.thumbnails?.enabled && (initial || now - lastPreview.current >= 80)) {
      lastPreview.current = now;
      p.onScrubThumbnail?.(time);
    }
  }
  const centerSize = small ? 52 : 72;
  function skip(left: boolean) {
    const name = left ? 'rewind' : 'forward';
    return !p.hiddenControls?.includes(name) && span > 0 ? (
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
          finishLevel();
          touch.moved = true;
        }}
      />
      {error && <View pointerEvents="none" style={[fill, { backgroundColor: t.chip }]} />}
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
              <LiveIndicator
                live={p.live}
                showIndicator={p.liveConfig?.showLiveIndicator !== false}
                showGoLive={p.liveConfig?.showGoLiveButton !== false}
                onGoLive={p.onGoLive}
                theme={p.theme}
              />
              {p.castingButton?.show &&
                btn(
                  'cast',
                  p.castingButton.connected ? 'Disconnect cast' : 'Cast',
                  p.castingButton.onPress
                )}
              {p.playlistControls &&
                btn('playlist', 'Playlist', p.playlistControls.onOpenPlaylist)}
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
                    <PlaybackClock position={position} speed={rate} duration={duration} interval={interval} />
                    <Text style={{ color: t.secondary }}> / {clock(duration)}</Text>
                    {p.loopCount && p.loopCount > 0 ? (
                      <Text style={{ color: t.accent }}>  ↻ {p.loopCount}</Text>
                    ) : null}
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
                    min: start,
                    max: duration,
                    now: Math.max(start, clamp(position, duration)),
                    text: clock(position),
                  }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={(a) =>
                    go(position + (a.nativeEvent.actionName === 'increment' ? 10 : -10))
                  }
                  onStartShouldSetResponder={() => span > 0 && rail > 0}
                  onResponderGrant={(ev) => scrub(ev, true)}
                  onResponderMove={(ev) => scrub(ev)}
                  onResponderTerminationRequest={() => false}
                  onResponderRelease={(ev) => {
                    if (!drag.current) return;
                    const target = dragTime(ev);
                    cancelDrag();
                    go(target);
                  }}
                  onResponderTerminate={cancelDrag}
                >
                  <View
                    style={{ height: 4, borderRadius: 3, backgroundColor: t.track }}
                    pointerEvents="none"
                  >
                    <View style={[fill, {overflow: 'hidden', borderRadius: 3}]}>
                      <Animated.View style={[fill, {
                        backgroundColor: t.buffer,
                        transform: [{translateX: shifts.loaded}],
                      }]} />
                      <Animated.View style={[fill, {
                        backgroundColor: t.accent,
                        transform: [{translateX: shifts.played}],
                      }]} />
                    </View>
                    {p.loopRange && duration > 0 && (
                      <>
                        <View
                          style={{
                            position: 'absolute',
                            top: -1,
                            height: 6,
                            borderRadius: 3,
                            left: ((clamp(p.loopRange.start, duration) / duration) * 100 + '%') as any,
                            width:
                              ((Math.max(0, clamp(p.loopRange.end, duration) - clamp(p.loopRange.start, duration)) /
                                duration) *
                                100 +
                                '%') as any,
                            backgroundColor: 'rgba(59, 130, 246, 0.5)',
                          }}
                        />
                        <View
                          style={{
                            position: 'absolute',
                            top: -3,
                            width: 3,
                            height: 10,
                            backgroundColor: '#FFFFFF',
                            left: ((clamp(p.loopRange.start, duration) / duration) * 100 + '%') as any,
                          }}
                        />
                        <View
                          style={{
                            position: 'absolute',
                            top: -3,
                            width: 3,
                            height: 10,
                            backgroundColor: '#FFFFFF',
                            left: ((clamp(p.loopRange.end, duration) / duration) * 100 + '%') as any,
                          }}
                        />
                      </>
                    )}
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
                    <Animated.View
                      style={{
                        position: 'absolute',
                        left: 0,
                        transform: [{translateX: shifts.thumb}],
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
              <View pointerEvents="box-none" style={[row, { gap: wide ? 44 : w < 320 ? 8 : 24 }]}>
                {p.playlistControls?.hasPrevious &&
                  btn('prevTrack', 'Previous video', p.playlistControls.onPrevious, small ? 22 : 26)}
                {!finished && skip(true)}
                {finished && p.slots?.renderReplay ? (
                  p.slots.renderReplay({ replay: toggle })
                ) : (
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
                )}
                {!finished && skip(false)}
                {p.playlistControls?.hasNext &&
                  btn('nextTrack', 'Next video', p.playlistControls.onNext, small ? 22 : 26)}
              </View>
            </View>
          )}
        </Animated.View>
      )}
      {!panel && !locked && busy && (
        <View pointerEvents="none" style={[fill, center]}>
          {e.state === 'loading' && p.slots?.renderLoading ? (
            p.slots.renderLoading()
          ) : e.state === 'buffering' && p.slots?.renderBuffering ? (
            p.slots.renderBuffering()
          ) : (
            <ActivityIndicator size="large" color={t.accent} />
          )}
        </View>
      )}
      {!panel && !locked && error && (
        p.slots?.renderError ? (
          <View style={[fill, center]}>{p.slots.renderError({ error: e.error, retry: p.retry })}</View>
        ) : (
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
        )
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
                  overflow: 'hidden',
                  backgroundColor: t.track,
                }}
              >
                <Animated.View
                  style={{
                    ...fill,
                    transform: [{translateY: shifts.volume}],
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
      {seek !== undefined &&
        (p.thumbnails?.enabled ? (
          <ThumbnailPreview
            config={p.thumbnails}
            time={seek}
            pointerX={seekX}
            containerWidth={w}
            bottomOffset={(inset?.bottom || 0) + (wide ? 96 : 64)}
            insets={inset}
            thumbnail={p.scrubThumbnail ?? null}
            loading={!!p.scrubLoading}
            chapter={current}
            theme={p.theme}
          />
        ) : (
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
        ))}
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
