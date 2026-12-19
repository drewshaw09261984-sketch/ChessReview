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
      className="pointer-events-none absolute top-[4%] right-[4%] z-20 flex aspect-square w-[clamp(14px,40%,40px)] items-center justify-center"
    >
      <img src={icon} alt={meta.label} className="h-full w-full object-contain" />
    </div>
  );
}
