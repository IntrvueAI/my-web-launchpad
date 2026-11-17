import { supabase } from '@/integrations/supabase/client';
import { invokeEdgeFunction } from '@/lib/invokeEdgeFunction';
import { FeedbackRecord } from '@/models/Feedback';
import { censorFeedback } from '@/interview/shared/transcript';

/**
 * The columns dashboards need: dates, interview type and scores. Leaves out transcripts, written
 * feedback and annotations, which made a signed-in dashboard download megabytes and filter every
 * word of them before anything appeared. Full records are fetched one at a time with getFeedback.
 */
const SUMMARY_COLUMNS = [
  'id', 'created_at', 'interview_type', 'interview_category', 'interview_session_id', 'session_reference',
  'scoring_system', 'total_score', 'overall_improvement_feedback',
  'personal_insight_score', 'reasoning_score', 'extracurricular_score', 'current_awareness_score',
  'fluency_coherence_score', 'lexical_resource_score', 'grammatical_range_score', 'pronunciation_score',
  'pattern_recognition_score', 'logical_deduction_score', 'mathematical_logic_score', 'clarity_of_thought_score',
].join(', ');

/** A feedback record without its transcript, written feedback or annotations (see SUMMARY_COLUMNS). */
export type FeedbackSummaryRecord = Omit<FeedbackRecord, 'detailed_feedback' | 'transcription' | 'annotations' | 'interview_session_id'>
  & Partial<Pick<FeedbackRecord, 'detailed_feedback' | 'transcription' | 'annotations' | 'interview_session_id'>>;

export interface ProgressSummary {
  totalSessions: number;
  scoredSessions: number;
  averageScore: number;
  bestScore: number;
  recentTrend: { date: string; score: number }[];
}

export interface BugReportData {
  subject: string;
  category: string;
  description: string;
  stepsToReproduce?: string;
  currentUrl: string;
}

export const FeedbackService = {
  async getFeedback(feedbackId: string): Promise<FeedbackRecord> {
    const { data, error } = await supabase
      .from('feedback')
      .select('*')
      .eq('id', feedbackId)
      .single();
    if (error) throw error;
    return censorFeedback(data) as unknown as FeedbackRecord;
  },

  async getUserFeedbackHistory(userId: string, limit = 20, offset = 0): Promise<FeedbackRecord[]> {
    const { data, error } = await supabase
      .from('feedback')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return censorFeedback(data ?? []) as unknown as FeedbackRecord[];
  },

  /** Recent feedback for dashboards: dates, types and scores only. */
  async getUserFeedbackSummaries(userId: string, limit = 20): Promise<FeedbackSummaryRecord[]> {
    const { data, error } = await supabase
      .from('feedback')
      .select(SUMMARY_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(0, limit - 1);
    if (error) throw error;
    return censorFeedback(data ?? []) as unknown as FeedbackSummaryRecord[];
  },

  /** The newest full feedback record of the given interview types, or null. */
  async getLatestFeedback(userId: string, interviewTypes: string[]): Promise<FeedbackRecord | null> {
    const { data, error } = await supabase
      .from('feedback')
      .select('*')
      .eq('user_id', userId)
      .in('interview_type', interviewTypes)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? censorFeedback(data) as unknown as FeedbackRecord : null;
  },

  async getProgressSummary(userId: string): Promise<ProgressSummary> {
    const { data, error } = await supabase
      .from('feedback')
      .select('total_score, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;

    const records = data ?? [];
    const scores = records
      .map((r) => r.total_score as number | null)
      .filter((s): s is number => s != null);

    return {
      totalSessions: records.length,
      scoredSessions: scores.length,
      averageScore: scores.length
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : 0,
      bestScore: scores.length ? Math.max(...scores) : 0,
      recentTrend: records
        .slice(0, 10)
        .filter((r) => typeof r.total_score === 'number')
        .map((r) => ({ date: r.created_at as string, score: r.total_score as number }))
        .reverse(),
    };
  },

  async submitBugReport(data: BugReportData): Promise<void> {
    const { error } = await invokeEdgeFunction('send-bug-report', { body: data });
    if (error) throw error;
  },
};
