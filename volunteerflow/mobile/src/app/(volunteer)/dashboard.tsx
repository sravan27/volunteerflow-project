// src/app/(volunteer)/dashboard.tsx
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, RefreshControl, TextInput } from 'react-native';
import { useState, useCallback } from 'react';
import { router } from 'expo-router';
import { ChevronDown, ChevronUp, Trophy, Target } from 'lucide-react-native';
import { useMySignups } from '@/hooks/useMySignups';
import { useAnnouncements } from '@/hooks/useAnnouncements';
import { useLeaderboard } from '@/hooks/useLeaderboard';
import { useGoals, useSetPersonalGoal } from '@/hooks/useGoals';
import { useTraining } from '@/hooks/useTraining';
import { useWaivers } from '@/hooks/useWaivers';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import { useBrandColors } from '@/context/BrandingContext';

function isUpcoming(dateStr: string | null): boolean {
  if (!dateStr) return true;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return dateStr.slice(0, 10) >= todayStr;
}

const PERIOD_LABELS: Record<string, string> = {
  this_month: 'this month',
  this_quarter: 'this quarter',
  this_year: 'this year',
  all_time: 'all time',
};

export default function HomeScreen() {
  const brand = useBrandColors();
  const user = useAuthStore((s) => s.user);
  const { data: signups, refetch: refetchSignups, isRefetching: r1 } = useMySignups();
  const { data: announcements, refetch: refetchAnn, isRefetching: r2 } = useAnnouncements();
  const { data: leaderboard, refetch: refetchLb, isRefetching: r3 } = useLeaderboard();
  const { data: goals, refetch: refetchGoals, isRefetching: r4 } = useGoals();
  const { data: courses } = useTraining();
  const { data: waivers } = useWaivers();

  const [expandedAnn, setExpandedAnn] = useState<string | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const setPersonalGoal = useSetPersonalGoal();

  const isRefreshing = r1 || r2 || r3 || r4;
  const onRefresh = useCallback(() => {
    refetchSignups();
    refetchAnn();
    refetchLb();
    refetchGoals();
  }, [refetchSignups, refetchAnn, refetchLb, refetchGoals]);

  const upcomingCount = (signups ?? []).filter(s => isUpcoming(s.start_date)).length;
  const pendingTraining = (courses ?? []).filter(c => !c.completed).length;
  const pendingWaivers = (waivers ?? []).filter(w => w.isRequired && !w.signed).length;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user ? (formatName(user.firstName, user.lastName) ?? '').split(' ')[0] ?? '' : '';

  const handleSaveGoal = useCallback(async () => {
    const val = goalInput === '' ? null : parseInt(goalInput, 10);
    if (val !== null && (isNaN(val) || val <= 0)) return;
    await setPersonalGoal.mutateAsync(val);
    setEditingGoal(false);
  }, [goalInput, setPersonalGoal]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
    >
      {/* Greeting hero */}
      <View style={[styles.hero, { backgroundColor: brand.header }]}>
        <Text style={[styles.heroGreeting, { color: brand.headerText }]}>{greeting}, {firstName}</Text>
        <Text style={[styles.heroSub, { color: brand.headerText + 'cc' }]}>{upcomingCount} upcoming shift{upcomingCount !== 1 ? 's' : ''}</Text>
      </View>

      {/* Action cards for pending items */}
      {(pendingWaivers > 0 || pendingTraining > 0) && (
        <View style={styles.actionRow}>
          {pendingWaivers > 0 && (
            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: colors.warning[50] }]}
              onPress={() => router.push('/(volunteer)/waivers')}
            >
              <Text style={[styles.actionCount, { color: colors.warning[700] }]}>{pendingWaivers}</Text>
              <Text style={[styles.actionLabel, { color: colors.warning[600] }]}>
                Waiver{pendingWaivers !== 1 ? 's' : ''} to sign
              </Text>
            </TouchableOpacity>
          )}
          {pendingTraining > 0 && (
            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: brand.primary['50'] }]}
              onPress={() => router.push('/(volunteer)/training')}
            >
              <Text style={[styles.actionCount, { color: brand.primary['700'] }]}>{pendingTraining}</Text>
              <Text style={[styles.actionLabel, { color: brand.primary['600'] }]}>
                Course{pendingTraining !== 1 ? 's' : ''} to complete
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Announcements */}
      {(announcements ?? []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Announcements</Text>
          {(announcements ?? []).map(ann => (
            <TouchableOpacity
              key={ann.id}
              style={styles.annCard}
              onPress={() => setExpandedAnn(expandedAnn === ann.id ? null : ann.id)}
            >
              <View style={styles.annHeader}>
                {ann.pinned && <Text style={styles.pinnedBadge}>📌</Text>}
                <Text style={styles.annTitle} numberOfLines={expandedAnn === ann.id ? undefined : 1}>
                  {ann.title}
                </Text>
                {expandedAnn === ann.id
                  ? <ChevronUp size={16} color={colors.neutral[400]} />
                  : <ChevronDown size={16} color={colors.neutral[400]} />
                }
              </View>
              {expandedAnn === ann.id && (
                <Text style={styles.annBody}>{ann.body}</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Goals */}
      {goals && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Goals</Text>

          {/* Personal goal */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.row}>
                <Target size={16} color={brand.primary['600']} />
                <Text style={styles.goalLabel}>My goal</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setEditingGoal(!editingGoal);
                  setGoalInput(goals.personalGoal !== null ? String(goals.personalGoal) : '');
                }}
              >
                <Text style={[styles.editLink, { color: brand.primary['600'] }]}>{editingGoal ? 'Cancel' : 'Edit'}</Text>
              </TouchableOpacity>
            </View>

            {editingGoal ? (
              <View style={styles.goalEditRow}>
                <TextInput
                  style={styles.goalEditInput}
                  value={goalInput}
                  onChangeText={setGoalInput}
                  placeholder="Hours target"
                  keyboardType="number-pad"
                  placeholderTextColor={colors.neutral[400]}
                />
                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: brand.primary['600'] }, setPersonalGoal.isPending && styles.btnDisabled]}
                  onPress={handleSaveGoal}
                  disabled={setPersonalGoal.isPending}
                >
                  <Text style={styles.saveBtnText}>Save</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={[styles.goalValue, { color: brand.primary['600'] }]}>
                {goals.myHours}h {goals.personalGoal ? `/ ${goals.personalGoal}h` : 'logged'}
              </Text>
            )}

            {(goals.personalGoal ?? 0) > 0 && !editingGoal && (
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(100, Math.round((goals.myHours / goals.personalGoal!) * 100))}%`, backgroundColor: brand.primary['500'] },
                  ]}
                />
              </View>
            )}
          </View>

          {/* Org goals */}
          {(goals.orgGoals ?? []).map(g => {
            const pct = g.targetHours > 0
              ? Math.min(100, Math.round((g.currentHours / g.targetHours) * 100))
              : 0;
            return (
              <View key={g.id} style={styles.card}>
                <Text style={styles.goalLabel}>{g.title}</Text>
                <Text style={styles.goalSub}>
                  {g.currentHours}h / {g.targetHours}h — {PERIOD_LABELS[g.period] ?? g.period}
                </Text>
                <View style={styles.progressBar}>
                  <View
                    style={[styles.progressFillSuccess, { width: `${pct}%` }]}
                  />
                </View>
                <Text style={styles.goalPct}>{pct}%</Text>
              </View>
            );
          })}
        </View>
      )}

      {/* Leaderboard */}
      {leaderboard && leaderboard.entries.length > 0 && (
        <View style={styles.section}>
          <View style={styles.row}>
            <Trophy size={16} color={colors.warning[500]} />
            <Text style={styles.sectionTitle}>Leaderboard</Text>
          </View>
          {leaderboard.entries.map(entry => (
            <View key={entry.id} style={[styles.lbRow, entry.isYou && { backgroundColor: brand.primary['50'] }]}>
              <Text style={styles.lbRank}>#{entry.rank}</Text>
              <View style={[styles.lbAvatar, { backgroundColor: brand.primary['100'] }]}>
                <Text style={[styles.lbAvatarText, { color: brand.primary['700'] }]}>
                  {(entry.name ?? '').split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() || '?'}
                </Text>
              </View>
              <Text style={[styles.lbName, entry.isYou && { fontWeight: fontWeight.semibold, color: brand.primary['700'] }]} numberOfLines={1}>
                {entry.isYou ? 'You' : entry.name}
              </Text>
              <Text style={styles.lbHours}>{entry.hours}h</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: colors.neutral[100] },
  content:      { padding: spacing.md, gap: spacing.md },
  hero:         { backgroundColor: colors.primary[600], borderRadius: radius.xl, padding: spacing.lg },
  heroGreeting: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: '#fff' },
  heroSub:      { fontSize: fontSize.sm, color: colors.primary[200] ?? '#bae6fd', marginTop: 4 },
  section:      { gap: spacing.sm },
  sectionTitle: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  card:         { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  row:          { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionRow:    { flexDirection: 'row', gap: spacing.sm },
  actionCard:   { flex: 1, borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  actionCount:  { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  actionLabel:  { fontSize: fontSize.xs, textAlign: 'center', marginTop: 2 },
  annCard:      { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md },
  annHeader:    { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pinnedBadge:  { fontSize: fontSize.sm },
  annTitle:     { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  annBody:      { fontSize: fontSize.sm, color: colors.neutral[600], marginTop: spacing.sm, lineHeight: 20 },
  goalLabel:    { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  goalSub:      { fontSize: fontSize.xs, color: colors.neutral[500] },
  goalValue:    { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.primary[600] },
  goalPct:      { fontSize: fontSize.xs, color: colors.neutral[400], textAlign: 'right' },
  goalEditRow:  { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  goalEditInput:{ flex: 1, borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.sm, fontSize: fontSize.base, color: colors.neutral[900] },
  editLink:     { fontSize: fontSize.sm, color: colors.primary[600] },
  saveBtn:      { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  saveBtnText:  { color: '#fff', fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  btnDisabled:  { opacity: 0.6 },
  progressBar:  { height: 6, backgroundColor: colors.neutral[200], borderRadius: radius.full, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary[500], borderRadius: radius.full },
  progressFillSuccess: { height: '100%', backgroundColor: colors.success[500], borderRadius: radius.full },
  lbRow:        { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lbRowYou:     { backgroundColor: colors.primary[50] },
  lbRank:       { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.neutral[400], width: 28 },
  lbAvatar:     { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center' },
  lbAvatarText: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary[700] },
  lbName:       { flex: 1, fontSize: fontSize.sm, color: colors.neutral[700] },
  lbNameYou:    { fontWeight: fontWeight.semibold, color: colors.primary[700] },
  lbHours:      { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[600] },
});
