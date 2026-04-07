// src/app/(volunteer)/training/index.tsx
import React, { useCallback } from 'react';
import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useTraining } from '@/hooks/useTraining';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';
import type { PortalCourse } from '@/hooks/useTraining';

const CourseCard = React.memo(function CourseCard({ course, onPress }: { course: PortalCourse; onPress: () => void }) {
  const brand = useBrandColors();
  const total = course.sections.length;
  const done = course.completedSections.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const overdue = course.dueDate && !course.completed && new Date(course.dueDate) < new Date();
  const borderColor = course.completed ? colors.success[500] : overdue ? colors.danger[500] : colors.neutral[200];

  return (
    <TouchableOpacity style={[styles.card, { borderColor }]} onPress={onPress}>
      <View style={[styles.colorStripe, { backgroundColor: course.color }]} />
      <View style={styles.cardBody}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle} numberOfLines={2}>{course.title}</Text>
          {course.completed && <Text style={styles.doneBadge}>✓ Done</Text>}
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>{course.category}</Text>
          {course.estimatedMinutes > 0 && <Text style={styles.metaText}>· {course.estimatedMinutes} min</Text>}
          {course.dueDate && (
            <Text style={[styles.metaText, overdue ? styles.overdue : null]}>
              · Due {new Date(course.dueDate + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </Text>
          )}
        </View>
        {total > 0 && (
          <>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: course.completed ? colors.success[500] : brand.primary['500'] }]} />
            </View>
            <Text style={styles.progressLabel}>
              {course.completed ? 'Completed' : done === 0 ? `${total} section${total !== 1 ? 's' : ''}` : `${done} / ${total} sections`}
            </Text>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
});

export default function TrainingScreen() {
  const brand = useBrandColors();
  const { data: courses, isLoading, refetch, isRefetching } = useTraining();

  const renderItem = useCallback(({ item }: { item: PortalCourse }) => (
    <CourseCard course={item} onPress={() => router.push({ pathname: '/(volunteer)/training/[id]', params: { id: item.id } })} />
  ), []);

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={brand.primary['600']} />;

  return (
    <FlatList
      data={courses ?? []}
      keyExtractor={c => c.id}
      contentContainerStyle={styles.list}
      onRefresh={refetch}
      refreshing={isRefetching}
      renderItem={renderItem}
      ListHeaderComponent={<Text style={styles.heading}>Training</Text>}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>🎓</Text>
          <Text style={styles.emptyTitle}>No training assigned</Text>
          <Text style={styles.emptySub}>Your organization will post courses here.</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  list:          { padding: spacing.md, gap: spacing.sm },
  heading:       { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.xs },
  card:          { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1.5, flexDirection: 'row', overflow: 'hidden' },
  colorStripe:   { width: 4 },
  cardBody:      { flex: 1, padding: spacing.md, gap: spacing.xs },
  cardHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  cardTitle:     { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  doneBadge:     { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.success[600] },
  metaRow:       { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  metaText:      { fontSize: fontSize.xs, color: colors.neutral[500] },
  overdue:       { color: colors.danger[500], fontWeight: fontWeight.semibold },
  progressBar:   { height: 4, backgroundColor: colors.neutral[200], borderRadius: radius.full, overflow: 'hidden', marginTop: spacing.xs },
  progressFill:  { height: '100%', borderRadius: radius.full },
  progressLabel: { fontSize: fontSize.xs, color: colors.neutral[400] },
  empty:         { alignItems: 'center', paddingVertical: spacing.xl * 2 },
  emptyIcon:     { fontSize: 40, marginBottom: spacing.sm },
  emptyTitle:    { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[700] },
  emptySub:      { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: 4 },
});
