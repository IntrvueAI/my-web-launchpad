import { isGuestDocument, isMedicineSite } from '@/lib/site';
import { getStoredProductLine } from '@/lib/productLine';
import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { RouteTitle } from "@/lib/pageTitle";
import { useReferralAttachment } from "@/hooks/useReferralAttachment";
import { AuthReturnResume } from './components/schools/SchoolLayout';
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { MedicineFeedbackDock } from "@/components/medicine-dashboard/MedicineFeedbackDock";
import { PipCustomizationProvider } from "@/contexts/PipCustomizationContext";
import { SecurityProvider } from "@/components/SecurityProvider";
import { ClickSpark } from "@/components/ui/click-spark";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Mail, Calendar } from "lucide-react";
// Index (the landing page) stays a direct import — it's the most-visited route and should render
// with zero loading flash. Everything else is lazy: admin tooling, auth, and the minigame demo are
// only ever hit by a fraction of visitors, so there's no reason to ship their JS to everyone who
// just lands on "/". This was the single biggest contributor to a ~3.9MB single-chunk bundle.
import Index from "./pages/Index";
const GuestWelcome = lazy(() => import('./pages/GuestWelcome'));
const GuestSession = lazy(() => import('./pages/GuestSession'));
const GuestTrialFeedback = lazy(() => import('./pages/GuestTrialFeedback'));
const AdminGuestTrials = lazy(() => import('./pages/AdminGuestTrials'));
const AdminGuestFeedback = lazy(() => import('./pages/AdminGuestFeedback'));
const MedicineTransfer = lazy(() => import('./pages/MedicineTransfer'));
const MedicineInfo = lazy(() => import('./pages/MedicineInfo'));
const Auth = lazy(() => import("./pages/Auth"));
const Schools = lazy(() => import('./pages/Schools'));
const SchoolClass = lazy(() => import('./pages/SchoolClass'));
const SchoolStudent = lazy(() => import('./pages/SchoolStudent'));
const MyClasses = lazy(() => import('./pages/MyClasses'));
const JoinClass = lazy(() => import('./pages/JoinClass'));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AboutUs = lazy(() => import("./pages/AboutUs"));
const Medicine = lazy(() => import("./pages/Medicine"));
const MedicinePracticeStudio = lazy(() => import("./pages/MedicinePracticeStudio"));
const PracticeExamples = lazy(() => import('./pages/PracticeExamples'));
const Faq = lazy(() => import("./pages/Faq"));
const AdminSttBakeoff = lazy(() => import("./pages/AdminSttBakeoff"));
const AdminSchoolFinder = lazy(() => import("./pages/AdminSchoolFinder"));
const AdminQuestionReview = lazy(() => import("./pages/AdminQuestionReview"));
const AdminInterviewQuestionReview = lazy(() => import("./pages/AdminInterviewQuestionReview"));
const AdminInterviewFlowBuilder = lazy(() => import("./pages/AdminInterviewFlowBuilder"));
const AdminInterviewFlowEditor = lazy(() => import("./pages/AdminInterviewFlowEditor"));
const AdminUnreleasedInterviews = lazy(() => import("./pages/AdminUnreleasedInterviews"));
const AdminMedicineInterviews = lazy(() => import("./pages/AdminMedicineInterviews"));
const AdminMedicinePortal = lazy(() => import("./pages/AdminMedicinePortal"));
const AdminMedicineLab = lazy(() => import("./pages/AdminMedicineLab"));
const AdminMedicineReview = lazy(() => import("./pages/AdminMedicineReview"));
const MedicineDesignPreview = import.meta.env.DEV ? lazy(() => import("./pages/MedicineDesignPreview")) : null;
const AdminMedicineLandingPreview = lazy(() => import("./pages/AdminMedicineLandingPreview"));
const AdminLandingPreviews = lazy(() => import("./pages/AdminLandingPreviews"));
const AdminPreviewFeatures = lazy(() => import("./pages/AdminPreviewFeatures"));
const AdminInterviewLab = lazy(() => import("./pages/AdminInterviewLab"));
const AdminLabRun = lazy(() => import("./pages/AdminLabRun"));
const AdminCreators = lazy(() => import("./pages/AdminCreators"));
const CreatorDashboard = lazy(() => import("./pages/CreatorDashboard"));
const ReferralLanding = lazy(() => import("./pages/ReferralLanding"));
const RedeemCode = lazy(() => import("./pages/RedeemCode"));
const InterviewGuidePage = lazy(() => import("./pages/InterviewGuidePage"));
const AdminLogs = lazy(() => import("./pages/AdminLogs"));
const NotFound = lazy(() => import("./pages/NotFound"));
const MinigameSection = lazy(() => import("@/components/MinigameSection").then((m) => ({ default: m.MinigameSection })));

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
  </div>
);

