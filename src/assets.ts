import bestIcon from './assets/best.png';
import blunderIcon from './assets/blundrer.png';
import bookIcon from './assets/book.png';
import brilliantIcon from './assets/brilliant.png';
import excellentIcon from './assets/excelent.png';
import goodIcon from './assets/good.png';
import greatIcon from './assets/great.png';
import inaccuracyIcon from './assets/inaccuracy.png';
import missIcon from './assets/miss.png';
import mistakeIcon from './assets/mistake.png';
import trickyIcon from './assets/tricky.png';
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
