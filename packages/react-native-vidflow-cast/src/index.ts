import type { CastMediaRequest, CastingAdapter } from '@dhruv_codess/react-native-vidflow';

export interface GoogleCastClientLike {
  loadMedia(options: {
    mediaInfo: {
      contentUrl: string;
      contentType?: string;
      metadata?: { title?: string };
    };
    startTime?: number;
    autoplay?: boolean;
  }): Promise<void>;
  play?(): Promise<void>;
  pause?(): Promise<void>;
  seek?(options: { position: number }): Promise<void>;
  getStreamPosition?(): Promise<number>;
}

export interface GoogleCastModuleLike {
  getSessionManager(): {
    getCurrentCastSession(): Promise<{
      client?: GoogleCastClientLike;
      getCastDevice?(): Promise<{ deviceId: string; friendlyName?: string }>;
    } | null>;
    endCurrentSession?(stopCasting: boolean): Promise<void>;
    onSessionStarting?(cb: () => void): { remove(): void };
    onSessionStarted?(cb: () => void): { remove(): void };
    onSessionEnded?(cb: () => void): { remove(): void };
    onSessionStartFailed?(cb: (err: unknown) => void): { remove(): void };
  };
  showCastDialog?(): Promise<void>;
}

/**
 * Creates a Chromecast CastingAdapter backed by `react-native-google-cast` (or a compatible client).
 * Core playback never requires Google Cast SDK dependencies when this adapter is unused.
 */
export function createGoogleCastAdapter(castModule?: GoogleCastModuleLike): CastingAdapter {
  const resolveModule = (): GoogleCastModuleLike | undefined => {
    if (castModule) return castModule;
    try {
      // Optional peer resolution at runtime; core does not bundle Google Cast SDK.
      const mod = require('react-native-google-cast');
      return (mod?.default ?? mod) as GoogleCastModuleLike;
    } catch {
      return undefined;
    }
  };

  return {
    kind: 'chromecast',
    async isAvailable() {
      return !!resolveModule();
    },
    async startCasting(request: CastMediaRequest) {
      const mod = resolveModule();
      if (!mod) {
        throw new Error('react-native-google-cast is not installed');
      }
      if (request.source.type === 'offline') {
        throw new Error('Offline downloads cannot be cast to Chromecast');
      }
      const manager = mod.getSessionManager();
      let session = await manager.getCurrentCastSession();
      if (!session && mod.showCastDialog) {
        await mod.showCastDialog();
        session = await manager.getCurrentCastSession();
      }
      if (!session?.client) {
        throw new Error('No active Chromecast session');
      }
      const contentType =
        request.source.type === 'hls'
          ? 'application/x-mpegURL'
          : request.source.type === 'dash'
          ? 'application/dash+xml'
          : 'video/mp4';

      await session.client.loadMedia({
        mediaInfo: {
          contentUrl: request.source.uri,
          contentType,
          metadata: request.title ? { title: request.title } : undefined,
        },
        startTime: request.position ?? 0,
        autoplay: request.autoplay !== false,
      });
    },
    async stopCasting() {
      const mod = resolveModule();
      await mod?.getSessionManager().endCurrentSession?.(true);
    },
    async play() {
      const session = await resolveModule()?.getSessionManager().getCurrentCastSession();
      await session?.client?.play?.();
    },
    async pause() {
      const session = await resolveModule()?.getSessionManager().getCurrentCastSession();
      await session?.client?.pause?.();
    },
    async seekTo(seconds: number) {
      const session = await resolveModule()?.getSessionManager().getCurrentCastSession();
      await session?.client?.seek?.({ position: seconds });
    },
    subscribe(listener) {
      const mod = resolveModule();
      if (!mod) return () => {};
      const mgr = mod.getSessionManager();
      const subs = [
        mgr.onSessionStarting?.(() => listener({ state: 'connecting' })),
        mgr.onSessionStarted?.(() => listener({ state: 'connected' })),
        mgr.onSessionEnded?.(() => listener({ state: 'disconnected' })),
        mgr.onSessionStartFailed?.((error) =>
          listener({ state: 'error', error: String(error) })
        ),
      ].filter((s): s is { remove(): void } => !!s);
      return () => subs.forEach((s) => s.remove());
    },
  };
}
