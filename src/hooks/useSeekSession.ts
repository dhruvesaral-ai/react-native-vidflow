import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { expireSeek, nextSeek, reconcileSeek, type SeekSample } from '../playback/SeekSession';

let sequence = 0;
// A controller may outlive its native view. Do not replay its last command
// after navigation. An explicit seek before first mount is still delivered.
const delivered = new WeakMap<(seconds: number) => void, string>();

export function useSeekSession(config: string, revision: number, raw: string, controller: (seconds: number) => void) {
  const source = useMemo(() => {
    const id = String(++sequence);
    return {id, configuration: JSON.stringify({...JSON.parse(config), sourceId: id})};
  }, [config, revision]);
  const [previous, setSession] = useState(() => {
    const initial = nextSeek(undefined, source.id, raw);
    return delivered.get(controller) === raw
      ? {...initial, request: '', pending: undefined}
      : initial;
  });
  const session = nextSeek(previous, source.id, raw);
  if (previous !== session) setSession(session);

  // Multiple Fabric events can arrive before React commits another render.
  const current = useRef(session);
  useLayoutEffect(() => {
    current.current = session;
    delivered.set(controller, raw);
  }, [session, controller, raw]);

  useLayoutEffect(() => {
    if (session.pending === undefined) return;
    // Native settles first at 12s. This fallback also covers a lost event.
    const timeout = setTimeout(() => {
      const next = expireSeek(current.current, session.request);
      current.current = next;
      setSession(next);
    }, 15000);
    return () => clearTimeout(timeout);
  }, [session.request, session.pending]);

  function accept(sample: SeekSample) {
    const next = reconcileSeek(current.current, sample);
    if (!next) return false;
    if (next !== current.current) {
      current.current = next;
      setSession(next);
    }
    return true;
  }
  return {source, session, accept};
}
