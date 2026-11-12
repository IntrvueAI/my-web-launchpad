import { ArrowLeft } from "lucide-react";
import { MedicineTheme } from "@/components/medicine-dashboard/MedicineTheme";
import { InterviewGuide } from "@/components/interview/InterviewGuide";
import { isMedicineSite, siteName } from "@/lib/site";

/** Public setup guide for interviews with Clara, in each site's own look and wording. */
export default function InterviewGuidePage() {
  const medicine = isMedicineSite();
  return (
    <MedicineTheme enabled={medicine}>
      <main className="min-h-screen bg-background px-4 py-8 pb-28 text-foreground sm:px-6 sm:py-10">
        <div className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a className="font-display text-xl font-semibold" href="/">{siteName()}</a>
            <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline" href="/">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to my dashboard
            </a>
          </div>
          <p className="mt-10 text-sm font-semibold uppercase tracking-wide text-primary">Interview guide</p>
          <h1 className="mb-4 mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">
            {medicine ? "Set up for a smooth interview" : "Getting ready to talk to Clara"}
          </h1>
          <p className="mb-10 text-lg leading-relaxed text-muted-foreground">
            {medicine
              ? "Clara listens through your microphone and replies out loud, like a real interviewer. These steps help her hear every word, so your feedback reflects what you actually said."
              : "Clara listens through the microphone and talks back, like a real interviewer. These steps help her hear every word, so the feedback reflects what you actually said."}
          </p>
          <InterviewGuide audience={medicine ? "medicine" : "school"} />
          <div className="mt-12 rounded-2xl border bg-card p-6 text-card-foreground">
            <h2 className="text-lg font-semibold">Ready?</h2>
            <p className="mt-1 text-muted-foreground">You can open this guide again from the interview page at any time.</p>
            <a className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground" href="/">Go to my dashboard</a>
          </div>
        </div>
      </main>
    </MedicineTheme>
  );
}
