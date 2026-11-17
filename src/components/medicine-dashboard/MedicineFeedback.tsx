import { MedicineDataError } from './MedicineDataError';
import { FeedbackSummary } from '@/components/feedback/FeedbackSummary';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useMedicineDashboardStats, titleFor, type MedicineDashboardStats } from '@/hooks/useMedicineDashboardStats';
import { FeedbackService, type FeedbackSummaryRecord } from '@/services/FeedbackService';
import type { FeedbackRecord } from '@/types/interview';
import { Skeleton } from '@/components/ui/skeleton';

export function MedicineFeedback({selectedFeedbackId}: {selectedFeedbackId?: string}) {
  // Same react-query cache entry Home/Progress already populate — switching to this tab doesn't
  // re-fetch the list (see useMedicineDashboardStats.ts's `records` field).
  const { stats, loading, error, retry } = useMedicineDashboardStats();
  if (error) return <MedicineDataError onRetry={() => { void retry(); }} />;
  return <MedicineFeedbackView stats={stats} loading={loading} selectedFeedbackId={selectedFeedbackId} renderDetail={(record) => <FeedbackDetail record={record} />}/>;
}

/** The list holds scores and dates only; the opened record's full feedback is fetched on demand. */
function FeedbackDetail({ record }: { record: FeedbackSummaryRecord }) {
  const detail = useQuery({
    queryKey: ['feedback-detail', record.id],
    queryFn: () => FeedbackService.getFeedback(record.id),
    staleTime: 10 * 60_000,
  });
  if (detail.isError) return <MedicineDataError onRetry={() => { void detail.refetch(); }} />;
  if (!detail.data) return <Skeleton className="h-96 rounded-2xl" />;
  return <FeedbackSummary key={record.id} feedback={detail.data} interviewType={record.interview_type ?? 'medicine-mmi'}/>;
}

export function MedicineFeedbackView({stats,loading=false,selectedFeedbackId,renderDetail}:{stats?:MedicineDashboardStats;loading?:boolean;selectedFeedbackId?:string;renderDetail?:(record: FeedbackSummaryRecord)=>ReactNode}) {
  const records = stats?.records ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(selectedFeedbackId ?? null);

  if (loading) {
    return <div style={{ display: 'grid', gap: 16 }}><Skeleton className="h-10 w-64" /><Skeleton className="h-96 rounded-2xl" /></div>;
  }

  // Derived directly rather than synced via an effect — with data already warm in the react-query
  // cache (e.g. arriving here from Home/Progress), an effect-based default would leave the detail
  // pane empty for the first render before it runs.
  const effectiveSelectedId = records.some(record => record.id === selectedId) ? selectedId : records[0]?.id ?? null;
  const selected = records.find((r) => r.id === effectiveSelectedId) ?? null;

  return (
    <div>
      <h1 style={{ fontFamily: "var(--med-display)", fontWeight: 700, fontSize: 30, margin: '0 0 20px' }}>Feedback</h1>

      {records.length === 0 ? (
        <div style={cardStyle}>
          <p style={{ color: 'var(--med-tertiary)', fontSize: 15 }}>Once you've done a Medicine session, your written feedback will show up here.</p>
        </div>
      ) : (
        <div className="med-grid-feedback">
          <div style={{ ...cardStyle, padding: 10 }}>
            {records.map((r) => {
              const active = r.id === effectiveSelectedId;
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '15px 16px', borderRadius: 14, border: 0,
                    cursor: 'pointer', marginBottom: 4, fontFamily: 'inherit',
                    background: active ? 'var(--med-primary-tint)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, fontWeight: 600 }}>
                    <span>{titleFor(r)}</span>
                    <span style={{ color: active ? 'var(--med-primary-dark)' : 'var(--med-tertiary)' }}>{r.total_score == null ? 'Partial assessment' : `${r.total_score}/20`}</span>
                  </div>
                  <div style={{ color: 'var(--med-tertiary)', fontSize: 12.5, marginTop: 3 }}>
                    {new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </div>
                </button>
              );
            })}
          </div>

          {selected && (renderDetail
            ? renderDetail(selected)
            : <FeedbackSummary key={selected.id} feedback={selected as FeedbackRecord} interviewType={selected.interview_type ?? 'medicine-mmi'}/>)}

        </div>
      )}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--med-card)', border: '1px solid var(--med-border)', borderRadius: 16, padding: '26px 28px',
  boxShadow: 'var(--med-shadow-sm)',
};
