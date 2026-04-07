import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, TextInput } from 'react-native';
import { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { HoursRow } from '@/components/HoursRow';
import { useHours } from '@/hooks/useHours';
import { useAuthStore } from '@/store/auth';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createHoursApi } from '@vf/shared/api/hours';
import { mobileFetcher } from '@/lib/fetcher';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { validateRequired } from '@vf/shared/utils/validate';

const hoursApi = createHoursApi(mobileFetcher);

export default function VolunteerHoursScreen() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, refetch, isRefetching } = useHours(
    user?.id ? { volunteer_id: user.id } : undefined,
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [date, setDate]   = useState('');
  const [hours, setHours] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const qc = useQueryClient();
  const logHours = useMutation({
    mutationFn: () =>
      hoursApi.create({
        volunteer_id: user!.id,
        date,
        hours_logged: parseFloat(hours),
        notes,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hours'] });
      setModalVisible(false);
      setDate(''); setHours(''); setNotes(''); setFormError(null);
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Failed to log hours.'),
  });

  function handleSubmit() {
    const dateErr  = validateRequired(date, 'Date');
    const hoursErr = validateRequired(hours, 'Hours');
    if (dateErr || hoursErr || isNaN(parseFloat(hours))) {
      setFormError(dateErr ?? hoursErr ?? 'Hours must be a number.');
      return;
    }
    setFormError(null);
    logHours.mutate();
  }

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={({ item }) => <HoursRow entry={item} />}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>My Hours</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No hours logged yet.</Text>}
        />
      )}

      <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)} accessibilityLabel="Log hours">
        <Plus size={24} color="#fff" />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modal}>
          <Text style={styles.modalTitle}>Log Hours</Text>
          {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
          <TextInput style={styles.input} placeholder="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholderTextColor={colors.neutral[400]} />
          <TextInput style={styles.input} placeholder="Hours (e.g. 3.5)" value={hours} onChangeText={setHours} keyboardType="decimal-pad" placeholderTextColor={colors.neutral[400]} />
          <TextInput style={styles.input} placeholder="Notes (optional)" value={notes} onChangeText={setNotes} placeholderTextColor={colors.neutral[400]} />
          <TouchableOpacity style={[styles.btn, logHours.isPending && styles.btnDisabled]} onPress={handleSubmit} disabled={logHours.isPending}>
            <Text style={styles.btnText}>{logHours.isPending ? 'Saving…' : 'Save'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: colors.neutral[100] },
  list:        { padding: spacing.md },
  heading:     { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  empty:       { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
  fab:         { position: 'absolute', bottom: spacing.xl, right: spacing.xl, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary[600], justifyContent: 'center', alignItems: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4 },
  modal:       { flex: 1, padding: spacing.xl, gap: spacing.md, backgroundColor: '#fff' },
  modalTitle:  { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  errorText:   { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  input:       { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  btn:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled: { opacity: 0.6 },
  btnText:     { color: '#fff', fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  cancelBtn:   { alignItems: 'center', padding: spacing.sm },
  cancelText:  { color: colors.neutral[500], fontSize: fontSize.base },
});
