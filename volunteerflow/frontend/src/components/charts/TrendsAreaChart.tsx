import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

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
  const name =
    dataKey === 'newVolunteers' ? 'New Volunteers' :
    dataKey === 'hours'         ? 'Hours Logged'   : 'Event Signups';

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity={0.18} />
            <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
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
          contentStyle={{ backgroundColor: 'var(--tooltip-bg, #fff)', border: '1px solid #e5e7eb', borderRadius: '10px', fontSize: '13px', boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}
          labelStyle={{ fontWeight: 600, marginBottom: 2 }}
          cursor={{ stroke: '#2563eb', strokeWidth: 1, strokeDasharray: '4 2' }}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke="#2563eb"
          strokeWidth={2.5}
          fill="url(#trendGrad)"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0, fill: '#2563eb' }}
          name={name}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
