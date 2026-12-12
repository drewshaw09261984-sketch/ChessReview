export type BoardShortcut =
  | 'back'
  | 'forward'
  | 'start'
  | 'end'
  | 'previousVariation'
  | 'nextVariation'
  | 'autoplay'
  | 'flip'
  | 'retry'
  | 'arrows';

export function getBoardShortcut(key: string, code: string, altKey: boolean): BoardShortcut | null {
  if (altKey && key === 'ArrowUp') return 'previousVariation';
  if (altKey && key === 'ArrowDown') return 'nextVariation';

  if (key === 'ArrowLeft') return 'back';
  if (key === 'ArrowRight') return 'forward';
  if (key === 'ArrowUp' || key === 'Home') return 'start';
  if (key === 'ArrowDown' || key === 'End') return 'end';
  if (code === 'Space') return 'autoplay';
  if (key.toLowerCase() === 'f') return 'flip';
  if (key.toLowerCase() === 'r') return 'retry';
  if (key.toLowerCase() === 'e') return 'arrows';

  return null;
}
