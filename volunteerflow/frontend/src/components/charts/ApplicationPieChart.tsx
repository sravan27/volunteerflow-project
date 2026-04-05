import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { useIsDark } from '@/lib/chartUtils';

interface PieEntry {
  name: string;
  value: number;
  color: string;
}

interface Props {
  data: PieEntry[];
}

const RADIAN = Math.PI / 180;

function renderLabel({ cx, cy, midAngle, innerRadius, outerRadius, percent }: {
  cx: number; cy: number; midAngle: number;
  innerRadius: number; outerRadius: number; percent: number;
}) {
  if (percent < 0.05) return null; // skip labels on very small slices
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={600}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export default function ApplicationPieChart({ data }: Props) {
  const dark = useIsDark();
  const total = data.reduce((s, d) => s + d.value, 0);
  const summary = data.map(d => `${d.name}: ${d.value}`).join(', ');
  return (
    <div role="img" aria-label={`Application status distribution — ${summary} (${total} total)`}>
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          dataKey="value"
          labelLine={false}
          label={renderLabel}
        >
          {data.map((entry, i) => (
            <Cell key={`cell-${entry.name}`} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: dark ? '#262626' : '#fff',
            border: `1px solid ${dark ? '#404040' : '#e5e7eb'}`,
            borderRadius: '10px',
            fontSize: '13px',
            color: dark ? '#f5f5f5' : '#171717',
            boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
          }}
          labelStyle={{ fontWeight: 600, marginBottom: 2 }}
          formatter={(value: number, name: string) => [value, name]}
        />
      </PieChart>
    </ResponsiveContainer>
    </div>
  );
}
