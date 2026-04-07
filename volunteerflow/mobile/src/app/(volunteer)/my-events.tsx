// src/app/(volunteer)/my-events.tsx
import { View, FlatList, Text, StyleSheet, TouchableOpacity, Alert, Modal, TextInput, ActivityIndicator } from 'react-native';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, MapPin, Clock, X } from 'lucide-react-native';
import { useMySignups, useCancelSignup, useRequestSwap } from '@/hooks/useMySignups';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';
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

const SignupCard = React.memo(function SignupCard({ signup, onCancel, onSwap }: { signup: PortalSignup; onCancel: () => void; onSwap: () => void }) {
  const brand = useBrandColors();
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
            <TouchableOpacity style={[styles.swapBtn, { backgroundColor: brand.primary['50'] }]} onPress={onSwap}>
              <Clock size={14} color={brand.primary['600']} />
              <Text style={[styles.swapText, { color: brand.primary['600'] }]}>Request Swap</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
});

export default function MyEventsScreen() {
  const brand = useBrandColors();
  const { data: signups, isLoading, refetch, isRefetching } = useMySignups();
  const cancelSignup = useCancelSignup();
  const requestSwap = useRequestSwap();

  const [subTab, setSubTab] = useState<'upcoming' | 'past'>('upcoming');
  const [swapTarget, setSwapTarget] = useState<PortalSignup | null>(null);
  const [swapReason, setSwapReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const upcoming = (signups ?? []).filter(s => isUpcoming(s.start_date));
  const past = (signups ?? []).filter(s => !isUpcoming(s.start_date));
  const list = subTab === 'upcoming' ? upcoming : past;

  const handleCancel = useCallback((signup: PortalSignup) => {
    Alert.alert('Cancel signup?', `Remove yourself from "${signup.title}"?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel signup', style: 'destructive',
        onPress: async () => {
          if (cancelSignup.isPending) return;
          try {
            await cancelSignup.mutateAsync({ eventId: signup.event_id, shiftId: signup.shift_id ?? undefined });
            showToast('Signup cancelled');
          } catch { showToast('Could not cancel — try again'); }
        },
      },
    ]);
  }, [cancelSignup]);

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
          <TouchableOpacity key={t} style={[styles.subTab, subTab === t && { borderBottomWidth: 2, borderBottomColor: brand.primary['600'] }]} onPress={() => setSubTab(t)}>
            <Text style={[styles.subTabText, subTab === t && { color: brand.primary['600'], fontWeight: fontWeight.semibold }]}>
              {t === 'upcoming' ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={brand.primary['600']} />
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
          <TouchableOpacity style={[styles.submitBtn, { backgroundColor: brand.primary['600'] }, requestSwap.isPending && styles.btnDisabled]} onPress={handleSwapSubmit} disabled={requestSwap.isPending}>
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
