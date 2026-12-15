import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Text } from 'react-native';
import { motionNow, timelineMotion } from '../motion';
import { clock } from '../playback';

export function useTimeline(position: number, duration: number, speed: number,
  interval: number, dragging: boolean, buffered: number) {
  const [played] = useState(() => new Animated.Value(0));
  const [loaded] = useState(() => new Animated.Value(0));
  const previous = useRef<{position: number; duration: number; at: number; speed: number} | undefined>(undefined);
  useLayoutEffect(() => {
    // While scrubbing the responder owns the value directly. React's slower
    // label and thumbnail renders must never pull the thumb back.
    if (dragging) {
      previous.current = undefined;
      return;
    }
    const now = motionNow();
    const last = previous.current;
    const {from, to, ms} = timelineMotion(position, duration, speed, interval);
    const expected = last ? last.position + (now - last.at) * last.speed / 1000 : position;
    previous.current = {position, duration, speed, at: now};
    // Continue from the currently displayed pixel on ordinary samples.
    // Reset the anchor on discontinuities, paused frames and direct manipulation.
    if (!last || last.duration !== duration || !last.speed || !ms ||
        position < last.position || Math.abs(position - expected) > 0.35) {
      played.setValue(from);
    }
    if (ms) {
      const animation = Animated.timing(played, {
        toValue: to, duration: ms, easing: Easing.linear, useNativeDriver: true,
        isInteraction: false,
      });
      animation.start();
      return () => animation.stop();
    }
  }, [played, position, duration, speed, interval, dragging]);
  useLayoutEffect(() => {
    const fraction = duration > 0 ? Math.min(1, Math.max(0, buffered / duration)) : 0;
    if (!fraction || dragging) {
      loaded.setValue(fraction);
      return;
    }
    const animation = Animated.timing(loaded, {
      toValue: fraction, duration: 180, easing: Easing.out(Easing.quad),
      useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [buffered, duration, dragging, loaded]);
  return {played, loaded};
}

// Update the timestamp at second boundaries without re-rendering the player.
export function PlaybackClock({position, speed, duration, interval}: {
  position: number; speed: number; duration: number; interval: number;
}) {
  const [seconds, setSeconds] = useState(position);
  useEffect(() => {
    if (!speed || !duration) return;
    const start = motionNow();
    const limit = timelineMotion(position, duration, speed, interval).ms;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const elapsed = motionNow() - start;
      const value = Math.min(duration, position + Math.min(elapsed, limit) * speed / 1000);
      setSeconds(Math.floor(value));
      if (elapsed >= limit) return;
      timer = setTimeout(tick, Math.max(16, Math.ceil((Math.floor(value) + 1 - value) * 1000 / speed)));
    }
    tick();
    return () => clearTimeout(timer);
  }, [position, speed, duration, interval]);
  return <Text>{clock(speed ? seconds : position)}</Text>;
}
