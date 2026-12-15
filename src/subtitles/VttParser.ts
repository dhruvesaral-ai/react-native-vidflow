import { parseVttTimestamp } from '../thumbnails/SpriteParser';
import type { SubtitleCue } from '../types/phase6';

export function sanitizeCueText(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, '');
  return withoutTags
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

export function parseVttSubtitles(vttText: string): SubtitleCue[] {
  if (!vttText || typeof vttText !== 'string') return [];
  const normalized = vttText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (!lines.length) continue;

    const head = lines[0].trim().toUpperCase();
    if (
      head.startsWith('WEBVTT') ||
      head.startsWith('NOTE') ||
      head.startsWith('STYLE') ||
      head.startsWith('REGION')
    ) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;
    const parts = lines[timingIdx].split('-->');
    if (parts.length !== 2) continue;

    const startTime = parseVttTimestamp(parts[0]);
    const endToken = parts[1].trim().split(/\s+/)[0];
    const endTime = parseVttTimestamp(endToken);
    if (startTime === null || endTime === null || endTime <= startTime) continue;

    const text = sanitizeCueText(lines.slice(timingIdx + 1).join('\n'));
    if (!text) continue;

    const id = timingIdx > 0 ? lines[0].trim() : undefined;
    cues.push({ id, startTime, endTime, text });
  }

  return cues.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
}

export function activeCuesAt(
  cues: SubtitleCue[],
  positionSeconds: number,
  offsetSeconds = 0
): SubtitleCue[] {
  if (!cues.length || !Number.isFinite(positionSeconds)) return [];
  const adjusted = positionSeconds - (Number.isFinite(offsetSeconds) ? offsetSeconds : 0);
  const matches: SubtitleCue[] = [];
  for (const cue of cues) {
    if (cue.startTime > adjusted) break;
    if (adjusted >= cue.startTime && adjusted <= cue.endTime) {
      matches.push(cue);
    }
  }
  return matches;
}
