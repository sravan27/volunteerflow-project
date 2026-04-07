import { ScrollView, View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Calendar, MapPin, Clock } from 'lucide-react-native';
import { usePortalEvent, useSignupShift, useWithdrawShift } from '@/hooks/useShifts';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';
import type { EventShift } from '@vf/shared/types/event';

export default function ShiftDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event, isLoading } = usePortalEvent(id);
  const signup   = useSignupShift();
  const withdraw = useWithdrawShift();

  function handleSignup(shift: EventShift) {
    Alert.alert('Sign Up', `Sign up for ${shift.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Up', onPress: () => signup.mutate(shift.id) },
    ]);
  }

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!event) return <View style={styles.center}><Text style={styles.empty}>Event not found.</Text></View>;

  const shifts = event.shifts ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{event.title}</Text>

      <View style={styles.card}>
        {event.startDate ? (
          <View style={styles.row}><Calendar size={15} color={colors.neutral[400]} /><Text style={styles.rowText}>{formatDate(event.startDate)}</Text></View>
        ) : null}
        {event.location ? (
          <View style={styles.row}><MapPin size={15} color={colors.neutral[400]} /><Text style={styles.rowText}>{event.location}</Text></View>
        ) : null}
        {event.spotsAvailable !== undefined ? (
          <View style={styles.row}>
            <Clock size={15} color={colors.neutral[400]} />
            <Text style={styles.rowText}>{event.spotsAvailable} spots available</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Available Shifts</Text>
      {shifts.map((shift) => {
        const full = shift.signedUp >= shift.capacity;
        return (
          <View key={shift.id} style={styles.shift}>
            <View style={styles.shiftInfo}>
              <Text style={styles.shiftName}>{shift.name}</Text>
              <Text style={styles.shiftTime}>{shift.startTime}–{shift.endTime}</Text>
              <Text style={styles.shiftCap}>{shift.signedUp}/{shift.capacity} filled</Text>
            </View>
            <TouchableOpacity
              style={[styles.signupBtn, full && styles.signupBtnDisabled]}
              onPress={() => handleSignup(shift)}
              disabled={full || signup.isPending}
            >
              <Text style={styles.signupBtnText}>{full ? 'Full' : 'Sign Up'}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:         { flex: 1, backgroundColor: colors.neutral[100] },
  content:           { padding: spacing.lg },
  center:            { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title:             { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.md },
  card:              { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.lg },
  row:               { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowText:           { fontSize: fontSize.sm, color: colors.neutral[600] },
  sectionTitle:      { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  shift:             { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shiftInfo:         { flex: 1 },
  shiftName:         { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  shiftTime:         { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  shiftCap:          { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 2 },
  signupBtn:         { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  signupBtnDisabled: { backgroundColor: colors.neutral[300] },
  signupBtnText:     { color: '#fff', fontSize: fontSize.sm, fontWeight: '600' },
  empty:             { color: colors.neutral[400] },
});
