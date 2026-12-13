import { InterviewFeedback } from './InterviewFeedback';
import { FeedbackSummary } from './feedback/FeedbackSummary';

/**
 * Shows the full interview feedback. The condensed layout is kept only as a fallback while
 * total_score hasn't been computed yet (a transient partial state) — once scoring is complete,
 * everyone sees the full, detailed layout. Props are passed straight through.
 */
export function FeedbackVersions(props: any) {
  const partial = typeof props.feedback?.total_score !== 'number';
  return partial ? <FeedbackSummary {...props} /> : <InterviewFeedback {...props} />;
}
