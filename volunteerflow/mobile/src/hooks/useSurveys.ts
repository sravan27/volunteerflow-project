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
