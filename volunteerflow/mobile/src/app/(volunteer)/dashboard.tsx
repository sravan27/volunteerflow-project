import { ScrollView, View, Text, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { EventCard } from '@/components/EventCard';
import { mobileFetcher } from '@/lib/fetcher';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { PortalEvent } from '@vf/shared/types/portal';

function useMyShifts() {
  return useQuery({
    queryKey: ['portal-my-shifts'],
    queryFn: () => mobileFetcher.get<PortalEvent[]>('/portal/my-shifts'),
  });
}

export default function VolunteerDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, refetch, isRefetching } = useMyShifts();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <Text style={styles.greeting}>
        Hello, {user ? formatName(user.firstName, user.lastName) : ''}
      </Text>
      <Text style={styles.sub}>Your upcoming shifts</Text>

      {isLoading ? (
        <ActivityIndicator color={colors.primary[600]} style={{ marginTop: spacing.xl }} />
      ) : (data ?? []).length === 0 ? (
        <Text style={styles.empty}>No upcoming shifts. Browse open shifts to sign up.</Text>
      ) : (
        (data ?? []).map((event) => (
          <EventCard
            key={event.id}
            event={{ ...event, status: 'upcoming', participantCount: event.participantCount ?? 0, shifts: event.shifts ?? [] }}
            onPress={() => router.push(`/(volunteer)/shifts/${event.id}`)}
          />
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.md },
  greeting:  { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  sub:       { fontSize: fontSize.base, color: colors.neutral[500], marginTop: 2, marginBottom: spacing.lg },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl, lineHeight: 22 },
});