const queryClient = new QueryClient();

function GuestDocumentExit() {
  const location = useLocation();
  useEffect(() => { window.location.assign(location.pathname + location.search + location.hash); }, [location]);
  return <RouteFallback/>;
}

const IS_SITE_DOWN = import.meta.env.VITE_SITE_DOWN === 'true';
const ADMIN_BYPASS_EMAIL = (import.meta.env.VITE_ADMIN_BYPASS_EMAIL ?? '') as string;

const AppContent = () => {
  const { user } = useAuth();
  useReferralAttachment();
  useEffect(() => {
    if (['/try', '/guest-session', '/guest-feedback'].includes(window.location.pathname) || /^\/(?:medicine|11plus)\/[A-Za-z0-9_-]{22}$/.test(window.location.pathname) || window.location.pathname.startsWith('/admin')) {
      const robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex, nofollow'; document.head.appendChild(robots);
      const referrer = document.createElement('meta'); referrer.name = 'referrer'; referrer.content = 'no-referrer'; document.head.appendChild(referrer);
      return () => { robots.remove(); referrer.remove(); };
    }
  }, []);
  // This document's shared interview client uses isolated guest storage. Do not
  // let SPA navigation expose normal account pages through that client.
  if (isGuestDocument()) return <BrowserRouter><Suspense fallback={<RouteFallback/>}><Toaster/><Sonner/><Routes><Route path="/guest-session" element={<GuestSession/>}/><Route path="/guest-feedback" element={<GuestTrialFeedback/>}/><Route path="*" element={<GuestDocumentExit/>}/></Routes></Suspense></BrowserRouter>;

  
  // Check if current user is the admin who can bypass downtime
  const isAdminBypass = user?.email?.toLowerCase() === ADMIN_BYPASS_EMAIL;
  const shouldShowDowntime = IS_SITE_DOWN && !isAdminBypass && getStoredProductLine() !== 'medicine';

  return (
    <ClickSpark
      sparkColor="#FF7F50"
      sparkSize={12}
      sparkRadius={20}
      sparkCount={8}
      duration={500}
      className="fixed inset-0 z-50 pointer-events-none"
      style={{ pointerEvents: 'none' }}
    >
      <div className="w-full h-full pointer-events-auto">
        <Toaster />
        <Sonner />
        {shouldShowDowntime && (
          <div className="fixed inset-0 bg-gradient-to-br from-background to-muted/30 z-50 flex items-center justify-center p-4">
            <div className="max-w-lg text-center space-y-6 p-8 bg-card/90 backdrop-blur-sm rounded-2xl border border-border shadow-xl">
              {/* Logo */}
              <div className="flex justify-center">
                <img src="/lovable-uploads/logo.png" alt="Intrvue.ai Logo" className="h-16 w-auto" />
              </div>
              
              {/* Main message */}
              <div className="space-y-4">
                <h1 className="text-2xl font-bold text-foreground">
                  Service Ending for This Exam Cycle
                </h1>
                <p className="text-muted-foreground leading-relaxed">
                  Thank you for choosing <span className="font-semibold text-primary">Intrvue.AI</span> to prepare for your interviews. We will be discontinuing our services for this exam cycle.
                </p>
              </div>
              
              {/* Shutdown date notice */}
              <div className="bg-primary/10 border border-primary/20 rounded-lg p-4">
                <div className="flex items-center justify-center gap-2 text-primary font-semibold">
                  <Calendar className="w-5 h-5" />
                  <span>Final Day: February 9th, 2026</span>
                </div>
                <p className="text-sm text-muted-foreground mt-2">
                  All services will be unavailable after this date. We appreciate your support and wish all students the best in their academic journeys.
                </p>
              </div>
              
              {/* Contact info */}
              <div className="pt-4 border-t border-border">
                <p className="text-sm text-muted-foreground mb-3">
                  Questions? Reach out to us:
                </p>
                <a 
                  href="mailto:founders@intrvue.ai" 
                  className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition-colors font-medium"
                >
                  <Mail className="w-4 h-4" />
                  founders@intrvue.ai
                </a>
              </div>
              
              {/* Footer note */}
              <p className="text-xs text-muted-foreground/70">
                Thank you for being part of our journey! 💙
              </p>
            </div>
          </div>
        )}
        <BrowserRouter>
          <RouteTitle />
          <AuthReturnResume />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/landing" element={<Index />} />
              <Route path="/medicine/move" element={<MedicineTransfer />} />
              <Route path="/try" element={<GuestWelcome />} />
              <Route path="/admin/guest-trials" element={<AdminGuestTrials />} />
              <Route path="/admin/guest-feedback" element={<AdminGuestFeedback />} />
              <Route path="/admin/feedback" element={<AdminGuestFeedback />} />
              <Route path="/admin/11plus-trials" element={<AdminGuestTrials product="11plus" />} />
              <Route path="/practice" element={<MedicinePracticeStudio />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/schools" element={<Schools />} />
              <Route path="/schools/:classId" element={<SchoolClass />} />
              <Route path="/schools/:classId/students/:studentId" element={<SchoolStudent />} />
              <Route path="/classes" element={<MyClasses />} />
              <Route path="/join-class/:token" element={<JoinClass />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/about" element={isMedicineSite() ? <MedicineInfo/> : <AboutUs />} />
              <Route path="/medicine" element={<Medicine />} />
              <Route path="/medicine/practice" element={<MedicinePracticeStudio />} />
              <Route path="/medicine/examples" element={<PracticeExamples />} />
              <Route path="/medicine/:code" element={<GuestWelcome />} />
              <Route path="/11plus/:code" element={<GuestWelcome />} />
              <Route path="/examples" element={<PracticeExamples />} />
              <Route path="/faq" element={isMedicineSite() ? <MedicineInfo faq/> : <Faq />} />
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/stt-bakeoff" element={<AdminSttBakeoff />} />
              <Route path="/admin/school-finder" element={<AdminSchoolFinder />} />
              <Route path="/admin/question-review" element={<AdminQuestionReview />} />
              <Route path="/admin/interview-question-review" element={<AdminInterviewQuestionReview />} />
              <Route path="/admin/interview-flow-builder" element={<AdminInterviewFlowBuilder />} />
              <Route path="/admin/interview-flow-builder/:flowId" element={<AdminInterviewFlowEditor />} />
              <Route path="/admin/unreleased-interviews" element={<AdminUnreleasedInterviews />} />
              <Route path="/admin/medicine-interviews" element={<AdminMedicineInterviews />} />
              <Route path="/admin/medicine-portal" element={<AdminMedicinePortal />} />
              <Route path="/admin/medicine-lab" element={<AdminMedicineLab />} />
              <Route path="/admin/medicine-review" element={<AdminMedicineReview />} />
              {import.meta.env.DEV && <Route path="/__dev/medicine-lab" element={<AdminMedicineLab localPreview />} />}
              {MedicineDesignPreview && <Route path="/__dev/medicine-design" element={<MedicineDesignPreview />} />}
              <Route path="/admin/medicine-landing-preview" element={<AdminMedicineLandingPreview />} />
              <Route path="/admin/landing-previews" element={<AdminLandingPreviews />} />
              <Route path="/admin/preview-features" element={<AdminPreviewFeatures />} />
              <Route path="/admin/lab" element={<AdminInterviewLab />} />
              <Route path="/admin/lab/run" element={<AdminLabRun />} />
              <Route path="/admin/creators" element={<AdminCreators />} />
              <Route path="/creator" element={<CreatorDashboard />} />
              <Route path="/r/:code" element={<ReferralLanding />} />
              <Route path="/redeem" element={<RedeemCode />} />
              <Route path="/interview-guide" element={<InterviewGuidePage />} />
              <Route path="/admin/logs" element={<AdminLogs />} />
              {/* Temporary standalone demo route for the practice minigames */}
              <Route
                path="/minigames"
                element={
                  <div className="container mx-auto px-4 py-8 max-w-6xl">
                    <h1 className="sr-only">Practice minigames</h1>
                    <MinigameSection />
                  </div>
                }
              />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          <MedicineFeedbackDock />
        </BrowserRouter>
      </div>
    </ClickSpark>
  );
};

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <PipCustomizationProvider>
            <SecurityProvider>
              <AppContent />
            </SecurityProvider>
          </PipCustomizationProvider>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
