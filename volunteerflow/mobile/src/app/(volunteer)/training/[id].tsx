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
      <WebView
        source={{ uri: embed }}
        style={styles.video}
        allowsFullscreenVideo
        originWhitelist={['https://www.youtube.com', 'https://youtube.com', 'https://player.vimeo.com']}
        javaScriptEnabled
      />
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
