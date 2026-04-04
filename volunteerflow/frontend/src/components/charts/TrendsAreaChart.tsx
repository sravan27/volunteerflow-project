import { useId } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { usePrimaryColor, useIsDark } from '@/lib/chartUtils';

interface TrendsMonth {
  month: string;
  newVolunteers: number;
  hours: number;
  signups: number;
}

interface Props {
  data: TrendsMonth[];
  dataKey: 'newVolunteers' | 'hours' | 'signups';
}

export default function TrendsAreaChart({ data, dataKey }: Props) {
  const gradId = useId();
  const color = usePrimaryColor();
  const dark = useIsDark();

  const name =
    dataKey === 'newVolunteers' ? 'New Volunteers' :
    dataKey === 'hours'         ? 'Hours Logged'   : 'Event Signups';

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="currentColor"
          className="text-neutral-100 dark:text-neutral-700"
          vertical={false}
        />
        <XAxis
          dataKey="month"
          tick={{ fontSize: 11, fill: 'currentColor' }}
          className="text-neutral-400"
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'currentColor' }}
          className="text-neutral-400"
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: dark ? '#262626' : '#fff',
            border: `1px solid ${dark ? '#404040' : '#e5e7eb'}`,
            borderRadius: '10px',
            fontSize: '13px',
            color: dark ? '#f5f5f5' : '#171717',
            boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
          }}
          labelStyle={{ fontWeight: 600, marginBottom: 2 }}
          cursor={{ stroke: color, strokeWidth: 1, strokeDasharray: '4 2' }}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          strokeWidth={2.5}
          fill={`url(#${gradId})`}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0, fill: color }}
          name={name}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
