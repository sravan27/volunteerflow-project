# Mobile Volunteer Feature Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the volunteer mobile app to full feature parity with the web volunteer portal by adding Home dashboard, My Events, Training, Waivers, Surveys, Chat, full Profile editing, and a scrollable tab bar.

**Architecture:** Each new screen is a self-contained Expo Router file under `src/app/(volunteer)/`. Data is fetched via React Query hooks in `src/hooks/` using `mobileFetcher` — identical endpoints to the web portal. The bottom nav is replaced with a custom scrollable `TabBar` component rendered via the Expo Router `tabBar` render prop.

**Tech Stack:** Expo Router v6, React Native 0.81, React Query v5, Zustand, lucide-react-native, socket.io-client, expo-secure-store, `@vf/shared` design tokens + types.

**Working directory for all tasks:** `volunteerflow/mobile/` inside the `feature-mobile-app` worktree.

---

## File Map

### New files
- `src/components/TabBar.tsx` — scrollable custom bottom tab bar
- `src/components/SignaturePad.tsx` — drawn signature via PanResponder
- `src/hooks/useMySignups.ts` — `/portal/my-signups`
- `src/hooks/useTraining.ts` — `/portal/training`
- `src/hooks/useWaivers.ts` — `/portal/waivers`
- `src/hooks/useSurveys.ts` — `/portal/surveys`
- `src/hooks/useAnnouncements.ts` — `/portal/my/announcements`
- `src/hooks/useLeaderboard.ts` — `/portal/leaderboard`
- `src/hooks/useGoals.ts` — `/portal/goals`
- `src/hooks/useProfile.ts` — `/portal/profile` + PUT mutation
- `src/hooks/useBadges.ts` — `/portal/my/badges`
- `src/hooks/useOrgChat.ts` — socket.io connection lifecycle
- `src/app/(volunteer)/my-events.tsx` — My Events screen
- `src/app/(volunteer)/training.tsx` — Training course list
- `src/app/(volunteer)/training/[id].tsx` — Course viewer (stack screen)
- `src/app/(volunteer)/training/_layout.tsx` — Stack layout for training
- `src/app/(volunteer)/waivers.tsx` — Waivers list + signing
- `src/app/(volunteer)/surveys.tsx` — Survey list
- `src/app/(volunteer)/surveys/[id].tsx` — Survey responder
- `src/app/(volunteer)/surveys/_layout.tsx` — Stack layout for surveys
- `src/app/(volunteer)/chat.tsx` — Org community chat

### Modified files
- `src/app/(volunteer)/_layout.tsx` — replace fixed tabs with scrollable custom TabBar
- `src/app/(volunteer)/dashboard.tsx` — expand Home with announcements, leaderboard, goals
- `src/app/(volunteer)/profile.tsx` — expand with full edit, badges, availability

---

## Task 1: Scrollable Custom Tab Bar

**Files:**
- Create: `src/components/TabBar.tsx`
- Modify: `src/app/(volunteer)/_layout.tsx`

- [ ] **Step 1: Create the TabBar component**

```tsx
// src/components/TabBar.tsx
import { useRef } from 'react';
import { View, ScrollView, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors, spacing, fontSize } from '@vf/shared/design/tokens';

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom }]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
          const isFocused = state.index === index;
          const Icon = options.tabBarIcon;
          const badgeCount = (options as { tabBarBadgeCount?: number }).tabBarBadgeCount ?? 0;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name);
          };

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
            >
              <View style={styles.iconWrap}>
                {Icon?.({ color: isFocused ? colors.primary[600] : colors.neutral[400], size: 22, focused: isFocused })}
                {badgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, { color: isFocused ? colors.primary[600] : colors.neutral[400] }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper:   { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  content:   { paddingHorizontal: spacing.xs },
  tab:       { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 4, minWidth: 64 },
  iconWrap:  { position: 'relative' },
  label:     { fontSize: fontSize.xs, marginTop: 3, fontWeight: '500' },
  badge:     { position: 'absolute', top: -4, right: -8, backgroundColor: colors.danger[500], borderRadius: 9999, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
});
```

- [ ] **Step 2: Replace `_layout.tsx` with scrollable tab bar and all 9 tabs**

```tsx
// src/app/(volunteer)/_layout.tsx
import { Tabs } from 'expo-router';
import { House, Calendar, CheckSquare, Clock, BookOpen, FileText, ClipboardList, MessageSquare, User } from 'lucide-react-native';
import { TabBar } from '@/components/TabBar';
import { useWaivers } from '@/hooks/useWaivers';
import { useSurveys } from '@/hooks/useSurveys';

function usePendingCounts() {
  const { data: waivers } = useWaivers();
  const { data: surveys } = useSurveys();
  const pendingWaivers = (waivers ?? []).filter(w => w.isRequired && !w.signed).length;
  const pendingSurveys = (surveys ?? []).length;
  return { pendingWaivers, pendingSurveys };
}

export default function VolunteerLayout() {
  const { pendingWaivers, pendingSurveys } = usePendingCounts();

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: '#171717',
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Home', tabBarLabel: 'Home', tabBarIcon: ({ color, size }) => <House size={size} color={color} /> }} />
      <Tabs.Screen name="events" options={{ title: 'Events', tabBarLabel: 'Events', tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} /> }} />
      <Tabs.Screen name="my-events" options={{ title: 'My Events', tabBarLabel: 'My Events', tabBarIcon: ({ color, size }) => <CheckSquare size={size} color={color} /> }} />
      <Tabs.Screen name="hours" options={{ title: 'Hours', tabBarLabel: 'Hours', tabBarIcon: ({ color, size }) => <Clock size={size} color={color} /> }} />
      <Tabs.Screen name="training" options={{ title: 'Training', tabBarLabel: 'Training', tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} /> }} />
      <Tabs.Screen name="waivers" options={{ title: 'Waivers', tabBarLabel: 'Waivers', tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />, tabBarBadgeCount: pendingWaivers } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="surveys" options={{ title: 'Surveys', tabBarLabel: 'Surveys', tabBarIcon: ({ color, size }) => <ClipboardList size={size} color={color} />, tabBarBadgeCount: pendingSurveys } as Parameters<typeof Tabs.Screen>[0]['options']} />
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarLabel: 'Chat', tabBarIcon: ({ color, size }) => <MessageSquare size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarLabel: 'Profile', tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />
      <Tabs.Screen name="shifts" options={{ href: null }} />
    </Tabs>
  );
}
```

- [ ] **Step 3: Create stub hooks so the layout compiles (will be filled in later tasks)**

```ts
// src/hooks/useWaivers.ts
import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalWaiver {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  signed: boolean;
  signedAt: string | null;
  signedVersion: number | null;
  requireSignature: boolean;
  requireDate: boolean;
}

export function useWaivers() {
  return useQuery({
    queryKey: ['portal-waivers'],
    queryFn: () => mobileFetcher.get<PortalWaiver[]>('/portal/waivers'),
  });
}
```

```ts
// src/hooks/useSurveys.ts
import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface SurveyQuestion {
  id: string;
  type: 'rating' | 'text' | 'yes_no' | 'choice';
  question: string;
  options?: string[];
  required: boolean;
}

export interface PortalSurvey {
  id: string;
  title: string;
  description: string;
  questions: SurveyQuestion[];
  createdAt: string;
}

export function useSurveys() {
  return useQuery({
    queryKey: ['portal-surveys'],
    queryFn: () => mobileFetcher.get<PortalSurvey[]>('/portal/surveys'),
  });
}
```

- [ ] **Step 4: Run the bundler and confirm no compilation errors**

```bash
npx expo start --clear
```

Expected: bundles successfully, 9 tabs visible in scrollable bar.

- [ ] **Step 5: Commit**

```bash
git add src/components/TabBar.tsx src/app/(volunteer)/_layout.tsx src/hooks/useWaivers.ts src/hooks/useSurveys.ts
git commit -m "feat(mobile): scrollable 9-tab bar for volunteer layout"
```

---

## Task 2: Data Hooks

**Files:**
- Create: `src/hooks/useMySignups.ts`
- Create: `src/hooks/useTraining.ts`
- Create: `src/hooks/useAnnouncements.ts`
- Create: `src/hooks/useLeaderboard.ts`
- Create: `src/hooks/useGoals.ts`
- Create: `src/hooks/useProfile.ts`
- Create: `src/hooks/useBadges.ts`

- [ ] **Step 1: Create `useMySignups`**

