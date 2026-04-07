import { useState } from 'react';
import { View, FlatList, TextInput, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Search } from 'lucide-react-native';
import { VolunteerCard } from '@/components/VolunteerCard';
import { useVolunteers } from '@/hooks/useVolunteers';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';

export default function VolunteersScreen() {
  const [search, setSearch] = useState('');
  const { data, isLoading, refetch, isRefetching } = useVolunteers(search ? { search } : undefined);

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <Search size={16} color={colors.neutral[400]} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search volunteers…"
          placeholderTextColor={colors.neutral[400]}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(v) => v.id}
          renderItem={({ item }) => (
            <VolunteerCard
              volunteer={item}
              onPress={() => router.push(`/(admin)/volunteers/${item.id}`)}
            />
          )}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={<Text style={styles.empty}>No volunteers found.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: colors.neutral[100] },
  searchRow:   { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', margin: spacing.md, borderRadius: radius.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.neutral[200] },
  searchIcon:  { marginRight: spacing.sm },
  searchInput: { flex: 1, paddingVertical: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  list:        { padding: spacing.md, paddingTop: 0 },
  empty:       { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
