import { useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { INTERVIEW_TYPES, type InterviewType } from "@/config/interviewTypes";
import { useResumableInterview } from "@/hooks/useResumableInterview";
import { SessionService } from "@/services/SessionService";

const DISMISSED_KEY = "intrvue:rejoin-dismissed";
function dismissedIds(): string[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
function rememberDismissed(id: string) {
  try {
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...dismissedIds().filter((v) => v !== id), id].slice(-10)));
  } catch {
    /* The reminder still shows; only the popup comes back on the next page. */
  }
}

/**
 * Offers to rejoin an interview that is still open (for example after a refresh). It opens as a
 * centred popup in the site's own colours that the student must answer: rejoin, end it, or "Not
 * now", which leaves a small reminder at the bottom of the screen for the rest of the visit.
 * Rejoining reconnects to the same session, so nothing is charged again and Clara recaps where it
 * left off.
 */
export function ResumeInterviewBanner({
  onRejoin,
  enabled = true,
}: {
  onRejoin: (type: InterviewType, session: { id: string; reference: string }) => void;
  enabled?: boolean;
}) {
  const { data: open } = useResumableInterview(enabled);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>(dismissedIds);
  const type = open ? INTERVIEW_TYPES[open.interviewType] : undefined;
  if (!open || !type || !enabled) return null;

  async function end() {
    setBusy(true);
    try {
      await SessionService.endSession(open!.id, "abandoned");
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: ["resumable-interview"] });
      await queryClient.invalidateQueries({ queryKey: ["medicine-credits"] });
      await queryClient.invalidateQueries({ queryKey: ["credits"] });
    }
  }
  const rejoin = () => onRejoin(type!, { id: open!.id, reference: open!.reference });
  const notNow = () => {
    rememberDismissed(open!.id);
    setDismissed((ids) => [...ids, open!.id]);
  };
  const minutesAgo = Math.max(0, Math.round((Date.now() - new Date(open.lastActivityAt).getTime()) / 60000));
  const title = open.finished ? `Your ${type.name} has finished` : `Your ${type.name} is still open`;
  const action = open.finished ? "See feedback" : "Rejoin interview";

  if (dismissed.includes(open.id)) {
    return (
      <div role="region" aria-label="Interview in progress"
        className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-full border border-primary/50 bg-card py-2 pl-4 pr-2 text-card-foreground shadow-2xl sm:bottom-6">
        <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{open.finished ? "Your interview has finished" : "Your interview is still open"}</p>
        <Button size="sm" disabled={busy} onClick={rejoin} className="shrink-0 gap-1.5 rounded-full">
          <Play className="h-3.5 w-3.5" aria-hidden /> {open.finished ? "Open" : "Rejoin"}
        </Button>
      </div>
    );
  }

  return (
    <AlertDialog open>
      <AlertDialogContent className="max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-2xl border-2 border-primary/60 p-0 sm:max-w-md sm:rounded-2xl">
        <div className="flex items-center gap-4 bg-primary px-6 py-5 text-primary-foreground">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
            <RefreshCw className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide opacity-90">{open.finished ? "Interview finished" : "Interview in progress"}</p>
            <AlertDialogTitle className="text-xl font-semibold leading-tight">{title}</AlertDialogTitle>
          </div>
        </div>
        <div className="space-y-5 p-6">
          <AlertDialogDescription className="text-base leading-relaxed text-foreground">
            {open.finished
              ? "Clara finished your interview, but it was never closed. Open it to see the transcript and get your feedback."
              : "Your answers so far are saved. Rejoin to carry on where you left off, and Clara will recap where you were."}
          </AlertDialogDescription>
          <p className="text-sm text-muted-foreground">
            Last active {minutesAgo === 0 ? "just now" : `${minutesAgo} minute${minutesAgo === 1 ? "" : "s"} ago`}.
            {!open.finished && " Interviews stay open for 15 minutes after the last activity."}
          </p>
          <div className="flex flex-col gap-2">
            <Button size="lg" disabled={busy} onClick={rejoin} className="min-h-12 w-full gap-2 text-base">
              <Play className="h-5 w-5" aria-hidden /> {action}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={() => void end()} className="min-h-11 flex-1">End it</Button>
              <Button variant="ghost" disabled={busy} onClick={notNow} className="min-h-11 flex-1">Not now</Button>
            </div>
          </div>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
