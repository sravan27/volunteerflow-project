import { ScrollView, View, Text, StyleSheet, RefreshControl } from 'react-native';
import { StatCard } from '@/components/StatCard';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { colors, spacing, fontSize, fontWeight } from '@vf/shared/design/tokens';

export default function AdminDashboardScreen() {
  const { data, isLoading, refetch, isRefetching } = useDashboardStats();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <Text style={styles.heading}>Overview</Text>

      <View style={styles.grid}>
        <StatCard
          label="Volunteers"
          value={isLoading ? '…' : (data?.totalVolunteers ?? 0)}
          color={colors.primary[600]}
        />
        <StatCard
          label="Upcoming Events"
          value={isLoading ? '…' : (data?.upcomingEvents ?? 0)}
          color={colors.success[600]}
        />
      </View>
      <View style={styles.grid}>
        <StatCard
          label="Pending Apps"
          value={isLoading ? '…' : (data?.pendingApplications ?? 0)}
          color={colors.warning[600]}
        />
        <StatCard
          label="Total Hours"
          value={isLoading ? '…' : (data?.totalHours ?? 0).toLocaleString()}
          color={colors.neutral[700]}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.md, gap: spacing.sm },
  heading:   { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.sm },
  grid:      { flexDirection: 'row', gap: spacing.sm },
});