```ts
// src/hooks/useMySignups.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalSignup {
  id: string;
  event_id: string;
  shift_id: string | null;
  status: string;
  waitlist_position: number | null;
  title: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  category: string;
  description: string;
  shift_name?: string | null;
  shift_date?: string | null;
  shift_start_time?: string | null;
  shift_end_time?: string | null;
}

export function useMySignups() {
  return useQuery({
    queryKey: ['portal-my-signups'],
    queryFn: () => mobileFetcher.get<PortalSignup[]>('/portal/my-signups'),
  });
}

export function useCancelSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, shiftId }: { eventId: string; shiftId?: string }) => {
      const qs = shiftId ? `?shiftId=${encodeURIComponent(shiftId)}` : '';
      return mobileFetcher.delete(`/portal/signup/${eventId}${qs}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-my-signups'] });
      qc.invalidateQueries({ queryKey: ['portal-available-shifts'] });
    },
  });
}

export function useRequestSwap() {
  return useMutation({
    mutationFn: (payload: { eventId: string; shiftId: string; reason: string }) =>
      mobileFetcher.post('/portal/swap-requests', payload),
  });
}
```

- [ ] **Step 2: Create `useTraining`**

```ts
// src/hooks/useTraining.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface QuizQuestion {
  id: string;
  type: 'multiple-choice' | 'true-false' | 'short-answer';
  question: string;
  options?: string[];
  required: boolean;
}

export interface FormField {
  id: string;
  type: 'text' | 'textarea' | 'select' | 'checkbox' | 'date';
  label: string;
  placeholder?: string;
  options?: string[];
  required: boolean;
}

export interface TrainingSection {
  id: string;
  title: string;
  type: 'text' | 'video' | 'file' | 'quiz' | 'form';
  content?: string;
  videoUrl?: string;
  videoCaption?: string;
  filePrompt?: string;
  fileTypes?: string;
  questions?: QuizQuestion[];
  fields?: FormField[];
  required: boolean;
}

export interface PortalCourse {
  id: string;
  title: string;
  description: string;
  category: string;
  color: string;
  estimatedMinutes: number;
  sections: TrainingSection[];
  dueDate: string | null;
  completedSections: string[];
  completed: boolean;
}

export function useTraining() {
  return useQuery({
    queryKey: ['portal-training'],
    queryFn: () => mobileFetcher.get<PortalCourse[]>('/portal/training'),
  });
}

export function useMarkSectionComplete() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { courseId: string; sectionId: string }) =>
      mobileFetcher.post('/portal/training/progress', payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-training'] }),
  });
}

export function useMarkCourseComplete() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (courseId: string) =>
      mobileFetcher.post('/portal/training/complete', { courseId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-training'] }),
  });
}
```

- [ ] **Step 3: Create `useAnnouncements`, `useLeaderboard`, `useGoals`**

```ts
// src/hooks/useAnnouncements.ts
import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export function useAnnouncements() {
  return useQuery({
    queryKey: ['portal-announcements'],
    queryFn: () => mobileFetcher.get<PortalAnnouncement[]>('/portal/my/announcements'),
  });
}
```

```ts
// src/hooks/useLeaderboard.ts
import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  avatar: string | null;
  hours: number;
  isYou: boolean;
}

export interface LeaderboardData {
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['portal-leaderboard'],
    queryFn: () => mobileFetcher.get<LeaderboardData>('/portal/leaderboard'),
  });
}
```

```ts
// src/hooks/useGoals.ts
import { useQuery, useMutation } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface OrgGoalProgress {
  id: string;
  title: string;
  targetHours: number;
  period: string;
  currentHours: number;
}

export interface GoalsData {
  orgGoals: OrgGoalProgress[];
  personalGoal: number | null;
  myHours: number;
}

export function useGoals() {
  return useQuery({
    queryKey: ['portal-goals'],
    queryFn: () => mobileFetcher.get<GoalsData>('/portal/goals'),
  });
}

export function useSetPersonalGoal() {
  return useMutation({
    mutationFn: (goal: number | null) =>
      mobileFetcher.put('/portal/profile/personal-goal', { goal }),
  });
}
```

- [ ] **Step 4: Create `useProfile` and `useBadges`**

```ts
// src/hooks/useProfile.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface Availability {
  days: string[];
  times: string[];
}

export interface VolunteerProfile {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  joinDate: string;
  hoursContributed: number;
  status: string;
  availability?: Availability | null;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
}

export function useProfile() {
  return useQuery({
    queryKey: ['portal-profile'],
    queryFn: () => mobileFetcher.get<VolunteerProfile>('/portal/profile'),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VolunteerProfile>) =>
      mobileFetcher.put('/portal/profile', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-profile'] }),
  });
}
```

```ts
// src/hooks/useBadges.ts
import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalBadge {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  note: string;
  issuedAt: string;
  expiresAt: string | null;
}

export function useBadges() {
  return useQuery({
    queryKey: ['portal-badges'],
    queryFn: () => mobileFetcher.get<PortalBadge[]>('/portal/my/badges'),
  });
}
```

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/
git commit -m "feat(mobile): add portal data hooks (signups, training, waivers, surveys, announcements, leaderboard, goals, profile, badges)"
```

---

## Task 3: Expanded Home Dashboard

**Files:**
- Modify: `src/app/(volunteer)/dashboard.tsx`

- [ ] **Step 1: Rewrite dashboard.tsx**

