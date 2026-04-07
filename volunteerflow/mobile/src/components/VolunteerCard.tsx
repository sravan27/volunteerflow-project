import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { Volunteer } from '@vf/shared/types/volunteer';

interface VolunteerCardProps {
  volunteer: Volunteer;
  onPress: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  active:   colors.success[600],
  inactive: colors.neutral[400],
  pending:  colors.warning[600],
};

export function VolunteerCard({ volunteer, onPress }: VolunteerCardProps) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} accessibilityRole="button">
      <View style={styles.row}>
        <View style={styles.info}>
          <Text style={styles.name}>{formatName(volunteer.firstName, volunteer.lastName)}</Text>
          <Text style={styles.email}>{volunteer.email}</Text>
        </View>
        <View style={styles.right}>
          <Text style={[styles.status, { color: STATUS_COLOR[volunteer.status] ?? colors.neutral[500] }]}>
            {volunteer.status}
          </Text>
          <ChevronRight size={16} color={colors.neutral[400]} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:   { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  info:   { flex: 1 },
  name:   { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  email:  { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  right:  { flexDirection: 'row', alignItems: 'center', gap: 4 },
  status: { fontSize: fontSize.xs, textTransform: 'capitalize' },
});
