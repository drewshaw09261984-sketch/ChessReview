import { MOVE_CLASS_META, type MoveClass } from '../../../shared/types';

interface MoveBadgeProps {
  classification: MoveClass;
  size?: 'square' | 'inline';
}

export function MoveBadge({ classification, size = 'square' }: MoveBadgeProps) {
  const meta = MOVE_CLASS_META[classification];

  if (size === 'inline') {
    return (
      <span
        title={meta.label}
        style={{
          color: meta.color,
          backgroundColor: meta.bgColor,
          borderColor: meta.borderColor
        }}
        className="inline-flex h-4 min-w-4 items-center justify-center rounded border px-1 text-[10px] leading-none font-bold"
      >
        {meta.symbol}
      </span>
    );
  }

  return (
    <div
      data-testid={`square-badge-${classification}`}
      title={meta.label}
      style={{
        color: meta.color,
        backgroundColor: meta.bgColor,
        borderColor: meta.borderColor
      }}
      className="pointer-events-none absolute top-0.5 right-0.5 z-20 flex h-5 min-w-5 items-center justify-center rounded-full border px-1 text-[10px] leading-none font-extrabold shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
    >
      {meta.symbol}
    </div>
  );
}
