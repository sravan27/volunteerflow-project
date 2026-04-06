import { View, FlatList, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { HoursRow } from '@/components/HoursRow';
import { useHours, useApproveHours, useRejectHours } from '@/hooks/useHours';
import { colors, spacing, fontSize, radius } from '@vf/shared/design/tokens';
import type { HoursEntry } from '@vf/shared/types/hours';

export default function AdminHoursScreen() {
  const { data, isLoading, refetch, isRefetching } = useHours({ status: 'pending' });
  const approve = useApproveHours();
  const reject  = useRejectHours();

  function renderItem({ item }: { item: HoursEntry }) {
    return (
      <View style={styles.entryWrapper}>
        <HoursRow entry={item} />
        {item.status === 'pending' ? (
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.approveBtn]}
              onPress={() => approve.mutate(item.id)}
            >
              <Text style={styles.actionBtnText}>Approve</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, styles.rejectBtn]}
              onPress={() => reject.mutate(item.id)}
            >
              <Text style={styles.actionBtnText}>Reject</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>Pending Hours</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No pending hours entries.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: colors.neutral[100] },
  list:         { padding: spacing.md },
  heading:      { fontSize: fontSize.lg, fontWeight: '600', color: colors.neutral[900], marginBottom: spacing.md },
  entryWrapper: { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  actions:      { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  actionBtn:    { flex: 1, padding: spacing.sm, borderRadius: radius.md, alignItems: 'center' },
  approveBtn:   { backgroundColor: colors.success[600] },
  rejectBtn:    { backgroundColor: colors.danger[600] },
  actionBtnText:{ color: '#fff', fontSize: fontSize.sm, fontWeight: '600' },
  empty:        { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
