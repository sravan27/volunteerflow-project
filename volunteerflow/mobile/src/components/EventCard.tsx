import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Calendar, ChevronRight } from 'lucide-react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';
import type { VFEvent } from '@vf/shared/types/event';

interface EventCardProps {
  event: VFEvent;
  onPress: () => void;
}

const STATUS_BG: Record<string, string> = {
  published: colors.success[50],
  upcoming:  colors.primary[50] ?? '#f0f9ff',
  active:    colors.success[50],
  completed: colors.neutral[100],
  cancelled: colors.danger[50],
  draft:     colors.neutral[100],
};

const STATUS_TEXT: Record<string, string> = {
  published: colors.success[700],
  upcoming:  colors.primary[700],
  active:    colors.success[700],
  completed: colors.neutral[500],
  cancelled: colors.danger[700],
  draft:     colors.neutral[500],
};

export function EventCard({ event, onPress }: EventCardProps) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} accessibilityRole="button">
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>{event.title}</Text>
        <View style={[styles.badge, { backgroundColor: STATUS_BG[event.status] ?? colors.neutral[100] }]}>
          <Text style={[styles.badgeText, { color: STATUS_TEXT[event.status] ?? colors.neutral[500] }]}>
            {event.status}
          </Text>
        </View>
      </View>
      <View style={styles.meta}>
        <Calendar size={14} color={colors.neutral[400]} />
        <Text style={styles.metaText}>{formatDate(event.startDate)}</Text>
        <Text style={styles.metaDivider}>·</Text>
        <Text style={styles.metaText}>{event.participantCount} volunteers</Text>
        <ChevronRight size={16} color={colors.neutral[300]} style={styles.chevron} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:        { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  title:       { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900], flex: 1, marginRight: spacing.sm },
  badge:       { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  badgeText:   { fontSize: fontSize.xs, textTransform: 'capitalize', fontWeight: '600' },
  meta:        { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText:    { fontSize: fontSize.sm, color: colors.neutral[500] },
  metaDivider: { color: colors.neutral[300] },
  chevron:     { marginLeft: 'auto' },
});
