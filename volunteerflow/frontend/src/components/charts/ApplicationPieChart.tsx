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

export default function ApplicationPieChart({ data }: Props) {
  const dark = useIsDark();
  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          labelLine={false}
          label={({ name, percent }: { name: string; percent: number }) =>
            `${name} ${(percent * 100).toFixed(0)}%`
          }
          outerRadius={100}
          dataKey="value"
        >
          {data.map((entry, i) => (
            <Cell key={`cell-${i}`} fill={entry.color} />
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
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
