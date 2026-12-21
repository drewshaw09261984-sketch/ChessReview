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
      className="move-badge-pop pointer-events-none absolute top-[5%] right-[5%] z-20 flex aspect-square w-[clamp(16px,34%,34px)] items-center justify-center overflow-hidden"
      style={{
        borderRadius: '4px',
        backgroundColor: 'rgba(6, 9, 17, 0.86)',
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.72), inset 0 0 0 1px rgba(255, 255, 255, 0.14)'
      }}
    >
      <img
        src={icon}
        alt={meta.label}
        className="h-full w-full scale-[1.78] object-contain"
        draggable={false}
      />
    </div>
  );
}
