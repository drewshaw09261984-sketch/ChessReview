import { MOVE_CLASS_META, type MoveClass } from '../../../shared/types';
import { getMoveClassIcon } from '../../assets';

interface MoveBadgeProps {
  classification: MoveClass;
  size?: 'square' | 'inline';
}

export function MoveBadge({ classification, size = 'square' }: MoveBadgeProps) {
  const meta = MOVE_CLASS_META[classification];
  const icon = getMoveClassIcon(classification);

  if (size === 'inline') {
    return (
      <span
        title={meta.tooltip}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center"
      >
        <img src={icon} alt={meta.label} className="h-5 w-5 object-contain" />
      </span>
    );
  }

  return (
    <div
      data-testid={`square-badge-${classification}`}
      title={meta.tooltip}
      className="pointer-events-none absolute top-0.5 right-0.5 z-20 flex h-5 w-5 items-center justify-center"
    >
      <img src={icon} alt={meta.label} className="h-5 w-5 object-contain" />
    </div>
  );
}
