import React from 'react';
import { RANK_TIERS, type RankTierDefinition } from '../../lib/strength-ranks';
import { cn } from '../../lib/utils';

interface RankBadgeProps {
  tier: RankTierDefinition;
  size?: 'sm' | 'md' | 'lg';
  locked?: boolean;
  className?: string;
}

const SIZE_PX = { sm: 34, md: 54, lg: 82 };

export const RankBadge: React.FC<RankBadgeProps> = ({
  tier,
  size = 'md',
  locked = false,
  className,
}) => {
  const px = SIZE_PX[size];
  const gradId = `rg-${tier.id}-${size}-${locked ? 'l' : 'u'}`;
  const main = locked ? '#3f3f46' : tier.accentHex;
  const sub = locked ? '#18181b' : tier.secondaryHex;

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center shrink-0 select-none',
        locked && 'opacity-45 grayscale',
        className
      )}
      style={{
        width: px,
        height: px,
        filter: locked ? 'none' : `drop-shadow(0 0 ${size === 'lg' ? 14 : 7}px ${tier.glowRgba})`,
      }}
      title={`${tier.name} — ${tier.tagline}`}
    >
      <svg viewBox="0 0 64 64" width={px} height={px} fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={main} />
            <stop offset="100%" stopColor={sub} />
          </linearGradient>
        </defs>

        {/* Outer Crest Shape */}
        {tier.id === 'titanium' ? (
          <polygon
            points="32,4 56,18 56,46 32,60 8,46 8,18"
            fill="#0d0f0d"
            stroke={`url(#${gradId})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        ) : tier.id === 'mythic' ? (
          <>
            {/* Radiant Crown Halo */}
            <path d="M12 22 L19 10 L26 18 L32 6 L38 18 L45 10 L52 22" stroke={`url(#${gradId})`} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            <path
              d="M32 10 L54 21 L49 46 L32 59 L15 46 L10 21 Z"
              fill="#0d0f0d"
              stroke={`url(#${gradId})`}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </>
        ) : tier.id === 'apex' ? (
          <>
            {/* Laurel Wings */}
            <path d="M7 34 C5 22, 11 13, 18 10" stroke={main} strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
            <path d="M57 34 C59 22, 53 13, 46 10" stroke={main} strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
            <path
              d="M32 5 L52 16 L49 41 L32 58 L15 41 L12 16 Z"
              fill="#0d0f0d"
              stroke={`url(#${gradId})`}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </>
        ) : tier.id === 'volt' ? (
          <>
            {/* Winged Flashes */}
            <path d="M6 20 L15 26 L9 32" stroke={main} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M58 20 L49 26 L55 32" stroke={main} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            <path
              d="M32 6 L50 16 L46 43 L32 58 L18 43 L14 16 Z"
              fill="#0d0f0d"
              stroke={`url(#${gradId})`}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <path
            d="M32 5 L53 14 L50 40 C48 48 40 55 32 59 C24 55 16 48 14 40 L11 14 Z"
            fill="#0d0f0d"
            stroke={`url(#${gradId})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        )}

        {/* Inner Plate Accent */}
        <path
          d="M32 13 L45 20 L43 38 C41 44 36 49 32 51 C28 49 23 44 21 38 L19 20 Z"
          fill={`url(#${gradId})`}
          fillOpacity={locked ? 0.14 : 0.18}
        />

        {/* Center Emblem by Tier */}
        {tier.id === 'iron' && (
          <rect x="27" y="25" width="10" height="10" rx="2" fill={main} transform="rotate(45 32 30)" />
        )}
        {tier.id === 'bronze' && (
          <>
            <path d="M22 33 L32 23 L42 33" stroke={main} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="32" cy="39" r="3" fill={main} />
          </>
        )}
        {tier.id === 'steel' && (
          <>
            <path d="M22 29 L32 20 L42 29" stroke={main} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M22 39 L32 30 L42 39" stroke={main} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {tier.id === 'titanium' && (
          <>
            <polygon points="32,19 42,26 42,38 32,45 22,38 22,26" stroke={main} strokeWidth="2.8" fill={main} fillOpacity="0.2" />
            <circle cx="32" cy="32" r="4" fill={main} />
          </>
        )}
        {tier.id === 'volt' && (
          <path d="M35 17 L23 34 H31 L29 47 L41 30 H33 Z" fill={main} />
        )}
        {tier.id === 'obsidian' && (
          <>
            <path d="M32 18 L36 27 L46 28 L38.5 34.5 L40.5 44 L32 39 L23.5 44 L25.5 34.5 L18 28 L28 27 Z" fill={main} />
          </>
        )}
        {tier.id === 'apex' && (
          <>
            <path d="M20 38 L23 23 L32 30 L41 23 L44 38 Z" fill={main} />
            <rect x="20" y="41" width="24" height="3.5" rx="1.5" fill={main} />
          </>
        )}
        {tier.id === 'mythic' && (
          <>
            <path
              d="M32 19 L36.5 29.5 L47 32 L36.5 34.5 L32 45 L27.5 34.5 L17 32 L27.5 29.5 Z"
              fill={`url(#${gradId})`}
            />
            <circle cx="32" cy="32" r="3.5" fill="#0d0f0d" />
          </>
        )}
      </svg>
    </div>
  );
};

interface RankTierShelfProps {
  currentTierId?: RankTierDefinition['id'] | null;
}

export const RankTierShelf: React.FC<RankTierShelfProps> = ({ currentTierId }) => {
  const currentIdx = currentTierId ? RANK_TIERS.findIndex((t) => t.id === currentTierId) : -1;

  return (
    <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
      {RANK_TIERS.map((tier, idx) => {
        const unlocked = currentIdx >= idx;
        const isCurrent = idx === currentIdx;
        return (
          <div
            key={tier.id}
            className={cn(
              'rounded-xl p-2 border flex flex-col items-center text-center gap-1 transition-all',
              isCurrent
                ? 'bg-[var(--surface-2)] border-[var(--accent)]'
                : unlocked
                ? 'bg-[var(--surface-2)] border-[var(--border-strong)]'
                : 'bg-[var(--surface-2)]/40 border-[var(--border)]'
            )}
          >
            <RankBadge tier={tier} size="sm" locked={!unlocked} />
            <span
              className={cn(
                'text-[10px] font-bold leading-tight',
                unlocked ? 'text-[var(--text)]' : 'text-[var(--text-dim)]'
              )}
            >
              {tier.name}
            </span>
            <span className="text-[9px] text-[var(--text-dim)] tabular-nums">
              {tier.minPercentile === 0 ? 'Start' : `${tier.minPercentile}%+`}
            </span>
          </div>
        );
      })}
    </div>
  );
};
