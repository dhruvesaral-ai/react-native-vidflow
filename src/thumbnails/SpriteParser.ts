import type { ThumbnailCue, ThumbnailSpriteRect, ThumbnailsConfig } from '../types/phase6';

export function parseVttTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$|^(\d+(?:\.\d+)?)$/.exec(clean);
  if (!match) return null;
  if (match[4] !== undefined) {
    const secs = Number(match[4]);
    return Number.isFinite(secs) && secs >= 0 ? secs : null;
  }
  const hours = match[1] ? Number(match[1]) : 0;
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  if (mins >= 60 || secs >= 60) return null;
  const total = hours * 3600 + mins * 60 + secs;
  return Number.isFinite(total) && total >= 0 ? total : null;
}

export function resolveRelativeUrl(baseUri: string | undefined, target: string): string {
  const clean = target.trim();
  if (!clean) return clean;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(clean) || /^data:/i.test(clean)) return clean;
  if (!baseUri) return clean;

  const schemeMatch = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)(\/[^?#]*)?/i.exec(baseUri);
  if (!schemeMatch) return clean;
  const origin = schemeMatch[1];
  const basePath = schemeMatch[2] || '/';

  if (clean.startsWith('/')) {
    return origin + clean;
  }

  const baseSegments = basePath.split('/');
  baseSegments.pop(); // drop filename
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (baseSegments.length > 1) baseSegments.pop();
    } else {
      baseSegments.push(segment);
    }
  }
  const joined = baseSegments.join('/');
  return origin + (joined.startsWith('/') ? joined : '/' + joined);
}

export function parseSpriteFragment(rawUri: string): {
  uri: string;
  sprite?: ThumbnailSpriteRect;
} {
  const hashIdx = rawUri.indexOf('#');
  if (hashIdx === -1) return { uri: rawUri };
  const uri = rawUri.slice(0, hashIdx);
  const fragment = rawUri.slice(hashIdx + 1);
  const match = /(?:^|&)xywh=(\d+),(\d+),(\d+),(\d+)/i.exec(fragment);
  if (!match) return { uri };
  const x = Number(match[1]);
  const y = Number(match[2]);
  const width = Number(match[3]);
  const height = Number(match[4]);
  if (width <= 0 || height <= 0) return { uri };
  return { uri, sprite: { x, y, width, height } };
}

export function parseThumbnailVtt(vttText: string, baseUri?: string): ThumbnailCue[] {
  if (!vttText || typeof vttText !== 'string') return [];
  const normalized = vttText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: ThumbnailCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (!lines.length) continue;
    const head = lines[0].toUpperCase();
    if (head.startsWith('WEBVTT') || head.startsWith('NOTE') || head.startsWith('STYLE') || head.startsWith('REGION')) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;
    const timingLine = lines[timingIdx];
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length !== 2) continue;

    const startTime = parseVttTimestamp(arrowParts[0]);
    const endToken = arrowParts[1].trim().split(/\s+/)[0];
    const endTime = parseVttTimestamp(endToken);
    if (startTime === null || endTime === null || endTime <= startTime) continue;

    const payload = lines.slice(timingIdx + 1).join(' ').trim();
    if (!payload) continue;

    const resolved = resolveRelativeUrl(baseUri, payload);
    const { uri, sprite } = parseSpriteFragment(resolved);
    if (!uri) continue;

    cues.push({ startTime, endTime, uri, sprite });
  }

  return cues.sort((a, b) => a.startTime - b.startTime);
}

export function findThumbnailCue(cues: ThumbnailCue[], timeSeconds: number): ThumbnailCue | null {
  if (!cues.length || !Number.isFinite(timeSeconds) || timeSeconds < 0) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (timeSeconds < cue.startTime) {
      hi = mid - 1;
    } else if (timeSeconds > cue.endTime || (timeSeconds === cue.endTime && mid < cues.length - 1)) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}

export function computeSpriteThumbnail(
  sprite: NonNullable<ThumbnailsConfig['sprite']>,
  timeSeconds: number
): { uri: string; sprite: ThumbnailSpriteRect } | null {
  if (
    !sprite.uri ||
    sprite.columns <= 0 ||
    sprite.rows <= 0 ||
    sprite.tileWidth <= 0 ||
    sprite.tileHeight <= 0 ||
    sprite.intervalSeconds <= 0 ||
    !Number.isFinite(timeSeconds) ||
    timeSeconds < 0
  ) {
    return null;
  }
  const maxFrames = sprite.totalFrames ?? sprite.columns * sprite.rows;
  const index = Math.max(0, Math.min(maxFrames - 1, Math.floor(timeSeconds / sprite.intervalSeconds)));
  const col = index % sprite.columns;
  const row = Math.floor(index / sprite.columns);
  return {
    uri: sprite.uri,
    sprite: {
      x: col * sprite.tileWidth,
      y: row * sprite.tileHeight,
      width: sprite.tileWidth,
      height: sprite.tileHeight,
    },
  };
}
