import { memo, useId } from 'react';

/**
 * Exact Stitch CHESSIN' double-notch extruded brushed-steel emblem with the
 * split half-black / half-satin-steel Staunton pawn overlapping milled lettering.
 */
export const BrandExtrudedLogo = memo(function BrandExtrudedLogo() {
  const uid = useId().replace(/:/g, '');
  const id = (suffix: string) => `${uid}-${suffix}`;

  return (
    <div className="brand-extruded" aria-label="CHESSIN'">
      <svg
        className="double-notch-svg"
        viewBox="0 0 196 61"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={id('metal')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#151618" stopOpacity="0" />
            <stop offset="5%" stopColor="#16181c" stopOpacity="1" />
            <stop offset="22%" stopColor="#111316" stopOpacity="1" />
            <stop offset="48%" stopColor="#0b0c0e" stopOpacity="1" />
            <stop offset="76%" stopColor="#101215" stopOpacity="1" />
            <stop offset="95%" stopColor="#15171a" stopOpacity="1" />
            <stop offset="100%" stopColor="#151618" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('sheen')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.045)" />
            <stop offset="42%" stopColor="rgba(255,255,255,0.012)" />
            <stop offset="68%" stopColor="rgba(0,0,0,0.08)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
          </linearGradient>
          <linearGradient id={id('maskGrad')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="black" />
            <stop offset="8%" stopColor="white" />
            <stop offset="92%" stopColor="white" />
            <stop offset="100%" stopColor="black" />
          </linearGradient>
          <mask id={id('edgeMask')}>
            <rect x="0" y="0" width="196" height="61" fill={`url(#${id('maskGrad')})`} />
          </mask>
          <clipPath id={id('innerClip')}>
            <rect x="0" y="6" width="196" height="49" />
          </clipPath>
          <clipPath id={id('bodyClip')}>
            <path d="M 0 1.4 L 196 1.4 L 196 5.5 L 190 5.5 C 183 5.5, 181 8.8, 179 14.5 L 175.5 22.5 Q 173.5 25.5, 173.5 28.0 L 173.5 33.0 Q 173.5 35.5, 175.5 38.5 L 179 46.5 C 181 52.2, 183 55.5, 190 55.5 L 196 55.5 L 196 59.6 L 0 59.6 L 0 55.5 L 6 55.5 C 13 55.5, 15 52.2, 17 46.5 L 20.5 38.5 Q 22.5 35.5, 22.5 33.0 L 22.5 28.0 Q 22.5 25.5, 20.5 22.5 L 17 14.5 C 15 8.8, 13 5.5, 6 5.5 L 0 5.5 Z" />
          </clipPath>
          <filter id={id('drop')} x="-10%" y="0%" width="120%" height="100%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor="#000000" floodOpacity="0.95" />
          </filter>
          <filter id={id('grain')} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.18 0.85"
              numOctaves="3"
              seed="11"
              result="noise"
            />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0.75  0 0 0 0 0.78  0 0 0 0 0.84  0 0 0 0.055 0"
              in="noise"
              result="grain"
            />
            <feComposite in="grain" in2="SourceAlpha" operator="in" />
          </filter>
        </defs>
        <g mask={`url(#${id('edgeMask')})`}>
          <path
            d="M 0 1.4 L 196 1.4 L 196 5.5 L 190 5.5 C 183 5.5, 181 8.8, 179 14.5 L 175.5 22.5 Q 173.5 25.5, 173.5 28.0 L 173.5 33.0 Q 173.5 35.5, 175.5 38.5 L 179 46.5 C 181 52.2, 183 55.5, 190 55.5 L 196 55.5 L 196 59.6 L 0 59.6 L 0 55.5 L 6 55.5 C 13 55.5, 15 52.2, 17 46.5 L 20.5 38.5 Q 22.5 35.5, 22.5 33.0 L 22.5 28.0 Q 22.5 25.5, 20.5 22.5 L 17 14.5 C 15 8.8, 13 5.5, 6 5.5 L 0 5.5 Z"
            fill="#000000"
            opacity="0.78"
            clipPath={`url(#${id('innerClip')})`}
            filter={`url(#${id('drop')})`}
          />
          <path
            d="M 0 1.4 L 196 1.4 L 196 5.5 L 190 5.5 C 183 5.5, 181 8.8, 179 14.5 L 175.5 22.5 Q 173.5 25.5, 173.5 28.0 L 173.5 33.0 Q 173.5 35.5, 175.5 38.5 L 179 46.5 C 181 52.2, 183 55.5, 190 55.5 L 196 55.5 L 196 59.6 L 0 59.6 L 0 55.5 L 6 55.5 C 13 55.5, 15 52.2, 17 46.5 L 20.5 38.5 Q 22.5 35.5, 22.5 33.0 L 22.5 28.0 Q 22.5 25.5, 20.5 22.5 L 17 14.5 C 15 8.8, 13 5.5, 6 5.5 L 0 5.5 Z"
            fill={`url(#${id('metal')})`}
          />
          <path
            d="M 0 1.4 L 196 1.4 L 196 5.5 L 190 5.5 C 183 5.5, 181 8.8, 179 14.5 L 175.5 22.5 Q 173.5 25.5, 173.5 28.0 L 173.5 33.0 Q 173.5 35.5, 175.5 38.5 L 179 46.5 C 181 52.2, 183 55.5, 190 55.5 L 196 55.5 L 196 59.6 L 0 59.6 L 0 55.5 L 6 55.5 C 13 55.5, 15 52.2, 17 46.5 L 20.5 38.5 Q 22.5 35.5, 22.5 33.0 L 22.5 28.0 Q 22.5 25.5, 20.5 22.5 L 17 14.5 C 15 8.8, 13 5.5, 6 5.5 L 0 5.5 Z"
            fill={`url(#${id('sheen')})`}
          />
          <rect
            x="0"
            y="0"
            width="196"
            height="61"
            fill="#ffffff"
            clipPath={`url(#${id('bodyClip')})`}
            filter={`url(#${id('grain')})`}
          />
          <path
            d="M 0 5.5 L 6 5.5 C 13 5.5, 15 8.8, 17 14.5 L 20.5 22.5 Q 22.5 25.5, 22.5 28.0 L 22.5 33.0 Q 22.5 35.5, 20.5 38.5 L 17 46.5 C 15 52.2, 13 55.5, 6 55.5 L 0 55.5"
            stroke="#010202"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M 196 5.5 L 190 5.5 C 183 5.5, 181 8.8, 179 14.5 L 175.5 22.5 Q 173.5 25.5, 173.5 28.0 L 173.5 33.0 Q 173.5 35.5, 175.5 38.5 L 179 46.5 C 181 52.2, 183 55.5, 190 55.5 L 196 55.5"
            stroke="#010202"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M 0 4.3 L 7 4.3 C 14 4.3, 16 7.8, 18 13.5 L 21.5 21.5 Q 23.7 24.8, 23.7 28.0 L 23.7 33.0 Q 23.7 36.2, 21.5 39.5 L 18 47.5 C 16 53.2, 14 56.7, 7 56.7 L 0 56.7"
            stroke="rgba(255,255,255,0.065)"
            strokeWidth="0.8"
          />
          <path
            d="M 196 4.3 L 189 4.3 C 182 4.3, 180 7.8, 178 13.5 L 174.5 21.5 Q 172.3 24.8, 172.3 28.0 L 172.3 33.0 Q 172.3 36.2, 174.5 39.5 L 178 47.5 C 180 53.2, 182 56.7, 189 56.7 L 196 56.7"
            stroke="rgba(255,255,255,0.045)"
            strokeWidth="0.8"
          />
        </g>
      </svg>

      <svg
        className="brand-logo-svg"
        viewBox="33 5.5 104 27"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={id('extFace')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#17191e" />
            <stop offset="22%" stopColor="#101115" />
            <stop offset="65%" stopColor="#090a0c" />
            <stop offset="100%" stopColor="#060709" />
          </linearGradient>
          <linearGradient id={id('extSide')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#050608" />
            <stop offset="100%" stopColor="#010203" />
          </linearGradient>
          <linearGradient id={id('pawnB')} x1="0" y1="0" x2="1" y2="0.85">
            <stop offset="0%" stopColor="#22252c" />
            <stop offset="35%" stopColor="#14161b" />
            <stop offset="78%" stopColor="#0a0b0e" />
            <stop offset="100%" stopColor="#050608" />
          </linearGradient>
          <radialGradient id={id('pawnBSpec')} cx="0.32" cy="0.28" r="0.65">
            <stop offset="0%" stopColor="rgba(255,255,255,0.20)" />
            <stop offset="45%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <linearGradient id={id('pawnW')} x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="28%" stopColor="#94a3b8" />
            <stop offset="68%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <radialGradient id={id('pawnWSpec')} cx="0.25" cy="0.28" r="0.65">
            <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.08)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.18)" />
          </radialGradient>
          <clipPath id={id('pawnL')}>
            <rect x="0" y="0" width="32" height="80" />
          </clipPath>
          <clipPath id={id('pawnR')}>
            <rect x="32" y="0" width="32" height="80" />
          </clipPath>
          <path
            id={id('pawnShape')}
            d="M 32 2 C 25.8 2 21.2 6.8 21.2 12.6 C 21.2 16.4 23.2 19.6 26.2 21.4 C 22.0 21.9 19.8 23.2 19.8 24.6 C 19.8 26.0 22.2 26.9 25.4 27.1 C 24.2 38.2 19.2 48.2 11.4 55.4 C 8.4 57.2 8.4 61.2 12.2 62.4 C 7.6 64.4 6.2 68.4 7.8 71.6 L 56.2 71.6 C 57.8 68.4 56.4 64.4 51.8 62.4 C 55.6 61.2 55.6 57.2 52.6 55.4 C 44.8 48.2 39.8 38.2 38.6 27.1 C 41.8 26.9 44.2 26.0 44.2 24.6 C 44.2 23.2 42.0 21.9 37.8 21.4 C 40.8 19.6 42.8 16.4 42.8 12.6 C 42.8 6.8 38.2 2 32 2 Z"
          />
          <clipPath id={id('pawnBody')}>
            <use href={`#${id('pawnShape')}`} />
          </clipPath>
        </defs>

        <g>
          <g
            fontFamily="'Antonio', 'Bahnschrift Condensed', 'Arial Narrow', Impact, sans-serif"
            fontWeight="700"
            fontSize="27"
            letterSpacing="0.8"
            textAnchor="end"
            dominantBaseline="alphabetic"
          >
            <text x="103.5" y="30.4" fill="#020304" opacity="0.85">
              CHESS
            </text>
            <text x="103.5" y="29.7" fill={`url(#${id('extSide')})`}>
              CHESS
            </text>
            <text x="103.3" y="28.45" fill="rgba(226,232,240,0.11)">
              CHESS
            </text>
            <text x="103.5" y="29.0" fill={`url(#${id('extFace')})`} stroke="#030405" strokeWidth="0.3">
              CHESS
            </text>
          </g>
          <g
            fontFamily="'Antonio', 'Bahnschrift Condensed', 'Arial Narrow', Impact, sans-serif"
            fontWeight="700"
            fontSize="27"
            letterSpacing="0.8"
            textAnchor="start"
            dominantBaseline="alphabetic"
          >
            <text x="110.5" y="30.4" fill="#020304" opacity="0.85">
              N&apos;
            </text>
            <text x="110.5" y="29.7" fill={`url(#${id('extSide')})`}>
              N&apos;
            </text>
            <text x="110.3" y="28.45" fill="rgba(226,232,240,0.11)">
              N&apos;
            </text>
            <text x="110.5" y="29.0" fill={`url(#${id('extFace')})`} stroke="#030405" strokeWidth="0.3">
              N&apos;
            </text>
          </g>

          <g transform="translate(96.8, 7.6) scale(0.30)">
            <use
              href={`#${id('pawnShape')}`}
              transform="translate(0, 5.2)"
              fill="#020304"
              stroke="#020304"
              strokeWidth="2.0"
            />
            <use
              href={`#${id('pawnShape')}`}
              transform="translate(0, 2.8)"
              fill="#060709"
              stroke="#020304"
              strokeWidth="1.4"
            />
            <use href={`#${id('pawnShape')}`} fill="none" stroke="#040507" strokeWidth="2.2" />
            <use
              href={`#${id('pawnShape')}`}
              clipPath={`url(#${id('pawnL')})`}
              transform="translate(-0.7, -1.3)"
              fill="rgba(226,232,240,0.22)"
            />
            <use
              href={`#${id('pawnShape')}`}
              clipPath={`url(#${id('pawnR')})`}
              transform="translate(0, -1.3)"
              fill="rgba(255,255,255,0.32)"
            />
            <use
              href={`#${id('pawnShape')}`}
              clipPath={`url(#${id('pawnL')})`}
              fill={`url(#${id('pawnB')})`}
            />
            <circle
              cx="27"
              cy="11"
              r="11"
              clipPath={`url(#${id('pawnL')})`}
              fill={`url(#${id('pawnBSpec')})`}
            />
            <use
              href={`#${id('pawnShape')}`}
              clipPath={`url(#${id('pawnR')})`}
              fill={`url(#${id('pawnW')})`}
            />
            <circle
              cx="37"
              cy="11"
              r="11"
              clipPath={`url(#${id('pawnR')})`}
              fill={`url(#${id('pawnWSpec')})`}
            />
            <g clipPath={`url(#${id('pawnBody')})`}>
              <rect x="18" y="22.8" width="14" height="1.6" fill="rgba(255,255,255,0.16)" />
              <rect x="32" y="22.8" width="14" height="1.6" fill="rgba(255,255,255,0.28)" />
              <rect x="8" y="56.5" width="24" height="1.8" fill="rgba(255,255,255,0.14)" />
              <rect x="32" y="56.5" width="24" height="1.8" fill="rgba(255,255,255,0.26)" />
              <rect x="6" y="64.5" width="26" height="1.8" fill="rgba(255,255,255,0.12)" />
              <rect x="32" y="64.5" width="26" height="1.8" fill="rgba(255,255,255,0.22)" />
              <line x1="32" y1="2" x2="32" y2="72" stroke="rgba(0,0,0,0.45)" strokeWidth="0.9" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
});

interface NotchPlateProps {
  label: string;
  width?: number;
  fontSize?: number;
  letterSpacing?: number;
  compact?: boolean;
  alignLeft?: boolean;
}

/**
 * Exact Stitch integrated metallic notch plate anchored flush to the top border of a `.razor-frame`.
 */
export const NotchPlate = memo(function NotchPlate({
  label,
  width = 168,
  fontSize = 11,
  letterSpacing = 2.0,
  compact = true,
  alignLeft = false
}: NotchPlateProps) {
  const uid = useId().replace(/:/g, '');
  const id = (suffix: string) => `${uid}-${suffix}`;
  const mid = width / 2;
  const maxTextLen = width - 46;
  const displayLabel = label.toUpperCase();
  const useTextLength = displayLabel.length * (fontSize * 0.64 + letterSpacing * 0.7) > maxTextLen;

  const dOuter = `M 0 1.4 L ${width} 1.4 L ${width} 5.5 L ${width - 6} 5.5 C ${width - 13} 5.5, ${width - 15} 8.8, ${width - 17} 14.5 L ${width - 21} 23.5 Q ${width - 23} 27.0, ${width - 27} 27.0 L 27 27.0 Q 23 27.0, 21 23.5 L 17 14.5 C 15 8.8, 13 5.5, 6 5.5 L 0 5.5 Z`;
  const dStroke = `M 0 5.5 L 6 5.5 C 13 5.5, 15 8.8, 17 14.5 L 21 23.5 Q 23 27.0, 27 27.0 L ${width - 27} 27.0 Q ${width - 23} 27.0, ${width - 21} 23.5 L ${width - 17} 14.5 C ${width - 15} 8.8, ${width - 13} 5.5, ${width - 6} 5.5 L ${width} 5.5`;
  const dRim = `M 0 4.3 L 7 4.3 C 14 4.3, 16 7.8, 18 13.5 L 22 22.5 Q 23.8 25.8, 27.5 25.8 L ${width - 27.5} 25.8 Q ${width - 23.8} 25.8, ${width - 22} 22.5 L ${width - 18} 13.5 C ${width - 16} 7.8, ${width - 14} 4.3, ${width - 7} 4.3 L ${width} 4.3`;

  return (
    <div
      className={`stitch-notch-plate ${compact ? 'compact' : ''} ${alignLeft ? 'align-left' : ''}`}
      style={{ width, maxWidth: '100%' }}
      title={label}
    >
      <svg
        className="lib-notch-svg"
        viewBox={`0 0 ${width} 30`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ filter: 'drop-shadow(0 2px 2px rgba(0, 0, 0, 0.9))' }}
      >
        <defs>
          <linearGradient id={id('metal')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#151618" stopOpacity="0" />
            <stop offset="10%" stopColor="#141517" stopOpacity="1" />
            <stop offset="48%" stopColor="#101113" stopOpacity="1" />
            <stop offset="100%" stopColor="#0b0c0e" stopOpacity="1" />
          </linearGradient>
          <linearGradient id={id('maskG')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="black" />
            <stop offset="7%" stopColor="white" />
            <stop offset="93%" stopColor="white" />
            <stop offset="100%" stopColor="black" />
          </linearGradient>
          <mask id={id('edgeM')}>
            <rect x="0" y="0" width={width} height="30" fill={`url(#${id('maskG')})`} />
          </mask>
          <linearGradient id={id('txt')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#464e5c" />
            <stop offset="45%" stopColor="#262b33" />
            <stop offset="100%" stopColor="#14171c" />
          </linearGradient>
        </defs>
        <g mask={`url(#${id('edgeM')})`}>
          <path d={dOuter} fill={`url(#${id('metal')})`} />
          <path d={dStroke} stroke="#010202" strokeWidth="1.6" strokeLinecap="round" />
          <path d={dRim} stroke="rgba(255,255,255,0.045)" strokeWidth="0.75" />
        </g>
        <g
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="'Chakra Petch', 'Bahnschrift', 'Segoe UI', sans-serif"
          fontWeight="700"
          fontSize={fontSize}
          letterSpacing={letterSpacing}
        >
          <text
            x={mid}
            y="16.8"
            fill="#010202"
            stroke="#010202"
            strokeWidth="1.2"
            textLength={useTextLength ? maxTextLen : undefined}
            lengthAdjust={useTextLength ? 'spacingAndGlyphs' : undefined}
          >
            {displayLabel}
          </text>
          <text
            x={mid}
            y="15.1"
            fill="rgba(255,255,255,0.22)"
            textLength={useTextLength ? maxTextLen : undefined}
            lengthAdjust={useTextLength ? 'spacingAndGlyphs' : undefined}
          >
            {displayLabel}
          </text>
          <text
            x={mid}
            y="15.7"
            fill={`url(#${id('txt')})`}
            stroke="#050608"
            strokeWidth="0.3"
            textLength={useTextLength ? maxTextLen : undefined}
            lengthAdjust={useTextLength ? 'spacingAndGlyphs' : undefined}
          >
            {displayLabel}
          </text>
        </g>
      </svg>
    </div>
  );
});
