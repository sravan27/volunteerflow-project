// src/app/(volunteer)/events.tsx
import React, { useState, useCallback } from 'react';
import {
  View, FlatList, Text, StyleSheet, TouchableOpacity,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Calendar, MapPin, Users, Clock } from 'lucide-react-native';
import { mobileFetcher } from '@/lib/fetcher';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';
import type { VFEvent, EventShift } from '@vf/shared/types/event';

function usePortalEvents() {
  return useQuery({
    queryKey: ['portal-events'],
    queryFn: () => mobileFetcher.get<VFEvent[]>('/portal/events'),
  });
}

function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, shiftId }: { eventId: string; shiftId?: string }) =>
      mobileFetcher.post('/portal/signup', { eventId, shiftId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-events'] });
      qc.invalidateQueries({ queryKey: ['portal-my-signups'] });
    },
  });
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'Date TBD';
  return new Date(dateStr + 'T00:00').toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

function formatTime(t: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ampm}`;
}

function spotsLabel(event: VFEvent): string {
  if (!event.maxVolunteers) return '';
  const taken = event.participantCount ?? 0;
  const remaining = event.maxVolunteers - taken;
  if (remaining <= 0) return 'Full';
  return `${remaining} spot${remaining !== 1 ? 's' : ''} left`;
}

const EventCard = React.memo(function EventCard({
  event,
  onPress,
}: {
  event: VFEvent;
  onPress: () => void;
}) {
  const brand = useBrandColors();
  const spots = spotsLabel(event);
  const isFull = spots === 'Full';
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} disabled={isFull}>
      <Text style={styles.cardTitle} numberOfLines={2}>{event.title}</Text>
      {event.category ? <Text style={[styles.cardCategory, { color: brand.primary['600'] }]}>{event.category}</Text> : null}
      <View style={styles.metaRow}>
        <Calendar size={13} color={colors.neutral[400]} />
        <Text style={styles.metaText}>{formatDate(event.startDate)}</Text>
      </View>
      {event.location ? (
        <View style={styles.metaRow}>
          <MapPin size={13} color={colors.neutral[400]} />
          <Text style={styles.metaText} numberOfLines={1}>{event.location}</Text>
        </View>
      ) : null}
      {event.shifts.length > 0 ? (
        <View style={styles.metaRow}>
          <Clock size={13} color={colors.neutral[400]} />
          <Text style={styles.metaText}>{event.shifts.length} shift{event.shifts.length !== 1 ? 's' : ''}</Text>
        </View>
      ) : null}
      <View style={styles.cardFooter}>
        {spots ? (
          <View style={[styles.spotsBadge, isFull && styles.spotsBadgeFull]}>
            <Users size={11} color={isFull ? colors.neutral[400] : colors.success[600]} />
            <Text style={[styles.spotsText, isFull && styles.spotsTextFull]}>{spots}</Text>
          </View>
        ) : null}
        {!isFull && (
          <View style={[styles.signupBtn, { backgroundColor: brand.primary['600'] }]}>
            <Text style={styles.signupBtnText}>Sign Up</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
});

function ShiftRow({
  shift,
  selected,
  onSelect,
}: {
  shift: EventShift;
  selected: boolean;
  onSelect: () => void;
}) {
  const brand = useBrandColors();
  const remaining = shift.capacity > 0 ? shift.capacity - (shift.signedUp ?? 0) : null;
  const isFull = remaining !== null && remaining <= 0;
  return (
    <TouchableOpacity
      style={[styles.shiftRow, selected && { borderColor: brand.primary['500'], backgroundColor: brand.primary['50'] }, isFull && styles.shiftRowFull]}
      onPress={isFull ? undefined : onSelect}
      disabled={isFull}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.shiftName, selected && { color: brand.primary['700'] }]}>{shift.name}</Text>
        <Text style={styles.shiftMeta}>
          {shift.date ? formatDate(shift.date) : ''}{shift.startTime ? ` · ${formatTime(shift.startTime)}–${formatTime(shift.endTime)}` : ''}
        </Text>
        {shift.role ? <Text style={styles.shiftRole}>{shift.role}</Text> : null}
      </View>
      {isFull ? (
        <Text style={styles.shiftFull}>Full</Text>
      ) : remaining !== null ? (
        <Text style={styles.shiftSpots}>{remaining} left</Text>
      ) : null}
    </TouchableOpacity>
  );
}

export default function EventsScreen() {
  const brand = useBrandColors();
  const { data: events, isLoading, refetch, isRefetching } = usePortalEvents();
  const signup = useSignup();

  const [selected, setSelected] = useState<VFEvent | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }, []);

  const openEvent = useCallback((event: VFEvent) => {
    setSelected(event);
    setSelectedShiftId(event.shifts.length === 1 ? event.shifts[0].id : null);
  }, []);

  const closeModal = useCallback(() => {
    setSelected(null);
    setSelectedShiftId(null);
  }, []);

  const handleSignup = useCallback(async () => {
    if (!selected) return;
    if (selected.shifts.length > 0 && !selectedShiftId) return;
    try {
      await signup.mutateAsync({
        eventId: selected.id,
        shiftId: selectedShiftId ?? undefined,
      });
      closeModal();
      showToast('Signed up successfully!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not sign up — try again');
    }
  }, [selected, selectedShiftId, signup, closeModal, showToast]);

  const canSignup = selected && (selected.shifts.length === 0 || !!selectedShiftId);

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={brand.primary['600']} />
      ) : (
        <FlatList
          data={events ?? []}
          keyExtractor={e => e.id}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          renderItem={({ item }) => <EventCard event={item} onPress={() => openEvent(item)} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📅</Text>
              <Text style={styles.emptyTitle}>No upcoming events</Text>
              <Text style={styles.emptySub}>Check back soon for new volunteer opportunities.</Text>
            </View>
          }
        />
      )}

      {/* Event detail + sign-up modal */}
      <Modal visible={!!selected} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeModal}>
        {selected && (
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>{selected.title}</Text>
              <TouchableOpacity onPress={closeModal} style={styles.closeIcon}>
                <Text style={styles.closeIconText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.modalBody}>
              <View style={styles.metaRow}>
                <Calendar size={14} color={colors.neutral[400]} />
                <Text style={styles.metaText}>{formatDate(selected.startDate)}</Text>
              </View>
              {selected.location ? (
                <View style={styles.metaRow}>
                  <MapPin size={14} color={colors.neutral[400]} />
                  <Text style={styles.metaText}>{selected.location}</Text>
                </View>
              ) : null}
              {selected.description ? (
                <Text style={styles.description}>{selected.description}</Text>
              ) : null}

              {selected.shifts.length > 0 && (
                <>
                  <Text style={styles.shiftHeading}>Choose a shift</Text>
                  {selected.shifts.map(shift => (
                    <ShiftRow
                      key={shift.id}
                      shift={shift}
                      selected={selectedShiftId === shift.id}
                      onSelect={() => setSelectedShiftId(shift.id)}
                    />
                  ))}
                </>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: brand.primary['600'] }, (!canSignup || signup.isPending) && styles.btnDisabled]}
                onPress={handleSignup}
                disabled={!canSignup || signup.isPending}
              >
                <Text style={styles.confirmBtnText}>
                  {signup.isPending ? 'Signing up…' : 'Confirm Sign Up'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Modal>

      {toast && (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: colors.neutral[100] },
  list:             { padding: spacing.md, gap: spacing.sm },
  card:             { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  cardTitle:        { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[900] },
  cardCategory:     { fontSize: fontSize.xs, color: colors.primary[600], fontWeight: fontWeight.medium },
  metaRow:          { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText:         { fontSize: fontSize.sm, color: colors.neutral[500], flex: 1 },
  cardFooter:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  spotsBadge:       { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.success[50], borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  spotsBadgeFull:   { backgroundColor: colors.neutral[100] },
  spotsText:        { fontSize: fontSize.xs, color: colors.success[600], fontWeight: fontWeight.medium },
  spotsTextFull:    { color: colors.neutral[400] },
  signupBtn:        { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 6 },
  signupBtnText:    { color: '#fff', fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  empty:            { alignItems: 'center', paddingVertical: spacing.xl * 2 },
  emptyIcon:        { fontSize: 40, marginBottom: spacing.sm },
  emptyTitle:       { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.neutral[700] },
  emptySub:         { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: 4, textAlign: 'center' },
  modal:            { flex: 1, backgroundColor: '#fff' },
  modalHeader:      { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.neutral[100] },
  modalTitle:       { flex: 1, fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  closeIcon:        { padding: 4, marginLeft: spacing.sm },
  closeIconText:    { fontSize: 18, color: colors.neutral[400] },
  modalBody:        { padding: spacing.lg, gap: spacing.sm },
  description:      { fontSize: fontSize.sm, color: colors.neutral[600], lineHeight: 20, marginTop: spacing.xs },
  shiftHeading:     { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[700], marginTop: spacing.sm },
  shiftRow:         { borderWidth: 1, borderColor: colors.neutral[200], borderRadius: radius.lg, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shiftRowSelected: { borderColor: colors.primary[500], backgroundColor: colors.primary[50] },
  shiftRowFull:     { opacity: 0.5 },
  shiftName:        { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.neutral[800] },
  shiftNameSelected:{ color: colors.primary[700] },
  shiftMeta:        { fontSize: fontSize.xs, color: colors.neutral[500], marginTop: 2 },
  shiftRole:        { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 2 },
  shiftFull:        { fontSize: fontSize.xs, color: colors.neutral[400], fontWeight: fontWeight.semibold },
  shiftSpots:       { fontSize: fontSize.xs, color: colors.success[600], fontWeight: fontWeight.semibold },
  modalFooter:      { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.neutral[100] },
  confirmBtn:       { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled:      { opacity: 0.4 },
  confirmBtnText:   { color: '#fff', fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  toast:            { position: 'absolute', bottom: spacing.xl, left: spacing.xl, right: spacing.xl, backgroundColor: colors.neutral[900], borderRadius: radius.lg, padding: spacing.md, alignItems: 'center' },
  toastText:        { color: '#fff', fontSize: fontSize.sm },
});
