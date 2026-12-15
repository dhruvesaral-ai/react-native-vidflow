import { parseVttTimestamp } from '../thumbnails/SpriteParser';
import type { SubtitleCue } from '../types/phase6';
import { sanitizeCueText } from './VttParser';

export function parseSrtSubtitles(srtText: string): SubtitleCue[] {
  if (!srtText || typeof srtText !== 'string') return [];
  const normalized = srtText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (!lines.length) continue;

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

    const id = timingIdx > 0 && /^\d+$/.test(lines[0].trim()) ? lines[0].trim() : undefined;
    cues.push({ id, startTime, endTime, text });
  }

  return cues.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
}
