import { LineChart, Line, ResponsiveContainer } from 'recharts';
import { usePrimaryColor } from '@/lib/chartUtils';

interface Props {
  data: { hours: number }[];
}

export default function SparklineChart({ data }: Props) {
  const color = usePrimaryColor();
  return (
    <ResponsiveContainer width="100%" height={48}>
      <LineChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        <Line type="monotone" dataKey="hours" stroke={color} strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
