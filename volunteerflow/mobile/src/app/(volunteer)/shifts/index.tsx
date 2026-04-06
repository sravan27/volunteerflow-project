import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { EventCard } from '@/components/EventCard';
import { useAvailableShifts } from '@/hooks/useShifts';
import { colors, spacing } from '@vf/shared/design/tokens';

export default function BrowseShiftsScreen() {
  const { data, isLoading, refetch, isRefetching } = useAvailableShifts();

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={({ item }) => (
            <EventCard
              event={{ ...item, status: 'published', participantCount: item.participantCount ?? 0, shifts: item.shifts ?? [] }}
              onPress={() => router.push(`/(volunteer)/shifts/${item.id}`)}
            />
          )}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={<Text style={styles.empty}>No open shifts available.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  list:      { padding: spacing.md },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
