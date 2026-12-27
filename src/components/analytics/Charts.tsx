import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { WeightUnit } from '../../types/domain';
import { kgToDisplay, formatVolume } from '../../lib/utils';

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#141714',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: '12px',
  fontSize: '12px',
  color: '#f5f7f5',
};

export const WeightProgressionChart: React.FC<{
  data: Array<{ label: string; maxWeightKg: number; estimated1RmKg: number; setsDisplay: string }>;
  unit: WeightUnit;
}> = ({ data, unit }) => {
  const chartData = data.map((d) => ({
    label: d.label,
    weight: kgToDisplay(d.maxWeightKg, unit),
    est1rm: kgToDisplay(d.estimated1RmKg, unit),
    setsDisplay: d.setsDisplay,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(val, name) => [`${val} ${unit}`, name === 'weight' ? 'Top Weight' : 'Est. 1RM']}
          />
          <Line
            type="monotone"
            dataKey="weight"
            stroke="#c8f135"
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#c8f135', strokeWidth: 0 }}
            activeDot={{ r: 6 }}
          />
          <Line
            type="monotone"
            dataKey="est1rm"
            stroke="#38bdf8"
            strokeWidth={1.75}
            strokeDasharray="4 4"
            dot={{ r: 2.5, fill: '#38bdf8', strokeWidth: 0 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export const RepsProgressionChart: React.FC<{
  data: Array<{ label: string; totalReps: number; avgReps: number; setsDisplay: string }>;
}> = ({ data }) => (
  <div className="h-60 w-full">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="repsGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#22c55e" stopOpacity={0.32} />
            <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis dataKey="label" tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(val, name) => [val, name === 'totalReps' ? 'Total Reps' : 'Avg Reps / Set']}
        />
        <Area
          type="monotone"
          dataKey="totalReps"
          stroke="#22c55e"
          strokeWidth={2.5}
          fill="url(#repsGrad)"
        />
      </AreaChart>
    </ResponsiveContainer>
  </div>
);

export const ExerciseVolumeChart: React.FC<{
  data: Array<{ label: string; volumeKg: number }>;
  unit: WeightUnit;
}> = ({ data, unit }) => {
  const chartData = data.map((d) => ({
    label: d.label,
    volume: unit === 'lbs' ? Math.round(d.volumeKg * 2.2046226218) : Math.round(d.volumeKg),
    rawKg: d.volumeKg,
  }));

  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(_val, _name, item) => [formatVolume(item.payload.rawKg, unit), 'Session Volume']}
          />
          <Bar dataKey="volume" fill="#c8f135" radius={[8, 8, 0, 0]} maxBarSize={42} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const WeeklyVolumeChart: React.FC<{
  data: Array<{ label: string; volumeKg: number; workouts: number }>;
  unit: WeightUnit;
}> = ({ data, unit }) => {
  const chartData = data.map((d) => ({
    label: d.label,
    volume: unit === 'lbs' ? Math.round(d.volumeKg * 2.2046226218) : Math.round(d.volumeKg),
    rawKg: d.volumeKg,
    workouts: d.workouts,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="weeklyVolGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#c8f135" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#c8f135" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(_val, _name, item) => [
              `${formatVolume(item.payload.rawKg, unit)} (${item.payload.workouts} sessions)`,
              'Weekly Volume',
            ]}
          />
          <Area
            type="monotone"
            dataKey="volume"
            stroke="#c8f135"
            strokeWidth={2.5}
            fill="url(#weeklyVolGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export const ConsistencyChart: React.FC<{
  data: Array<{ label: string; workouts: number; restDaysLogged: number }>;
}> = ({ data }) => (
  <div className="h-56 w-full">
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis dataKey="label" tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fill: '#8b968b', fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        <Bar dataKey="workouts" name="Workouts" fill="#c8f135" radius={[6, 6, 0, 0]} maxBarSize={36} />
        <Bar dataKey="restDaysLogged" name="Rest Days" fill="#38bdf8" radius={[6, 6, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  </div>
);
