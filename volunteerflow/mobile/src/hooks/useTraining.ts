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
