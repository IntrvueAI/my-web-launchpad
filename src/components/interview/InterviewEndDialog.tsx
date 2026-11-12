import { CheckCircle2, Clock, Hand, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Why the interview ended. session_limit: the call reached its overall time limit. */
export type EndReason = "completed" | "time_up" | "candidate" | "session_limit";

export interface InterviewEndDialogProps {
  open: boolean;
  reason: EndReason;
  /** "station" for Medicine, "exercise" for academic pilots, "question" for 11+. */
  unit: "station" | "exercise" | "question";
  /** Only one station or question in this interview (Medicine mini interviews). */
  single?: boolean;
  /** Overall limit in minutes, for the session_limit wording. */
  limitMinutes?: number;
  /** Nothing was answered: there is no feedback, and paid credits come back automatically. */
  unanswered?: boolean;
  /** The interview used credits (not free, a guest invitation or an administrator). */
  paid?: boolean;
  /** Feedback is already being prepared (the call stopped by itself). */
  preparing?: boolean;
  onFinish: () => void;
  onStay?: () => void;
}

export function endReasonCopy(reason: EndReason, unit: InterviewEndDialogProps["unit"], single = false, limitMinutes?: number) {
  const plural = `${unit}s`;
  switch (reason) {
    case "time_up":
      return {
        title: "Time's up",
        text: single
          ? `The clock ran out on this ${unit}, so the interview has finished. Running out of time is normal, and anything you didn't get to won't count against you.`
          : `The clock ran out on the last ${unit}, so the interview has finished. Running out of time is normal, and anything you didn't get to won't count against you.`,
      };
    case "candidate":
      return {
        title: "Interview finished",
        text: "You asked to stop, so Clara wrapped up the interview.",
      };
    case "session_limit":
      return {
        title: "Time's up",
        text: `This interview has reached its ${limitMinutes ? `${limitMinutes}-minute ` : ""}time limit, so the call has ended. Everything you said up to now is saved.`,
      };
    default:
      return {
        title: "That's the end of the interview",
        text: single ? `You've finished the ${unit}, so the interview is complete.` : `That was the last ${unit === "question" ? "question" : unit}. You've been through all the ${plural} in this interview.`,
      };
  }
}

/**
 * Says plainly why the interview has ended and what happens next. It appears once Clara has
 * finished her closing line (or straight away when the call reached its time limit) and must be
 * answered: get feedback, or stay on the page for a moment.
 */
export function InterviewEndDialog({ open, reason, unit, single, limitMinutes, unanswered, paid, preparing, onFinish, onStay }: InterviewEndDialogProps) {
  const copy = endReasonCopy(reason, unit, single, limitMinutes);
  const Icon = reason === "time_up" || reason === "session_limit" ? Clock : reason === "candidate" ? Hand : CheckCircle2;
  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-2xl border-2 border-primary/60 p-0 sm:max-w-md sm:rounded-2xl">
        <div className="flex items-center gap-4 bg-primary px-6 py-5 text-primary-foreground">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Interview ended</p>
            <AlertDialogTitle className="text-xl font-semibold leading-tight">{copy.title}</AlertDialogTitle>
          </div>
        </div>
        <div className="space-y-4 p-6">
          <AlertDialogDescription className="text-base leading-relaxed text-foreground">{copy.text}</AlertDialogDescription>
          {unanswered ? (
            <p className="rounded-xl bg-muted p-3 text-sm">
              You didn't answer anything this time, so there's no feedback to give.
              {paid ? " Your credits will be returned automatically." : ""}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {preparing ? "Your feedback is being prepared now. It usually takes under a minute." : "Your feedback is ready to prepare. It usually takes under a minute."}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <Button size="lg" onClick={onFinish} disabled={preparing && !unanswered} className="min-h-12 w-full gap-2 text-base">
              {preparing && !unanswered ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Preparing feedback…</> : unanswered ? "Close the interview" : "Get my feedback"}
            </Button>
            {onStay && !preparing && (
              <Button variant="ghost" onClick={onStay} className="min-h-11 w-full">Stay on this page</Button>
            )}
          </div>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
