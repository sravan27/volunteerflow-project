import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatDate, formatHours } from '@vf/shared/utils/format';
import type { HoursEntry } from '@vf/shared/types/hours';

interface HoursRowProps {
  entry: HoursEntry;
}

const STATUS_COLOR: Record<HoursEntry['status'], string> = {
  confirmed: colors.success[600],
  pending:   colors.warning[600],
  flagged:   colors.danger[600],
};

export function HoursRow({ entry }: HoursRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <Text style={styles.name}>{entry.volunteer_name}</Text>
        <Text style={styles.meta}>{formatDate(entry.date)}{entry.event_name ? ` · ${entry.event_name}` : ''}</Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.hours}>{formatHours(entry.hours_logged)}</Text>
        <Text style={[styles.status, { color: STATUS_COLOR[entry.status] }]}>{entry.status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.neutral[100] },
  info:   { flex: 1 },
  name:   { fontSize: fontSize.base, color: colors.neutral[900], fontWeight: '500' },
  meta:   { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: 2 },
  right:  { alignItems: 'flex-end' },
  hours:  { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[800] },
  status: { fontSize: fontSize.xs, textTransform: 'capitalize', marginTop: 2 },
});
