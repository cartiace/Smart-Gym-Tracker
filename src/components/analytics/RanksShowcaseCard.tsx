import React from 'react';
import { Award, Scale, ArrowRight } from 'lucide-react';
import { Card, Badge, Button } from '../ui/primitives';
import { RankBadge, RankTierShelf } from './RankBadge';
import { formatNextRankHint, type OverallRankSummary } from '../../lib/strength-ranks';
import type { WeightUnit } from '../../types/domain';
import { formatWeight } from '../../lib/utils';

interface RanksShowcaseCardProps {
  summary: OverallRankSummary | null;
  bodyweightKg: number | null | undefined;
  unit: WeightUnit;
  onConfigureBodyweight: () => void;
  onOpenExercise: (exerciseId: string) => void;
}

export const RanksShowcaseCard: React.FC<RanksShowcaseCardProps> = ({
  summary,
  bodyweightKg,
  unit,
  onConfigureBodyweight,
  onOpenExercise,
}) => {
  if (!bodyweightKg || bodyweightKg <= 0) {
    return (
      <Card className="p-5 space-y-3 border-[rgba(200,241,53,0.22)]">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="font-display text-base font-bold text-[var(--text)]">Strength Ranks &amp; Badges</h2>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Add your bodyweight in <strong>Profile → Strength Ranks &amp; Bodyweight</strong> to unlock custom crest badges (<strong>Iron I → Mythic Atlas</strong>) and percentile rankings across standardized free-weight &amp; bodyweight lifts.
        </p>
        <RankTierShelf currentTierId={null} />
        <div className="pt-1">
          <Button size="sm" onClick={onConfigureBodyweight}>
            <Scale className="h-4 w-4" /> Set Bodyweight to Unlock Ranks
          </Button>
        </div>
      </Card>
    );
  }

  if (!summary) {
    return (
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--text)]">Strength Ranks &amp; Badges</h2>
          </div>
          <Badge variant="muted">BW: {formatWeight(bodyweightKg, unit)}</Badge>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Log any standardized free-weight or bodyweight lift (e.g. Barbell Bench, Back Squat, Deadlift, Overhead Press, Pull-Up, Dumbbell Press) to earn your first crest badge.
        </p>
        <RankTierShelf currentTierId={null} />
      </Card>
    );
  }

  return (
    <Card className="p-5 space-y-5 bg-gradient-to-br from-[#141712] via-[var(--surface)] to-[var(--surface)] border-[rgba(200,241,53,0.28)]">
      {/* Overall Rank Hero */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <RankBadge tier={summary.overallTier} size="lg" />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-dim)]">
                Overall Lifter Rank
              </span>
              <Badge variant="accent">Top {Math.max(1, 100 - summary.averagePercentile)}%</Badge>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text)]">
              {summary.overallTier.name}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {summary.overallTier.tagline} • Stronger than ~<strong className="text-[var(--text)]">{summary.averagePercentile}%</strong> of trained lifters at {formatWeight(bodyweightKg, unit)}
            </p>
          </div>
        </div>

        <div className="sm:w-52 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-dim)]">
              {summary.nextTier ? `Next: ${summary.nextTier.name}` : 'Max Rank'}
            </span>
            <span className="font-bold tabular-nums text-[var(--accent)]">{summary.progressToNextPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${summary.progressToNextPct}%`,
                backgroundColor: summary.overallTier.accentHex,
              }}
            />
          </div>
          <div className="text-[10px] text-[var(--text-dim)]">
            {summary.rankedLifts.length} ranked lift{summary.rankedLifts.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* 8-Badge Ladder Shelf */}
      <div className="space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
          Badge Ladder
        </div>
        <RankTierShelf currentTierId={summary.overallTier.id} />
      </div>

      {/* Individual Ranked Lifts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {summary.rankedLifts.map((lift) => (
          <button
            key={lift.exerciseId}
            type="button"
            onClick={() => onOpenExercise(lift.exerciseId)}
            className="p-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--border)] flex items-center gap-3 text-left cursor-pointer transition-colors"
          >
            <RankBadge tier={lift.tier} size="sm" />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[var(--text)] truncate">
                  {lift.exerciseName}
                </span>
                <span className="text-[11px] font-bold shrink-0" style={{ color: lift.tier.accentHex }}>
                  {lift.tier.name}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>
                  e1RM {formatWeight(lift.estimated1RmKg, unit)} ({lift.bwRatio}× BW)
                </span>
                <span>{lift.topPercentLabel}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${lift.progressToNextPct}%`,
                    backgroundColor: lift.tier.accentHex,
                  }}
                />
              </div>
              <div className="text-[10px] text-[var(--text-dim)] flex items-center justify-between gap-2">
                <span className="truncate">{formatNextRankHint(lift, unit)}</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
              </div>
            </div>
          </button>
        ))}
      </div>

      <p className="text-[11px] text-[var(--text-dim)] leading-relaxed">
        Estimated vs. trained lifters at your bodyweight using Epley 1RM ratios. Machines and cables stay unranked because pulley/leverage ratios vary across gyms.
      </p>
    </Card>
  );
};
