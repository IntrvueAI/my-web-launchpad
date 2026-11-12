import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { InterviewGuide, type GuideAudience } from "./InterviewGuide";

/** Opens the interview setup guide in a side panel, without leaving the interview page. */
export function InterviewGuideButton({ audience, label = "How to set up for your interview", className }: { audience: GuideAudience; label?: string; className?: string }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={`min-h-11 gap-2 ${className ?? ""}`}>
          <BookOpen className="h-4 w-4" aria-hidden /> {label}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto bg-background text-foreground sm:max-w-xl">
        <SheetHeader className="mb-6 text-left">
          <SheetTitle className="text-2xl">Interview guide</SheetTitle>
          <SheetDescription>How to set up, how Clara listens, and what to do if something goes wrong.</SheetDescription>
        </SheetHeader>
        <InterviewGuide audience={audience} compact />
      </SheetContent>
    </Sheet>
  );
}
