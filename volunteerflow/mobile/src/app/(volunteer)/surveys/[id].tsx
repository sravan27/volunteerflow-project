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
    if (submit.isPending) return;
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
