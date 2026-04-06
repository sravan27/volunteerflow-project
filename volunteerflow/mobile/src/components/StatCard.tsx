import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';

interface StatCardProps {
  label: string;
  value: string | number;
  color?: string;
}

export function StatCard({ label, value, color = colors.primary[600] }: StatCardProps) {
  return (
    <View style={styles.card}>
      <Text style={[styles.value, { color }]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card:  { flex: 1, backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, minHeight: 88, justifyContent: 'center' },
  value: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, marginBottom: 2 },
  label: { fontSize: fontSize.sm, color: colors.neutral[500] },
});
