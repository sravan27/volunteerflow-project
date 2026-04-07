// src/app/(volunteer)/surveys/index.tsx
import React, { useCallback } from 'react';
import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { ClipboardList } from 'lucide-react-native';
import { useSurveys } from '@/hooks/useSurveys';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import type { PortalSurvey } from '@/hooks/useSurveys';

interface SurveyRowProps {
  item: PortalSurvey;
}

const SurveyRow = React.memo(function SurveyRow({ item }: SurveyRowProps) {
  return (
    <TouchableOpacity style={styles.card} onPress={() => router.push({ pathname: '/(volunteer)/surveys/[id]', params: { id: item.id } })}>
      <View style={styles.cardRow}>
        <ClipboardList size={20} color={colors.primary[500]} />
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {item.description ? <Text style={styles.cardDesc} numberOfLines={2}>{item.description}</Text> : null}
          <Text style={styles.cardMeta}>{item.questions.length} question{item.questions.length !== 1 ? 's' : ''}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </View>
    </TouchableOpacity>
  );
});

export default function SurveysScreen() {
  const { data: surveys, isLoading, refetch, isRefetching } = useSurveys();

  const renderItem = useCallback(({ item }: { item: PortalSurvey }) => <SurveyRow item={item} />, []);

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={surveys ?? []}
          keyExtractor={s => s.id}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>Surveys</Text>}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>No pending surveys</Text>
            </View>
          }
          renderItem={renderItem}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: colors.neutral[100] },
  list:       { padding: spacing.md, gap: spacing.sm },
  heading:    { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.xs },
  card:       { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md },
  cardRow:    { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardInfo:   { flex: 1 },
  cardTitle:  { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  cardDesc:   { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  cardMeta:   { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 4 },
  chevron:    { fontSize: 20, color: colors.neutral[300] },
  empty:      { alignItems: 'center', paddingVertical: spacing.xl * 2 },
  emptyIcon:  { fontSize: 40, marginBottom: spacing.sm },
  emptyTitle: { fontSize: fontSize.base, color: colors.neutral[500] },
});
