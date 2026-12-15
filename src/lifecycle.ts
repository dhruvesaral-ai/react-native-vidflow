export type FullscreenOptions = {
  autoRotate?: boolean;
  immersive?: boolean;
  orientation?: 'auto' | 'portrait' | 'landscape';
};

export type LifecycleProps = {
  pictureInPicture?: { enabled: boolean; autoEnter?: boolean };
  backgroundPlayback?: { enabled: boolean; showNotification?: boolean };
  fullscreenOptions?: FullscreenOptions;
  onPipChange?: (active: boolean) => void;
  onLifecycleError?: (code: string) => void;
};

export function policy(props: LifecycleProps, full: boolean) {
  const pip = !!props.pictureInPicture?.enabled;
  const background = !!props.backgroundPlayback?.enabled;
  return {
    pip,
    autoPip: pip && !!props.pictureInPicture?.autoEnter,
    background,
    // Android requires a foreground media notification for background playback.
    notification: background && props.backgroundPlayback?.showNotification !== false,
    immersive: full && !!props.fullscreenOptions?.immersive,
    orientation: full ? props.fullscreenOptions?.orientation ?? 'auto' : 'auto',
  };
}

export function rotationTarget(
  previous: boolean,
  landscape: boolean,
  full: boolean,
  enabled: boolean,
  inPip: boolean,
  orientation: FullscreenOptions['orientation']
) {
  if (
    !enabled ||
    inPip ||
    previous === landscape ||
    (full && orientation && orientation !== 'auto')
  )
    return undefined;
  return full === landscape ? undefined : landscape;
}
