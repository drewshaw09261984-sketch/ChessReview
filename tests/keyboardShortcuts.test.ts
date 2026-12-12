import { describe, expect, it } from 'vitest';
import { getBoardShortcut } from '../src/keyboardShortcuts';

describe('board keyboard shortcuts', () => {
  it.each([
    ['ArrowLeft', 'ArrowLeft', false, 'back'],
    ['ArrowRight', 'ArrowRight', false, 'forward'],
    ['ArrowUp', 'ArrowUp', false, 'start'],
    ['ArrowDown', 'ArrowDown', false, 'end'],
    ['ArrowUp', 'ArrowUp', true, 'previousVariation'],
    ['ArrowDown', 'ArrowDown', true, 'nextVariation'],
    [' ', 'Space', false, 'autoplay'],
    ['f', 'KeyF', false, 'flip'],
    ['R', 'KeyR', false, 'retry'],
    ['e', 'KeyE', false, 'arrows'],
    ['Home', 'Home', false, 'start'],
    ['End', 'End', false, 'end']
  ] as const)('maps key %s / code %s with Alt=%s', (key, code, altKey, expected) => {
    expect(getBoardShortcut(key, code, altKey)).toBe(expected);
  });

  it('ignores keys without a board action', () => {
    expect(getBoardShortcut('x', 'KeyX', false)).toBeNull();
  });
});
