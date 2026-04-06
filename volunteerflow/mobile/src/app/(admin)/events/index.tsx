import { useState } from 'react';
import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { EventCard } from '@/components/EventCard';
import { useEvents } from '@/hooks/useEvents';
import { colors, spacing, fontSize } from '@vf/shared/design/tokens';

const STATUS_FILTERS = ['all', 'published', 'upcoming', 'active', 'completed'];

export default function EventsScreen() {
  const [statusFilter, setStatusFilter] = useState('all');
  const { data, isLoading, refetch, isRefetching } = useEvents(
    statusFilter !== 'all' ? { status: statusFilter } : undefined,
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={data ?? []}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <EventCard event={item} onPress={() => router.push(`/(admin)/events/${item.id}`)} />
        )}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isRefetching}
        ListHeaderComponent={
          <View style={styles.filters}>
            {STATUS_FILTERS.map((s) => (
              <Text
                key={s}
                style={[styles.chip, statusFilter === s && styles.chipActive]}
                onPress={() => setStatusFilter(s)}
              >
                {s}
              </Text>
            ))}
          </View>
        }
        ListEmptyComponent={
          isLoading
            ? <ActivityIndicator color={colors.primary[600]} style={{ marginTop: spacing.xl }} />
            : <Text style={styles.empty}>No events found.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  list:      { padding: spacing.md },
  filters:   { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip:      { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 999, backgroundColor: colors.neutral[200], color: colors.neutral[600], fontSize: fontSize.sm, textTransform: 'capitalize' },
  chipActive: { backgroundColor: colors.primary[600], color: '#fff' },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
