import { ScrollView, View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Mail, Phone, MapPin, Clock } from 'lucide-react-native';
import { useVolunteer } from '@/hooks/useVolunteers';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName, formatDate, formatHours } from '@vf/shared/utils/format';

export default function VolunteerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: volunteer, isLoading } = useVolunteer(id);

  if (isLoading) {
    return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  }
  if (!volunteer) {
    return <View style={styles.center}><Text style={styles.empty}>Volunteer not found.</Text></View>;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.name}>{formatName(volunteer.firstName, volunteer.lastName)}</Text>
      <Text style={[styles.status, { color: volunteer.status === 'active' ? colors.success[600] : colors.neutral[400] }]}>
        {volunteer.status}
      </Text>

      <View style={styles.card}>
        {volunteer.email ? (
          <View style={styles.row}><Mail size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.email}</Text></View>
        ) : null}
        {volunteer.phone ? (
          <View style={styles.row}><Phone size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.phone}</Text></View>
        ) : null}
        {volunteer.location ? (
          <View style={styles.row}><MapPin size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.location}</Text></View>
        ) : null}
        {volunteer.totalHours !== undefined ? (
          <View style={styles.row}><Clock size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{formatHours(volunteer.totalHours)} logged</Text></View>
        ) : null}
      </View>

      {volunteer.joinDate ? (
        <Text style={styles.meta}>Joined {formatDate(volunteer.joinDate)}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.lg },
  center:    { flex: 1, justifyContent: 'center', alignItems: 'center' },
  name:      { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900] },
  status:    { fontSize: fontSize.sm, textTransform: 'capitalize', marginTop: 4, marginBottom: spacing.lg },
  card:      { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  row:       { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detail:    { fontSize: fontSize.base, color: colors.neutral[700] },
  meta:      { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: spacing.md, textAlign: 'center' },
  empty:     { color: colors.neutral[400] },
});
