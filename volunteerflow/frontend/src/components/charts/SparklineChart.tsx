import { LineChart, Line, XAxis, ResponsiveContainer, Tooltip } from 'recharts';
import { usePrimaryColor, useIsDark } from '@/lib/chartUtils';

interface Props {
  data: { hours: number }[];
}

export default function SparklineChart({ data }: Props) {
  const color = usePrimaryColor();
  const dark = useIsDark();
  return (
    <div role="img" aria-label="Volunteer hours trend over the last 6 months">
    <ResponsiveContainer width="100%" height={48}>
      <LineChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        {/* Hidden XAxis makes the Tooltip label show the month name instead of the array index */}
        <XAxis dataKey="month" hide />
        <Line type="monotone" dataKey="hours" stroke={color} strokeWidth={2} dot={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: dark ? '#262626' : '#fff',
            border: `1px solid ${dark ? '#404040' : '#e5e7eb'}`,
            borderRadius: '8px',
            fontSize: '12px',
            color: dark ? '#f5f5f5' : '#171717',
            padding: '4px 8px',
          }}
          itemStyle={{ color }}
          cursor={{ stroke: color, strokeWidth: 1, strokeDasharray: '4 2' }}
          formatter={(value: number) => [`${value} hrs`, 'Hours']}
        />
      </LineChart>
    </ResponsiveContainer>
    </div>
  );
}
