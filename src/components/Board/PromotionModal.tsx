import { motion } from 'framer-motion';
import type { PieceStyleId } from '../../../shared/types';
import { usePieceSet, type PieceCode } from '../../assets/pieceSets';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

interface PromotionModalProps {
  color: 'w' | 'b';
  pieceStyle?: PieceStyleId;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PROMOTION_OPTIONS: Array<{ piece: PromotionPiece; label: string; glyphW: string; glyphB: string }> = [
  { piece: 'q', label: 'Queen', glyphW: '♕', glyphB: '♛' },
  { piece: 'r', label: 'Rook', glyphW: '♖', glyphB: '♜' },
  { piece: 'b', label: 'Bishop', glyphW: '♗', glyphB: '♝' },
  { piece: 'n', label: 'Knight', glyphW: '♘', glyphB: '♞' }
];

export function PromotionModal({ color, pieceStyle = 'classic', onSelect, onCancel }: PromotionModalProps) {
  const customImages = usePieceSet(pieceStyle)?.images;
  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-[#060911]/75 backdrop-blur-sm"
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14 }}
        onClick={(e) => e.stopPropagation()}
        className="rounded-xl border border-cyan-400/40 bg-[#0b1222]/95 p-4 shadow-[0_0_30px_rgba(0,240,255,0.2)]"
      >
        <div className="mb-3 text-center text-xs font-semibold tracking-wider text-cyan-300 uppercase">
          Select Promotion
        </div>
        <div className="grid grid-cols-4 gap-2">
          {PROMOTION_OPTIONS.map((opt) => {
            const imgKey = `${color}${opt.piece.toUpperCase()}` as PieceCode;
            const imgSrc = customImages?.[imgKey];
            return (
              <button
                key={opt.piece}
                type="button"
                onClick={() => onSelect(opt.piece)}
                className="flex h-16 w-16 flex-col items-center justify-center rounded-lg border border-cyan-400/25 bg-[#121b2f] text-zinc-100 transition hover:border-cyan-300 hover:bg-cyan-500/15"
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={opt.label}
                    draggable={false}
                    className="h-9 w-9 select-none object-contain"
                  />
                ) : (
                  <span className="text-3xl leading-none">{color === 'w' ? opt.glyphW : opt.glyphB}</span>
                )}
                <span className="mt-1 text-[10px] text-cyan-200/80">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
