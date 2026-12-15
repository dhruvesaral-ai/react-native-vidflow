import type { Source } from '../source';
import type { ResolvedSecurityPolicy } from '../security';
import type { CastMediaRequest, CastingConfig } from '../types/phase6';

export function canCastSource(
  source: Source,
  casting: CastingConfig | undefined,
  securityPolicy: ResolvedSecurityPolicy,
  kind: 'chromecast' | 'airplay'
): { allowed: boolean; reason?: string } {
  if (!casting?.enabled) return { allowed: false, reason: 'Casting is disabled' };
  if (kind === 'chromecast' && casting.allowChromecast === false) {
    return { allowed: false, reason: 'Chromecast is disallowed' };
  }
  if (kind === 'airplay' && (casting.allowAirPlay === false || !securityPolicy.allowAirPlay)) {
    return { allowed: false, reason: 'AirPlay is restricted by security policy' };
  }
  if (!securityPolicy.allowExternalDisplay) {
    return { allowed: false, reason: 'External display playback is restricted by security policy' };
  }
  if (source.type === 'offline') {
    return { allowed: false, reason: 'Offline downloads cannot be cast directly' };
  }
  if (source.drm) {
    // Strip/refuse passing local DRM tokens to generic receivers unless consumer handles receiver auth explicitly.
    return { allowed: false, reason: 'DRM streams require compatible receiver authorization' };
  }
  return { allowed: true };
}

export function sanitizeCastRequest(request: CastMediaRequest): CastMediaRequest {
  if (request.source.type === 'offline') return request;
  // Never forward local DRM credentials to a cast receiver.
  const { drm: _stripped, ...clearSource } = request.source;
  return {
    ...request,
    source: clearSource,
  };
}