```tsx
// src/app/(volunteer)/dashboard.tsx
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { ChevronRight, ChevronDown, ChevronUp, Trophy, Target } from 'lucide-react-native';
import { useMySignups } from '@/hooks/useMySignups';
import { useAnnouncements } from '@/hooks/useAnnouncements';
import { useLeaderboard } from '@/hooks/useLeaderboard';
import { useGoals, useSetPersonalGoal } from '@/hooks/useGoals';
import { useTraining } from '@/hooks/useTraining';
import { useWaivers } from '@/hooks/useWaivers';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';

function isUpcoming(dateStr: string | null): boolean {
  if (!dateStr) return true;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return dateStr.slice(0, 10) >= todayStr;
}

export default function HomeScreen() {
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
  const onRefresh = () => { refetchSignups(); refetchAnn(); refetchLb(); refetchGoals(); };

  const upcomingCount = (signups ?? []).filter(s => isUpcoming(s.start_date)).length;
  const pendingTraining = (courses ?? []).filter(c => !c.completed).length;
  const pendingWaivers = (waivers ?? []).filter(w => w.isRequired && !w.signed).length;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user ? formatName(user.firstName, user.lastName).split(' ')[0] : '';

  const PERIOD_LABELS: Record<string, string> = {
    this_month: 'this month', this_quarter: 'this quarter',
    this_year: 'this year', all_time: 'all time',
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
    >
      {/* Greeting hero */}
      <View style={styles.hero}>
        <Text style={styles.heroGreeting}>{greeting}, {firstName}</Text>
        <Text style={styles.heroSub}>{upcomingCount} upcoming shift{upcomingCount !== 1 ? 's' : ''}</Text>
      </View>

      {/* Action cards for pending items */}
      {(pendingWaivers > 0 || pendingTraining > 0) && (
        <View style={styles.actionRow}>
          {pendingWaivers > 0 && (
            <TouchableOpacity style={[styles.actionCard, { backgroundColor: colors.warning[50] }]} onPress={() => router.push('/(volunteer)/waivers')}>
              <Text style={[styles.actionCount, { color: colors.warning[700] }]}>{pendingWaivers}</Text>
              <Text style={[styles.actionLabel, { color: colors.warning[600] }]}>Waiver{pendingWaivers !== 1 ? 's' : ''} to sign</Text>
            </TouchableOpacity>
          )}
          {pendingTraining > 0 && (
            <TouchableOpacity style={[styles.actionCard, { backgroundColor: colors.primary[50] }]} onPress={() => router.push('/(volunteer)/training')}>
              <Text style={[styles.actionCount, { color: colors.primary[700] }]}>{pendingTraining}</Text>
              <Text style={[styles.actionLabel, { color: colors.primary[600] }]}>Course{pendingTraining !== 1 ? 's' : ''} to complete</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Announcements */}
      {(announcements ?? []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Announcements</Text>
          {(announcements ?? []).map(ann => (
            <TouchableOpacity key={ann.id} style={styles.annCard} onPress={() => setExpandedAnn(expandedAnn === ann.id ? null : ann.id)}>
              <View style={styles.annHeader}>
                {ann.pinned && <Text style={styles.pinnedBadge}>📌</Text>}
                <Text style={styles.annTitle} numberOfLines={expandedAnn === ann.id ? undefined : 1}>{ann.title}</Text>
                {expandedAnn === ann.id ? <ChevronUp size={16} color={colors.neutral[400]} /> : <ChevronDown size={16} color={colors.neutral[400]} />}
              </View>
              {expandedAnn === ann.id && <Text style={styles.annBody}>{ann.body}</Text>}
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Personal + org goals */}
      {goals && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Goals</Text>

          {/* Personal goal */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.row}><Target size={16} color={colors.primary[600]} /><Text style={styles.goalLabel}>My goal</Text></View>
              <TouchableOpacity onPress={() => { setEditingGoal(!editingGoal); setGoalInput(goals.personalGoal !== null ? String(goals.personalGoal) : ''); }}>
                <Text style={styles.editLink}>{editingGoal ? 'Cancel' : 'Edit'}</Text>
              </TouchableOpacity>
            </View>
            {editingGoal ? (
              <View style={styles.goalEditRow}>
                <Text style={styles.goalEditInput} numberOfLines={1}>{goalInput || 'Enter hours target'}</Text>
                <TouchableOpacity style={styles.saveBtn} onPress={async () => {
                  const val = goalInput === '' ? null : parseInt(goalInput, 10);
                  if (val !== null && (isNaN(val) || val <= 0)) return;
                  await setPersonalGoal.mutateAsync(val);
                  setEditingGoal(false);
                }}>
                  <Text style={styles.saveBtnText}>Save</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.goalValue}>
                {goals.myHours}h {goals.personalGoal ? `/ ${goals.personalGoal}h` : 'logged'}
              </Text>
            )}
            {goals.personalGoal && goals.personalGoal > 0 && (
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${Math.min(100, Math.round((goals.myHours / goals.personalGoal) * 100))}%` }]} />
              </View>
            )}
          </View>

          {/* Org goals */}
          {(goals.orgGoals ?? []).map(g => {
            const pct = g.targetHours > 0 ? Math.min(100, Math.round((g.currentHours / g.targetHours) * 100)) : 0;
            return (
              <View key={g.id} style={styles.card}>
                <Text style={styles.goalLabel}>{g.title}</Text>
                <Text style={styles.goalSub}>{g.currentHours}h / {g.targetHours}h — {PERIOD_LABELS[g.period] ?? g.period}</Text>
                <View style={styles.progressBar}>
                  <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: colors.success[500] }]} />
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
          <View style={styles.rowBetween}>
            <View style={styles.row}><Trophy size={16} color={colors.warning[500]} /><Text style={styles.sectionTitle}>Leaderboard</Text></View>
          </View>
          {leaderboard.entries.map(entry => (
            <View key={entry.id} style={[styles.lbRow, entry.isYou && styles.lbRowYou]}>
              <Text style={styles.lbRank}>#{entry.rank}</Text>
              <View style={styles.lbAvatar}><Text style={styles.lbAvatarText}>{entry.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</Text></View>
              <Text style={[styles.lbName, entry.isYou && styles.lbNameYou]} numberOfLines={1}>{entry.isYou ? 'You' : entry.name}</Text>
              <Text style={styles.lbHours}>{entry.hours}h</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1, backgroundColor: colors.neutral[100] },
  content:       { padding: spacing.md, gap: spacing.md },
  hero:          { backgroundColor: colors.primary[600], borderRadius: radius.xl, padding: spacing.lg },
  heroGreeting:  { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: '#fff' },
  heroSub:       { fontSize: fontSize.sm, color: colors.primary[200] ?? '#bae6fd', marginTop: 4 },
  section:       { gap: spacing.sm },
  sectionTitle:  { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginLeft: spacing.xs },
  card:          { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  row:           { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionRow:     { flexDirection: 'row', gap: spacing.sm },
  actionCard:    { flex: 1, borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  actionCount:   { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  actionLabel:   { fontSize: fontSize.xs, textAlign: 'center', marginTop: 2 },
  annCard:       { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md },
  annHeader:     { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pinnedBadge:   { fontSize: fontSize.sm },
  annTitle:      { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  annBody:       { fontSize: fontSize.sm, color: colors.neutral[600], marginTop: spacing.sm, lineHeight: 20 },
  goalLabel:     { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  goalSub:       { fontSize: fontSize.xs, color: colors.neutral[500] },
  goalValue:     { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.primary[600] },
  goalPct:       { fontSize: fontSize.xs, color: colors.neutral[400], textAlign: 'right' },
  goalEditRow:   { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  goalEditInput: { flex: 1, fontSize: fontSize.base, color: colors.neutral[700] },
  editLink:      { fontSize: fontSize.sm, color: colors.primary[600] },
  saveBtn:       { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  saveBtnText:   { color: '#fff', fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  progressBar:   { height: 6, backgroundColor: colors.neutral[200], borderRadius: radius.full, overflow: 'hidden' },
  progressFill:  { height: '100%', backgroundColor: colors.primary[500], borderRadius: radius.full },
  lbRow:         { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lbRowYou:      { backgroundColor: colors.primary[50] },
  lbRank:        { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.neutral[400], width: 28 },
  lbAvatar:      { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center' },
  lbAvatarText:  { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary[700] },
  lbName:        { flex: 1, fontSize: fontSize.sm, color: colors.neutral[700] },
  lbNameYou:     { fontWeight: fontWeight.semibold, color: colors.primary[700] },
  lbHours:       { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[600] },
});
```

- [ ] **Step 2: Reload app and verify Home tab shows greeting, action cards (when data exists), announcements, goals, leaderboard**

- [ ] **Step 3: Commit**

```bash
git add src/app/(volunteer)/dashboard.tsx
git commit -m "feat(mobile): expand Home dashboard with announcements, goals, leaderboard"
```

---

## Task 4: My Events Screen

**Files:**
- Create: `src/app/(volunteer)/my-events.tsx`

- [ ] **Step 1: Create my-events.tsx**

```tsx
// src/app/(volunteer)/my-events.tsx
import { View, FlatList, Text, StyleSheet, TouchableOpacity, Alert, Modal, TextInput, ActivityIndicator } from 'react-native';
import { useState } from 'react';
import { Calendar, MapPin, Clock, X } from 'lucide-react-native';
import { useMySignups, useCancelSignup, useRequestSwap } from '@/hooks/useMySignups';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import type { PortalSignup } from '@/hooks/useMySignups';

function isUpcoming(dateStr: string | null): boolean {
  if (!dateStr) return true;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return dateStr.slice(0, 10) >= todayStr;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function SignupCard({ signup, onCancel, onSwap }: { signup: PortalSignup; onCancel: () => void; onSwap: () => void }) {
  const upcoming = isUpcoming(signup.start_date);
  const statusColor = signup.status === 'WAITLISTED' ? colors.warning[600] : colors.success[600];
  const statusBg = signup.status === 'WAITLISTED' ? colors.warning[50] : colors.success[50];
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={1}>{signup.title}</Text>
        <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>
            {signup.status === 'WAITLISTED' ? `Waitlisted #${signup.waitlist_position ?? '?'}` : signup.status}
          </Text>
        </View>
      </View>
      {signup.shift_name && <Text style={styles.shiftName}>{signup.shift_name}</Text>}
      <View style={styles.metaRow}>
        <Calendar size={13} color={colors.neutral[400]} />
        <Text style={styles.metaText}>{formatDate(signup.start_date)}</Text>
      </View>
      {signup.location ? (
        <View style={styles.metaRow}>
          <MapPin size={13} color={colors.neutral[400]} />
          <Text style={styles.metaText}>{signup.location}</Text>
        </View>
      ) : null}
      {upcoming && (
        <View style={styles.actions}>
          <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
            <X size={14} color={colors.danger[600]} />
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          {signup.shift_id && (
            <TouchableOpacity style={styles.swapBtn} onPress={onSwap}>
              <Clock size={14} color={colors.primary[600]} />
              <Text style={styles.swapText}>Request Swap</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

export default function MyEventsScreen() {
  const { data: signups, isLoading, refetch, isRefetching } = useMySignups();
  const cancelSignup = useCancelSignup();
  const requestSwap = useRequestSwap();

  const [subTab, setSubTab] = useState<'upcoming' | 'past'>('upcoming');
  const [swapTarget, setSwapTarget] = useState<PortalSignup | null>(null);
  const [swapReason, setSwapReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  const upcoming = (signups ?? []).filter(s => isUpcoming(s.start_date));
  const past = (signups ?? []).filter(s => !isUpcoming(s.start_date));
  const list = subTab === 'upcoming' ? upcoming : past;

  const handleCancel = (signup: PortalSignup) => {
    Alert.alert('Cancel signup?', `Remove yourself from "${signup.title}"?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel signup', style: 'destructive',
        onPress: async () => {
          try {
            await cancelSignup.mutateAsync({ eventId: signup.event_id, shiftId: signup.shift_id ?? undefined });
            showToast('Signup cancelled');
          } catch { showToast('Could not cancel — try again'); }
        },
      },
    ]);
  };

  const handleSwapSubmit = async () => {
    if (!swapTarget?.shift_id) return;
    try {
      await requestSwap.mutateAsync({ eventId: swapTarget.event_id, shiftId: swapTarget.shift_id, reason: swapReason.trim() });
      showToast('Swap request posted');
      setSwapTarget(null); setSwapReason('');
    } catch { showToast('Could not post swap request'); }
  };

  return (
    <View style={styles.container}>
      {/* Sub-tab toggle */}
      <View style={styles.subTabRow}>
        {(['upcoming', 'past'] as const).map(t => (
          <TouchableOpacity key={t} style={[styles.subTab, subTab === t && styles.subTabActive]} onPress={() => setSubTab(t)}>
            <Text style={[styles.subTabText, subTab === t && styles.subTabTextActive]}>
              {t === 'upcoming' ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          renderItem={({ item }) => (
            <SignupCard
              signup={item}
              onCancel={() => handleCancel(item)}
              onSwap={() => { setSwapTarget(item); setSwapReason(''); }}
            />
          )}
          ListEmptyComponent={<Text style={styles.empty}>{subTab === 'upcoming' ? 'No upcoming signups.' : 'No past events.'}</Text>}
        />
      )}

      {/* Swap request modal */}
      <Modal visible={!!swapTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSwapTarget(null)}>
        <View style={styles.modal}>
          <Text style={styles.modalTitle}>Request Shift Swap</Text>
          <Text style={styles.modalSub}>
            {swapTarget?.title}{swapTarget?.shift_name ? ` — ${swapTarget.shift_name}` : ''}
          </Text>
          <TextInput
            style={styles.reasonInput}
            placeholder="Reason (optional)"
            value={swapReason}
            onChangeText={setSwapReason}
            multiline
            numberOfLines={3}
            placeholderTextColor={colors.neutral[400]}
          />
          <TouchableOpacity style={[styles.submitBtn, requestSwap.isPending && styles.btnDisabled]} onPress={handleSwapSubmit} disabled={requestSwap.isPending}>
            <Text style={styles.submitBtnText}>{requestSwap.isPending ? 'Posting…' : 'Post Request'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.closeBtn} onPress={() => setSwapTarget(null)}>
            <Text style={styles.closeBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {toast && <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: colors.neutral[100] },
  subTabRow:        { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.neutral[200] },
  subTab:           { flex: 1, paddingVertical: spacing.sm, alignItems: 'center' },
  subTabActive:     { borderBottomWidth: 2, borderBottomColor: colors.primary[600] },
  subTabText:       { fontSize: fontSize.sm, color: colors.neutral[500] },
  subTabTextActive: { color: colors.primary[600], fontWeight: fontWeight.semibold },
  list:             { padding: spacing.md, gap: spacing.sm },
  empty:            { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
  card:             { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  cardHeader:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle:        { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  statusBadge:      { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  statusText:       { fontSize: fontSize.xs, fontWeight: '600' },
  shiftName:        { fontSize: fontSize.sm, color: colors.neutral[600] },
  metaRow:          { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText:         { fontSize: fontSize.sm, color: colors.neutral[500] },
  actions:          { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  cancelBtn:        { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.danger[50], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  cancelText:       { fontSize: fontSize.xs, color: colors.danger[600], fontWeight: fontWeight.semibold },
  swapBtn:          { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary[50], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  swapText:         { fontSize: fontSize.xs, color: colors.primary[600], fontWeight: fontWeight.semibold },
  modal:            { flex: 1, padding: spacing.xl, gap: spacing.md, backgroundColor: '#fff' },
  modalTitle:       { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  modalSub:         { fontSize: fontSize.sm, color: colors.neutral[500] },
  reasonInput:      { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], minHeight: 80, textAlignVertical: 'top' },
  submitBtn:        { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:      { opacity: 0.6 },
  submitBtnText:    { color: '#fff', fontWeight: fontWeight.semibold },
  closeBtn:         { alignItems: 'center', padding: spacing.sm },
  closeBtnText:     { color: colors.neutral[500] },
  toast:            { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:        { color: '#fff', fontSize: fontSize.sm },
});
```

- [ ] **Step 2: Verify My Events tab shows upcoming/past sub-tabs, cancel works, swap modal opens**

- [ ] **Step 3: Commit**

```bash
git add src/app/(volunteer)/my-events.tsx
git commit -m "feat(mobile): My Events screen with cancel and swap request"
```

---

## Task 5: Training — Course List

**Files:**
- Create: `src/app/(volunteer)/training.tsx`
- Create: `src/app/(volunteer)/training/_layout.tsx`

- [ ] **Step 1: Create training stack layout**

```tsx
// src/app/(volunteer)/training/_layout.tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function TrainingLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: 'Course' }} />
    </Stack>
  );
}
```

- [ ] **Step 2: Create training/index.tsx (course list)**

```tsx
// src/app/(volunteer)/training.tsx
// NOTE: expo-router uses training.tsx as the tab entry; sub-screens go in training/[id].tsx
import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useTraining } from '@/hooks/useTraining';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import type { PortalCourse } from '@/hooks/useTraining';

function CourseCard({ course, onPress }: { course: PortalCourse; onPress: () => void }) {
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
              <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: course.completed ? colors.success[500] : colors.primary[500] }]} />
            </View>
            <Text style={styles.progressLabel}>
              {course.completed ? 'Completed' : done === 0 ? `${total} section${total !== 1 ? 's' : ''}` : `${done} / ${total} sections`}
            </Text>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
}

export default function TrainingScreen() {
  const { data: courses, isLoading, refetch, isRefetching } = useTraining();

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;

  return (
    <FlatList
      data={courses ?? []}
      keyExtractor={c => c.id}
      contentContainerStyle={styles.list}
      onRefresh={refetch}
      refreshing={isRefetching}
      renderItem={({ item }) => (
        <CourseCard course={item} onPress={() => router.push({ pathname: '/(volunteer)/training/[id]', params: { id: item.id } })} />
      )}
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
```

- [ ] **Step 3: Commit**

```bash
git add src/app/(volunteer)/training.tsx src/app/(volunteer)/training/_layout.tsx
git commit -m "feat(mobile): Training course list screen"
```

---

## Task 6: Training — Course Viewer

**Files:**
- Create: `src/app/(volunteer)/training/[id].tsx`

- [ ] **Step 1: Create the course viewer screen**

```tsx
// src/app/(volunteer)/training/[id].tsx
import { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert } from 'react-native';
import { WebView } from 'react-native-webview';
import { useLocalSearchParams, router } from 'expo-router';
import { useTraining, useMarkSectionComplete, useMarkCourseComplete } from '@/hooks/useTraining';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import type { TrainingSection, QuizQuestion } from '@/hooks/useTraining';

function embedUrl(url: string): string | null {
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([A-Za-z0-9_-]{11})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

function TextSection({ section }: { section: TrainingSection }) {
  return <Text style={styles.sectionContent}>{section.content}</Text>;
}

function VideoSection({ section }: { section: TrainingSection }) {
  const embed = embedUrl(section.videoUrl ?? '');
  if (!embed) return <Text style={styles.sectionContent}>Video: {section.videoUrl}</Text>;
  return (
    <View style={styles.videoWrap}>
      <WebView source={{ uri: embed }} style={styles.video} allowsFullscreenVideo />
      {section.videoCaption && <Text style={styles.videoCaption}>{section.videoCaption}</Text>}
    </View>
  );
}

function QuizSection({ section, onAnswer, answers }: {
  section: TrainingSection;
  onAnswer: (qId: string, val: string) => void;
  answers: Record<string, string>;
}) {
  return (
    <View style={{ gap: spacing.md }}>
      {(section.questions ?? []).map((q: QuizQuestion) => (
        <View key={q.id} style={styles.quizQuestion}>
          <Text style={styles.questionText}>{q.question}{q.required ? ' *' : ''}</Text>
          {q.type === 'multiple-choice' && (q.options ?? []).map(opt => (
            <TouchableOpacity key={opt} style={[styles.optionBtn, answers[q.id] === opt && styles.optionBtnActive]} onPress={() => onAnswer(q.id, opt)}>
              <Text style={[styles.optionText, answers[q.id] === opt && styles.optionTextActive]}>{opt}</Text>
            </TouchableOpacity>
          ))}
          {q.type === 'true-false' && ['True', 'False'].map(opt => (
            <TouchableOpacity key={opt} style={[styles.optionBtn, answers[q.id] === opt && styles.optionBtnActive]} onPress={() => onAnswer(q.id, opt)}>
              <Text style={[styles.optionText, answers[q.id] === opt && styles.optionTextActive]}>{opt}</Text>
            </TouchableOpacity>
          ))}
          {q.type === 'short-answer' && (
            <TextInput style={styles.shortAnswer} value={answers[q.id] ?? ''} onChangeText={v => onAnswer(q.id, v)} placeholder="Your answer" placeholderTextColor={colors.neutral[400]} multiline />
          )}
        </View>
      ))}
    </View>
  );
}

export default function CourseViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: courses, isLoading } = useTraining();
  const markSection = useMarkSectionComplete();
  const markCourse = useMarkCourseComplete();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;

  const course = (courses ?? []).find(c => c.id === id);
  if (!course) return <View style={styles.center}><Text style={styles.notFound}>Course not found.</Text></View>;

  const section: TrainingSection = course.sections[currentIdx];
  const isCompleted = course.completedSections.includes(section?.id ?? '');
  const isLast = currentIdx === course.sections.length - 1;

  const handleComplete = async () => {
    if (!section) return;
    if (section.type === 'quiz') {
      const missing = (section.questions ?? []).filter(q => q.required && !quizAnswers[q.id]?.trim());
      if (missing.length > 0) { Alert.alert('Required', 'Please answer all required questions.'); return; }
    }
    if (!isCompleted) {
      try { await markSection.mutateAsync({ courseId: course.id, sectionId: section.id }); } catch { /* non-blocking */ }
    }
    if (isLast) {
      if (!course.completed) {
        try { await markCourse.mutateAsync(course.id); } catch { /* non-blocking */ }
      }
      Alert.alert('Course complete!', `You've finished "${course.title}".`, [{ text: 'Done', onPress: () => router.back() }]);
    } else {
      setCurrentIdx(i => i + 1);
      setQuizAnswers({});
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Progress */}
      <View style={styles.progressRow}>
        <Text style={styles.progressText}>{currentIdx + 1} / {course.sections.length}</Text>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: `${Math.round(((currentIdx + 1) / course.sections.length) * 100)}%` }]} />
        </View>
      </View>

      <Text style={styles.sectionTitle}>{section?.title}</Text>
      <View style={[styles.sectionTypeBadge, { backgroundColor: colors.primary[50] }]}>
        <Text style={styles.sectionTypeText}>{section?.type?.toUpperCase()}</Text>
      </View>

      {section?.type === 'text' && <TextSection section={section} />}
      {section?.type === 'video' && <VideoSection section={section} />}
      {section?.type === 'quiz' && (
        <QuizSection section={section} answers={quizAnswers} onAnswer={(qId, val) => setQuizAnswers(prev => ({ ...prev, [qId]: val }))} />
      )}
      {(section?.type === 'file' || section?.type === 'form') && (
        <Text style={styles.sectionContent}>{section.filePrompt ?? section.content ?? ''}</Text>
      )}

      <View style={styles.navRow}>
        {currentIdx > 0 && (
          <TouchableOpacity style={styles.backBtn} onPress={() => setCurrentIdx(i => i - 1)}>
            <Text style={styles.backBtnText}>← Previous</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.nextBtn, (markSection.isPending || markCourse.isPending) && styles.btnDisabled]} onPress={handleComplete} disabled={markSection.isPending || markCourse.isPending}>
          <Text style={styles.nextBtnText}>{isLast ? (course.completed ? 'Done' : 'Complete') : 'Next →'}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: colors.neutral[100] },
  content:          { padding: spacing.md, gap: spacing.md },
  center:           { flex: 1, justifyContent: 'center', alignItems: 'center' },
  notFound:         { color: colors.neutral[400] },
  progressRow:      { gap: spacing.xs },
  progressText:     { fontSize: fontSize.xs, color: colors.neutral[400], textAlign: 'right' },
  progressBar:      { height: 4, backgroundColor: colors.neutral[200], borderRadius: radius.full, overflow: 'hidden' },
  progressFill:     { height: '100%', backgroundColor: colors.primary[500], borderRadius: radius.full },
  sectionTitle:     { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  sectionTypeBadge: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  sectionTypeText:  { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary[700] },
  sectionContent:   { fontSize: fontSize.base, color: colors.neutral[700], lineHeight: 24 },
  videoWrap:        { borderRadius: radius.lg, overflow: 'hidden', gap: spacing.xs },
  video:            { height: 220 },
  videoCaption:     { fontSize: fontSize.xs, color: colors.neutral[500], textAlign: 'center' },
  quizQuestion:     { gap: spacing.sm },
  questionText:     { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  optionBtn:        { borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md },
  optionBtnActive:  { borderColor: colors.primary[600], backgroundColor: colors.primary[50] },
  optionText:       { fontSize: fontSize.base, color: colors.neutral[700] },
  optionTextActive: { color: colors.primary[700], fontWeight: fontWeight.semibold },
  shortAnswer:      { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], minHeight: 80, textAlignVertical: 'top' },
  navRow:           { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.md },
  backBtn:          { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  backBtnText:      { color: colors.neutral[500], fontSize: fontSize.base },
  nextBtn:          { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  nextBtnText:      { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  btnDisabled:      { opacity: 0.6 },
});
```

- [ ] **Step 2: Install react-native-webview if not present (needed for video sections)**

```bash
npx expo install react-native-webview
```

Expected: `react-native-webview` added to package.json.

- [ ] **Step 3: Verify course list opens, tapping a course navigates to viewer, progress increments section by section**

- [ ] **Step 4: Commit**

```bash
git add src/app/(volunteer)/training/[id].tsx
git commit -m "feat(mobile): Training course viewer with video, quiz, and progress tracking"
```

---

## Task 7: Waivers Screen

**Files:**
- Create: `src/components/SignaturePad.tsx`
- Modify: `src/hooks/useWaivers.ts` (add sign mutation)
- Create: `src/app/(volunteer)/waivers.tsx`

- [ ] **Step 1: Create SignaturePad component**

```tsx
// src/components/SignaturePad.tsx
import { useRef } from 'react';
import { View, StyleSheet, PanResponder, type GestureResponderEvent } from 'react-native';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';

// Fallback: typed-name approach (no Skia dependency needed for MVP)
// We store the signature as a JSON path string for the server.
// For the typed-name variant, we just submit the name as signatureData.

import { TextInput, Text, TouchableOpacity } from 'react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';

interface Props {
  onChange: (data: string) => void;
}

export function SignaturePad({ onChange }: Props) {
  // Typed-name fallback (avoids Skia/native module complexity in Expo Go)
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Type your full name as your signature:</Text>
      <TextInput
        style={styles.input}
        placeholder="Full name"
        onChangeText={name => onChange(name.trim() ? `typed:${name.trim()}` : '')}
        placeholderTextColor={colors.neutral[400]}
        autoCapitalize="words"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  label:     { fontSize: fontSize.sm, color: colors.neutral[600] },
  input:     { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
});
```

- [ ] **Step 2: Add sign mutation to useWaivers**

```ts
// src/hooks/useWaivers.ts  (full replacement)
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalWaiver {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  signed: boolean;
  signedAt: string | null;
  signedVersion: number | null;
  requireSignature: boolean;
  requireDate: boolean;
}

export function useWaivers() {
  return useQuery({
    queryKey: ['portal-waivers'],
    queryFn: () => mobileFetcher.get<PortalWaiver[]>('/portal/waivers'),
  });
}

export function useSignWaiver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, signatureData }: { id: string; signatureData: string }) =>
      mobileFetcher.post(`/portal/waivers/${id}/sign`, { signatureData }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-waivers'] }),
  });
}
```

- [ ] **Step 3: Create waivers.tsx**

```tsx
// src/app/(volunteer)/waivers.tsx
import { useState } from 'react';
import { View, FlatList, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { CheckCircle, FileText } from 'lucide-react-native';
import { useWaivers, useSignWaiver } from '@/hooks/useWaivers';
import { SignaturePad } from '@/components/SignaturePad';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import type { PortalWaiver } from '@/hooks/useWaivers';

export default function WaiversScreen() {
  const { data: waivers, isLoading, refetch, isRefetching } = useWaivers();
  const signWaiver = useSignWaiver();

  const [selected, setSelected] = useState<PortalWaiver | null>(null);
  const [signatureData, setSignatureData] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  const handleSign = async () => {
    if (!selected) return;
    if (selected.requireSignature && !signatureData) { Alert.alert('Signature required', 'Please enter your full name to sign.'); return; }
    try {
      await signWaiver.mutateAsync({ id: selected.id, signatureData });
      showToast('Waiver signed');
      setSelected(null); setSignatureData('');
    } catch { showToast('Could not sign waiver — try again'); }
  };

  const sorted = [...(waivers ?? [])].sort((a, b) => {
    if (a.isRequired && !a.signed && (b.signed || !b.isRequired)) return -1;
    if (b.isRequired && !b.signed && (a.signed || !a.isRequired)) return 1;
    return 0;
  });

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={w => w.id}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>Waivers</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No waivers to review.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, item.signed && styles.cardSigned]} onPress={() => { setSelected(item); setSignatureData(''); }}>
              <View style={styles.cardRow}>
                <FileText size={20} color={item.signed ? colors.success[500] : item.isRequired ? colors.danger[500] : colors.neutral[400]} />
                <View style={styles.cardInfo}>
                  <Text style={styles.cardTitle}>{item.name}</Text>
                  {item.isRequired && !item.signed && <Text style={styles.requiredLabel}>Required</Text>}
                  {item.signed && <Text style={styles.signedLabel}>Signed {item.signedAt ? new Date(item.signedAt).toLocaleDateString() : ''}</Text>}
                </View>
                {item.signed && <CheckCircle size={20} color={colors.success[500]} />}
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <Modal visible={!!selected} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelected(null)}>
        {selected && (
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selected.name}</Text>
              <TouchableOpacity onPress={() => setSelected(null)}>
                <Text style={styles.closeLink}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.waiverContent} contentContainerStyle={{ padding: spacing.md }}>
              <Text style={styles.waiverText}>{selected.content}</Text>
            </ScrollView>
            {!selected.signed && (
              <View style={styles.signingSection}>
                {selected.requireSignature && <SignaturePad onChange={setSignatureData} />}
                <TouchableOpacity style={[styles.signBtn, signWaiver.isPending && styles.btnDisabled]} onPress={handleSign} disabled={signWaiver.isPending}>
                  <Text style={styles.signBtnText}>{signWaiver.isPending ? 'Signing…' : 'I Agree & Sign'}</Text>
                </TouchableOpacity>
              </View>
            )}
            {selected.signed && (
              <View style={styles.signedBanner}>
                <CheckCircle size={16} color={colors.success[600]} />
                <Text style={styles.signedBannerText}>Signed {selected.signedAt ? new Date(selected.signedAt).toLocaleDateString() : ''}</Text>
              </View>
            )}
          </View>
        )}
      </Modal>

      {toast && <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: colors.neutral[100] },
  list:            { padding: spacing.md, gap: spacing.sm },
  heading:         { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.xs },
  empty:           { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
  card:            { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, borderWidth: 1.5, borderColor: colors.neutral[200] },
  cardSigned:      { borderColor: colors.success[200] ?? '#bbf7d0', backgroundColor: colors.success[50] },
  cardRow:         { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardInfo:        { flex: 1 },
  cardTitle:       { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  requiredLabel:   { fontSize: fontSize.xs, color: colors.danger[600], marginTop: 2, fontWeight: fontWeight.semibold },
  signedLabel:     { fontSize: fontSize.xs, color: colors.success[600], marginTop: 2 },
  modal:           { flex: 1, backgroundColor: '#fff' },
  modalHeader:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.neutral[200] },
  modalTitle:      { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.neutral[900], flex: 1 },
  closeLink:       { fontSize: fontSize.base, color: colors.primary[600] },
  waiverContent:   { flex: 1 },
  waiverText:      { fontSize: fontSize.sm, color: colors.neutral[700], lineHeight: 22 },
  signingSection:  { padding: spacing.md, gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  signBtn:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:     { opacity: 0.6 },
  signBtnText:     { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  signedBanner:    { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.success[50], borderTopWidth: 1, borderTopColor: colors.success[200] ?? '#bbf7d0' },
  signedBannerText:{ fontSize: fontSize.sm, color: colors.success[600] },
  toast:           { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:       { color: '#fff', fontSize: fontSize.sm },
});
```

- [ ] **Step 4: Verify Waivers tab shows list, required waivers sorted first, tapping opens modal with full content and signature field**

- [ ] **Step 5: Commit**

```bash
git add src/components/SignaturePad.tsx src/hooks/useWaivers.ts src/app/(volunteer)/waivers.tsx
git commit -m "feat(mobile): Waivers screen with signature-by-name signing"
```

---

## Task 8: Surveys Screen

**Files:**
- Create: `src/app/(volunteer)/surveys/_layout.tsx`
- Create: `src/app/(volunteer)/surveys.tsx`
- Create: `src/app/(volunteer)/surveys/[id].tsx`

- [ ] **Step 1: Create surveys stack layout**

```tsx
// src/app/(volunteer)/surveys/_layout.tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function SurveysLayout() {
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: '#fff' }, headerTintColor: colors.neutral[900], headerShadowVisible: false }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: 'Survey' }} />
    </Stack>
  );
}
```

- [ ] **Step 2: Create surveys.tsx (list)**

```tsx
// src/app/(volunteer)/surveys.tsx
import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { ClipboardList } from 'lucide-react-native';
import { useSurveys } from '@/hooks/useSurveys';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';

export default function SurveysScreen() {
  const { data: surveys, isLoading, refetch, isRefetching } = useSurveys();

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
          renderItem={({ item }) => (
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
          )}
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
```

- [ ] **Step 3: Create surveys/[id].tsx (responder)**

```tsx
// src/app/(volunteer)/surveys/[id].tsx
import { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useSurveys } from '@/hooks/useSurveys';
import { mobileFetcher } from '@/lib/fetcher';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';

function useSubmitSurvey(surveyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: Record<string, string>) =>
      mobileFetcher.post(`/portal/surveys/${surveyId}/respond`, { answers }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-surveys'] }),
  });
}

export default function SurveyResponderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: surveys, isLoading } = useSurveys();
  const submit = useSubmitSurvey(id);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const setAnswer = (qId: string, val: string) => setAnswers(prev => ({ ...prev, [qId]: val }));

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  const survey = (surveys ?? []).find(s => s.id === id);
  if (!survey) return <View style={styles.center}><Text style={styles.notFound}>Survey not found.</Text></View>;

  const handleSubmit = async () => {
    const missing = survey.questions.filter(q => q.required && !answers[q.id]?.trim());
    if (missing.length) { Alert.alert('Required', 'Please answer all required questions.'); return; }
    try {
      await submit.mutateAsync(answers);
      Alert.alert('Thank you!', 'Your response has been submitted.', [{ text: 'Done', onPress: () => router.back() }]);
    } catch { Alert.alert('Error', 'Could not submit. Please try again.'); }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{survey.title}</Text>
      {survey.description ? <Text style={styles.description}>{survey.description}</Text> : null}

      {survey.questions.map((q, i) => (
        <View key={q.id} style={styles.questionCard}>
          <Text style={styles.questionText}>{i + 1}. {q.question}{q.required ? ' *' : ''}</Text>

          {q.type === 'rating' && (
            <View style={styles.ratingRow}>
              {[1, 2, 3, 4, 5].map(n => (
                <TouchableOpacity key={n} style={[styles.ratingBtn, answers[q.id] === String(n) && styles.ratingBtnActive]} onPress={() => setAnswer(q.id, String(n))}>
                  <Text style={[styles.ratingText, answers[q.id] === String(n) && styles.ratingTextActive]}>{n} ★</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {q.type === 'yes_no' && (
            <View style={styles.pillRow}>
              {['yes', 'no'].map(v => (
                <TouchableOpacity key={v} style={[styles.pillBtn, answers[q.id] === v && styles.pillBtnActive]} onPress={() => setAnswer(q.id, v)}>
                  <Text style={[styles.pillText, answers[q.id] === v && styles.pillTextActive]}>{v === 'yes' ? 'Yes' : 'No'}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {q.type === 'choice' && (q.options ?? []).map(opt => (
            <TouchableOpacity key={opt} style={[styles.optionBtn, answers[q.id] === opt && styles.optionBtnActive]} onPress={() => setAnswer(q.id, opt)}>
              <Text style={[styles.optionText, answers[q.id] === opt && styles.optionTextActive]}>{opt}</Text>
            </TouchableOpacity>
          ))}

          {q.type === 'text' && (
            <TextInput style={styles.textInput} value={answers[q.id] ?? ''} onChangeText={v => setAnswer(q.id, v)} placeholder="Your answer" placeholderTextColor={colors.neutral[400]} multiline numberOfLines={3} textAlignVertical="top" />
          )}
        </View>
      ))}

      <TouchableOpacity style={[styles.submitBtn, submit.isPending && styles.btnDisabled]} onPress={handleSubmit} disabled={submit.isPending}>
        <Text style={styles.submitBtnText}>{submit.isPending ? 'Submitting…' : 'Submit Response'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: colors.neutral[100] },
  content:         { padding: spacing.md, gap: spacing.md },
  center:          { flex: 1, justifyContent: 'center', alignItems: 'center' },
  notFound:        { color: colors.neutral[400] },
  title:           { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  description:     { fontSize: fontSize.sm, color: colors.neutral[500], lineHeight: 20 },
  questionCard:    { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  questionText:    { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  ratingRow:       { flexDirection: 'row', gap: spacing.sm },
  ratingBtn:       { flex: 1, borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.md, paddingVertical: spacing.sm, alignItems: 'center' },
  ratingBtnActive: { backgroundColor: colors.warning[500], borderColor: colors.warning[500] },
  ratingText:      { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.neutral[500] },
  ratingTextActive:{ color: '#fff' },
  pillRow:         { flexDirection: 'row', gap: spacing.sm },
  pillBtn:         { flex: 1, borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.md, paddingVertical: spacing.sm, alignItems: 'center' },
  pillBtnActive:   { backgroundColor: colors.primary[600], borderColor: colors.primary[600] },
  pillText:        { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[600] },
  pillTextActive:  { color: '#fff' },
  optionBtn:       { borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md },
  optionBtnActive: { borderColor: colors.primary[600], backgroundColor: colors.primary[50] },
  optionText:      { fontSize: fontSize.base, color: colors.neutral[700] },
  optionTextActive:{ color: colors.primary[700], fontWeight: fontWeight.semibold },
  textInput:       { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], minHeight: 80 },
  submitBtn:       { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center', marginBottom: spacing.xl },
  btnDisabled:     { opacity: 0.6 },
  submitBtnText:   { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
});
```

- [ ] **Step 4: Verify Surveys tab shows list; tapping a survey opens responder; submitting posts and navigates back**

- [ ] **Step 5: Commit**

```bash
git add src/app/(volunteer)/surveys/ src/hooks/useSurveys.ts
git commit -m "feat(mobile): Surveys screen with list and responder"
```

---

## Task 9: Chat Screen

**Files:**
- Create: `src/hooks/useOrgChat.ts`
- Create: `src/app/(volunteer)/chat.tsx`

- [ ] **Step 1: Create useOrgChat hook**

```ts
// src/hooks/useOrgChat.ts
import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';
import { mobileFetcher } from '@/lib/fetcher';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/api$/, '');

export function useOrgChat() {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isArchived, setIsArchived] = useState(false);
  const [chatEnabled, setChatEnabled] = useState<boolean | null>(null); // null = loading
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    mobileFetcher.get<{ room: { id: string; is_active: boolean } }>('/portal/chat/org')
      .then(r => {
        setChatEnabled(true);
        setRoomId(r?.room?.id ?? null);
        setIsArchived(r?.room?.is_active === false);
      })
      .catch(() => setChatEnabled(false));
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let active = true;

    (async () => {
      const token = await SecureStore.getItemAsync('vf_token');
      if (!active) return;
      const socket = io(BASE_URL, { auth: { token }, transports: ['websocket'] });
      socketRef.current = socket;

      socket.on('connect', () => { if (active) setConnected(true); });
      socket.on('disconnect', () => { if (active) setConnected(false); });
      socket.on('message', (msg: ChatMessage) => {
        if (active) setMessages(prev => [msg, ...prev]);
      });

      socket.emit('join', { roomId });
    })();

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [roomId]);

  const sendMessage = useCallback((body: string) => {
    if (!socketRef.current || !roomId || !body.trim()) return;
    socketRef.current.emit('message', { roomId, body: body.trim() });
  }, [roomId]);

  return { chatEnabled, roomId, isArchived, messages, connected, sendMessage };
}
```

- [ ] **Step 2: Create chat.tsx**

```tsx
// src/app/(volunteer)/chat.tsx
import { useState, useRef } from 'react';
import { View, FlatList, Text, TextInput, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Send } from 'lucide-react-native';
import { useOrgChat } from '@/hooks/useOrgChat';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { ChatMessage } from '@/hooks/useOrgChat';

function getInitials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

function MessageBubble({ msg, isMe }: { msg: ChatMessage; isMe: boolean }) {
  return (
    <View style={[styles.bubbleRow, isMe && styles.bubbleRowMe]}>
      {!isMe && (
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(msg.senderName)}</Text>
        </View>
      )}
      <View style={[styles.bubble, isMe && styles.bubbleMe]}>
        {!isMe && <Text style={styles.senderName}>{msg.senderName}</Text>}
        <Text style={[styles.bubbleText, isMe && styles.bubbleTextMe]}>{msg.body}</Text>
        <Text style={[styles.bubbleTime, isMe && styles.bubbleTimeMe]}>
          {new Date(msg.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </Text>
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const user = useAuthStore(s => s.user);
  const { chatEnabled, isArchived, messages, connected, sendMessage } = useOrgChat();
  const [input, setInput] = useState('');

  const handleSend = () => {
    if (!input.trim()) return;
    sendMessage(input.trim());
    setInput('');
  };

  if (chatEnabled === null) {
    return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  }

  if (!chatEnabled) {
    return (
      <View style={styles.center}>
        <Text style={styles.centerText}>Chat is not available for your organization.</Text>
      </View>
    );
  }

  const myName = user ? formatName(user.firstName, user.lastName) : '';

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {/* Connection status */}
      {!connected && (
        <View style={styles.statusBar}>
          <Text style={styles.statusText}>Connecting…</Text>
        </View>
      )}
      {isArchived && (
        <View style={[styles.statusBar, styles.archivedBar]}>
          <Text style={styles.statusText}>This chat is archived — read only</Text>
        </View>
      )}

      <FlatList
        data={messages}
        keyExtractor={m => m.id}
        inverted
        contentContainerStyle={styles.messageList}
        renderItem={({ item }) => <MessageBubble msg={item} isMe={item.senderName === myName} />}
        ListEmptyComponent={<Text style={styles.emptyChat}>No messages yet. Say hello!</Text>}
      />

      {!isArchived && (
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Message…"
            placeholderTextColor={colors.neutral[400]}
            multiline
            maxLength={1000}
            returnKeyType="send"
            onSubmitEditing={handleSend}
            blurOnSubmit={false}
          />
          <TouchableOpacity style={[styles.sendBtn, !input.trim() && styles.sendBtnDisabled]} onPress={handleSend} disabled={!input.trim()}>
            <Send size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1, backgroundColor: colors.neutral[100] },
  center:         { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  centerText:     { fontSize: fontSize.base, color: colors.neutral[400], textAlign: 'center' },
  statusBar:      { backgroundColor: colors.neutral[200], padding: spacing.sm, alignItems: 'center' },
  archivedBar:    { backgroundColor: colors.warning[50] },
  statusText:     { fontSize: fontSize.xs, color: colors.neutral[600] },
  messageList:    { padding: spacing.md, gap: spacing.sm, flexGrow: 1, justifyContent: 'flex-end' },
  emptyChat:      { textAlign: 'center', color: colors.neutral[400], fontSize: fontSize.sm },
  bubbleRow:      { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.xs },
  bubbleRowMe:    { flexDirection: 'row-reverse' },
  avatar:         { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  avatarText:     { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary[700] },
  bubble:         { maxWidth: '75%', backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.sm, gap: 2, borderBottomLeftRadius: 4 },
  bubbleMe:       { backgroundColor: colors.primary[600], borderBottomLeftRadius: radius.lg, borderBottomRightRadius: 4 },
  senderName:     { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary[600] },
  bubbleText:     { fontSize: fontSize.base, color: colors.neutral[900], lineHeight: 20 },
  bubbleTextMe:   { color: '#fff' },
  bubbleTime:     { fontSize: 10, color: colors.neutral[400], alignSelf: 'flex-end' },
  bubbleTimeMe:   { color: colors.primary[200] ?? '#bae6fd' },
  inputRow:       { flexDirection: 'row', alignItems: 'flex-end', padding: spacing.sm, gap: spacing.sm, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  input:          { flex: 1, borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSize.base, color: colors.neutral[900], maxHeight: 100 },
  sendBtn:        { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary[600], justifyContent: 'center', alignItems: 'center' },
  sendBtnDisabled:{ backgroundColor: colors.neutral[300] },
});
```

- [ ] **Step 3: Verify Chat tab connects, shows loading state while org chat loads, shows "not available" if disabled, shows messages and send button if enabled**

- [ ] **Step 4: Commit**

```bash
git add src/hooks/useOrgChat.ts src/app/(volunteer)/chat.tsx
git commit -m "feat(mobile): Chat screen with socket.io org community chat"
```

---

## Task 10: Expanded Profile Screen

**Files:**
- Modify: `src/app/(volunteer)/profile.tsx`

- [ ] **Step 1: Rewrite profile.tsx with full editing**

```tsx
// src/app/(volunteer)/profile.tsx
import { useState, useEffect } from 'react';
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert } from 'react-native';
import { LogOut, User } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { useProfile, useUpdateProfile } from '@/hooks/useProfile';
import { useBadges } from '@/hooks/useBadges';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIMES = ['Morning', 'Afternoon', 'Evening'];

function getInitials(firstName: string, lastName: string) {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
}

export default function ProfileScreen() {
  const { clearAuth } = useAuthStore();
  const { data: profile, isLoading } = useProfile();
  const { data: badges } = useBadges();
  const updateProfile = useUpdateProfile();

  const [phone, setPhone] = useState('');
  const [ecName, setEcName] = useState('');
  const [ecPhone, setEcPhone] = useState('');
  const [ecRelationship, setEcRelationship] = useState('');
  const [availDays, setAvailDays] = useState<string[]>([]);
  const [availTimes, setAvailTimes] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setPhone(profile.phone ?? '');
    setEcName(profile.emergencyContactName ?? '');
    setEcPhone(profile.emergencyContactPhone ?? '');
    setEcRelationship(profile.emergencyContactRelationship ?? '');
    setAvailDays(profile.availability?.days ?? []);
    setAvailTimes(profile.availability?.times ?? []);
  }, [profile]);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  const handleSave = async () => {
    try {
      await updateProfile.mutateAsync({
        phone,
        emergencyContactName: ecName,
        emergencyContactPhone: ecPhone,
        emergencyContactRelationship: ecRelationship,
        availability: { days: availDays, times: availTimes },
      });
      setDirty(false);
      showToast('Profile saved');
    } catch { showToast('Could not save — try again'); }
  };

  const handleLogout = async () => {
    await clearAuth();
    router.replace('/login');
  };

  const toggleDay = (day: string) => {
    setDirty(true);
    setAvailDays(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]);
  };
  const toggleTime = (time: string) => {
    setDirty(true);
    setAvailTimes(prev => prev.includes(time) ? prev.filter(t => t !== time) : [...prev, time]);
  };

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!profile) return <View style={styles.center}><Text style={styles.notFound}>Could not load profile.</Text></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Avatar + header */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(profile.firstName, profile.lastName)}</Text>
        </View>
        <Text style={styles.name}>{profile.firstName} {profile.lastName}</Text>
        <Text style={styles.role}>{profile.status}</Text>
        <View style={styles.statsRow}>
          <View style={styles.stat}><Text style={styles.statValue}>{profile.hoursContributed}</Text><Text style={styles.statLabel}>Hours</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.stat}><Text style={styles.statValue}>{new Date(profile.joinDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</Text><Text style={styles.statLabel}>Joined</Text></View>
        </View>
      </View>

      {/* Contact info */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Contact</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Email</Text>
          <Text style={styles.fieldValue}>{profile.email}</Text>
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Phone</Text>
          <TextInput style={styles.input} value={phone} onChangeText={v => { setPhone(v); setDirty(true); }} placeholder="+1 (555) 000-0000" placeholderTextColor={colors.neutral[400]} keyboardType="phone-pad" />
        </View>
      </View>

      {/* Emergency contact */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Emergency Contact</Text>
        <View style={styles.card}>
          {[
            { label: 'Name', value: ecName, setter: setEcName, placeholder: 'Full name' },
            { label: 'Phone', value: ecPhone, setter: setEcPhone, placeholder: '+1 (555) 000-0000', keyboardType: 'phone-pad' as const },
            { label: 'Relationship', value: ecRelationship, setter: setEcRelationship, placeholder: 'e.g. Parent, Spouse' },
          ].map(field => (
            <View key={field.label} style={{ marginBottom: spacing.md }}>
              <Text style={styles.fieldLabel}>{field.label}</Text>
              <TextInput
                style={styles.input}
                value={field.value}
                onChangeText={v => { field.setter(v); setDirty(true); }}
                placeholder={field.placeholder}
                placeholderTextColor={colors.neutral[400]}
                keyboardType={field.keyboardType}
              />
            </View>
          ))}
        </View>
      </View>

      {/* Availability */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Availability</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Days</Text>
          <View style={styles.chipRow}>
            {DAYS.map(day => (
              <TouchableOpacity key={day} style={[styles.chip, availDays.includes(day) && styles.chipActive]} onPress={() => toggleDay(day)}>
                <Text style={[styles.chipText, availDays.includes(day) && styles.chipTextActive]}>{day}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Times</Text>
          <View style={styles.chipRow}>
            {TIMES.map(time => (
              <TouchableOpacity key={time} style={[styles.chip, availTimes.includes(time) && styles.chipActive]} onPress={() => toggleTime(time)}>
                <Text style={[styles.chipText, availTimes.includes(time) && styles.chipTextActive]}>{time}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      {/* Badges */}
      {(badges ?? []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Badges</Text>
          <View style={styles.badgeGrid}>
            {(badges ?? []).map(badge => (
              <View key={badge.id} style={[styles.badgeCard, { borderColor: badge.color }]}>
                <Text style={styles.badgeIcon}>{badge.icon}</Text>
                <Text style={styles.badgeName} numberOfLines={2}>{badge.name}</Text>
                <Text style={styles.badgeDate}>{new Date(badge.issuedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Save button */}
      {dirty && (
        <TouchableOpacity style={[styles.saveBtn, updateProfile.isPending && styles.btnDisabled]} onPress={handleSave} disabled={updateProfile.isPending}>
          <Text style={styles.saveBtnText}>{updateProfile.isPending ? 'Saving…' : 'Save Changes'}</Text>
        </TouchableOpacity>
      )}

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} accessibilityRole="button">
        <LogOut size={18} color={colors.danger[600]} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>

      {toast && <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1, backgroundColor: colors.neutral[100] },
  content:       { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  center:        { flex: 1, justifyContent: 'center', alignItems: 'center' },
  notFound:      { color: colors.neutral[400] },
  header:        { alignItems: 'center', backgroundColor: '#fff', borderRadius: radius.xl, padding: spacing.lg },
  avatar:        { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center', marginBottom: spacing.sm },
  avatarText:    { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.primary[700] },
  name:          { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  role:          { fontSize: fontSize.sm, color: colors.neutral[500], textTransform: 'capitalize', marginTop: 4 },
  statsRow:      { flexDirection: 'row', marginTop: spacing.md, gap: spacing.xl },
  stat:          { alignItems: 'center' },
  statValue:     { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.primary[600] },
  statLabel:     { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 2 },
  statDivider:   { width: 1, backgroundColor: colors.neutral[200] },
  section:       { gap: spacing.sm },
  sectionTitle:  { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  card:          { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md },
  fieldLabel:    { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.neutral[500], textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  fieldValue:    { fontSize: fontSize.base, color: colors.neutral[700] },
  input:         { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  chipRow:       { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  chip:          { borderWidth: 1.5, borderColor: colors.neutral[300], borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipActive:    { backgroundColor: colors.primary[600], borderColor: colors.primary[600] },
  chipText:      { fontSize: fontSize.sm, color: colors.neutral[600] },
  chipTextActive:{ color: '#fff', fontWeight: fontWeight.semibold },
  badgeGrid:     { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badgeCard:     { width: '30%', borderWidth: 2, borderRadius: radius.lg, padding: spacing.sm, alignItems: 'center', backgroundColor: '#fff', gap: 4 },
  badgeIcon:     { fontSize: 28 },
  badgeName:     { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.neutral[800], textAlign: 'center' },
  badgeDate:     { fontSize: 10, color: colors.neutral[400] },
  saveBtn:       { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:   { opacity: 0.6 },
  saveBtnText:   { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  logoutBtn:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger[50] },
  logoutText:    { color: colors.danger[600], fontWeight: fontWeight.semibold },
  toast:         { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:     { color: '#fff', fontSize: fontSize.sm },
});
```

- [ ] **Step 2: Verify Profile tab shows initials avatar, hours, join date, editable contact/emergency/availability fields, badges grid, save only appears when dirty, save persists via PUT /portal/profile**

- [ ] **Step 3: Commit**

```bash
git add src/app/(volunteer)/profile.tsx src/hooks/useProfile.ts src/hooks/useBadges.ts
git commit -m "feat(mobile): expand Profile with full editing, emergency contact, availability, badges"
```

---

## Task 11: Final TypeScript + Smoke Test

- [ ] **Step 1: Run TypeScript check across the entire mobile workspace**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 2: Run existing test suite**

```bash
npm test
```

Expected: all tests pass (or pre-existing failures only).

- [ ] **Step 3: Manual smoke test checklist**
  - [ ] App launches, shows login
  - [ ] After login, 9 tabs visible and scrollable
  - [ ] Home: greeting, announcements expand/collapse, action cards appear when data exists
  - [ ] Events: browse list works (unchanged)
  - [ ] My Events: upcoming/past sub-tabs, cancel triggers Alert, swap modal opens
  - [ ] Hours: log + list (unchanged)
  - [ ] Training: course list renders color stripes + progress; tapping opens course viewer; Next advances sections; completing last section shows alert
  - [ ] Waivers: required waivers sorted first; tapping shows full content + signature field; signing updates list
  - [ ] Surveys: list shows pending surveys; tapping opens responder; all 4 question types render; submitting removes from list
  - [ ] Chat: connects via socket.io; messages appear in inverted list; send button works; shows archived banner if applicable
  - [ ] Profile: all fields editable; Save button appears on change; saving hits PUT /portal/profile; badges display; logout works

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat(mobile): volunteer portal feature parity — complete"
```
