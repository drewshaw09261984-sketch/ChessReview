import bestIcon from './assets/best.webp';
import blunderIcon from './assets/blundrer.webp';
import bookIcon from './assets/book.webp';
import brilliantIcon from './assets/brilliant.webp';
import excellentIcon from './assets/excelent.webp';
import goodIcon from './assets/good.webp';
import greatIcon from './assets/great.webp';
import inaccuracyIcon from './assets/inaccuracy.webp';
import missIcon from './assets/miss.webp';
import mistakeIcon from './assets/mistake.webp';
import trickyIcon from './assets/tricky.webp';
import type { MoveClass } from '../shared/types';

const MOVE_CLASS_ICONS: Record<MoveClass, string> = {
  brilliant: brilliantIcon,
  tricky: trickyIcon,
  great: greatIcon,
  best: bestIcon,
  excellent: excellentIcon,
  good: goodIcon,
  book: bookIcon,
  inaccuracy: inaccuracyIcon,
  mistake: mistakeIcon,
  miss: missIcon,
  blunder: blunderIcon
};

export function getMoveClassIcon(classification: MoveClass): string {
  return MOVE_CLASS_ICONS[classification];
}
