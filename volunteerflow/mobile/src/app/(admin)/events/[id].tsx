import { ScrollView, View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Calendar, MapPin, Users } from 'lucide-react-native';
import { useEvent } from '@/hooks/useEvents';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event, isLoading } = useEvent(id);

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!event) return <View style={styles.center}><Text style={styles.empty}>Event not found.</Text></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{event.title}</Text>

      <View style={styles.meta}>
        {event.startDate ? (
          <View style={styles.metaRow}><Calendar size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{formatDate(event.startDate)}</Text></View>
        ) : null}
        {event.location ? (
          <View style={styles.metaRow}><MapPin size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{event.location}</Text></View>
        ) : null}
        <View style={styles.metaRow}><Users size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{event.participantCount} volunteers</Text></View>
      </View>

      {event.description ? <Text style={styles.description}>{event.description}</Text> : null}

      {event.shifts.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Shifts ({event.shifts.length})</Text>
          {event.shifts.map((shift) => (
            <View key={shift.id} style={styles.shift}>
              <Text style={styles.shiftName}>{shift.name}</Text>
              <Text style={styles.shiftMeta}>{shift.date} · {shift.startTime}–{shift.endTime}</Text>
              <Text style={styles.shiftCapacity}>{shift.signedUp}/{shift.capacity} filled</Text>
            </View>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: colors.neutral[100] },
  content:      { padding: spacing.lg },
  center:       { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title:        { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.md },
  meta:         { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.md },
  metaRow:      { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaText:     { fontSize: fontSize.sm, color: colors.neutral[600] },
  description:  { fontSize: fontSize.base, color: colors.neutral[700], marginBottom: spacing.lg, lineHeight: 22 },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  shift:        { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  shiftName:    { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  shiftMeta:    { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  shiftCapacity:{ fontSize: fontSize.sm, color: colors.primary[600], marginTop: 4 },
  empty:        { color: colors.neutral[400] },
});
