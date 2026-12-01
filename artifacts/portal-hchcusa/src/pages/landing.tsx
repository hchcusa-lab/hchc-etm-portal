import { Link } from "wouter";
import { CopyrightNotice } from "@/components/copyright-notice";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Activity, Users } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { YouTubeCarousel } from "@/components/youtube-carousel";
import { trackEvent } from "@/lib/analytics";

const STANDARD_VIDEOS = [
  "https://youtu.be/q1PbzGfZWCQ",
  "https://youtu.be/QnR6192i99s",
  "https://youtu.be/m1fHQE6BVMo",
  "https://youtu.be/kqIVzPaxTIU",
];

const SHORT_VIDEOS = [
  "https://youtube.com/shorts/PszTQVNSy5M?feature=share",
  "https://youtube.com/shorts/8FEtDnbkQeA",
  "https://youtube.com/shorts/L8_KtGMwlr0",
  "https://youtube.com/shorts/Vm7-1XYr_Ak",
];

export function Landing() {
  const trackSignIn = (location: string) => {
    trackEvent("sign_in_started", { location });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="min-h-20 flex items-center justify-between gap-4 px-4 py-4 sm:px-8 max-w-7xl mx-auto w-full">
        <Link href="/" className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <BrandLogo />
          <div className="flex flex-col">
            <span className="font-display font-medium text-xl tracking-tight">HCHC Inc.</span>
            <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Executive Portal</span>
          </div>
        </Link>
        <div className="flex gap-1 sm:gap-4">
          <Button variant="ghost" asChild>
            <Link href="/sign-in" onClick={() => trackSignIn("header")}>Sign In</Link>
          </Button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-4 py-12 text-center sm:py-16 max-w-6xl mx-auto w-full">
        <div className="mb-8 flex flex-col items-center gap-4">
          <BrandLogo variant="hero" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-secondary">HCHC Inc.</p>
            <p className="mt-1 text-sm font-medium text-muted-foreground">Healthcare leadership in motion</p>
          </div>
        </div>
        <div className="mb-14 w-full max-w-4xl">
          <YouTubeCarousel
            videos={SHORT_VIDEOS}
            eyebrow="Executive briefings · Shorts"
            title="A closer look at HCHC"
            description="Short-form updates and moments from the HCHC executive operation."
            variant="shorts"
          />
        </div>
        <h1 className="text-4xl md:text-6xl font-display font-medium tracking-tight text-primary mb-6">
          Executive Operations Center
        </h1>
        <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mb-12">
          A dedicated workspace for the HCHC Executive Team. Access secure documents, manage compliance, coordinate operations, and collaborate with your assigned intelligent agent.
        </p>

        <div className="grid md:grid-cols-3 gap-8 mb-14 w-full max-w-4xl text-left">
          <Link href="/sign-in" onClick={() => trackSignIn("secure_workspace_card")} className="group bg-card border border-border rounded-xl p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-primary mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="font-medium text-lg mb-2">Secure & Compliant</h3>
            <p className="text-sm text-muted-foreground">Encrypted document vault and automated compliance tracking tailored for healthcare executives.</p>
            <span className="mt-4 block text-xs font-semibold uppercase tracking-[0.12em] text-secondary">Enter secure workspace →</span>
          </Link>
          <Link href="/sign-in" onClick={() => trackSignIn("active_intelligence_card")} className="group bg-card border border-border rounded-xl p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-primary mb-4">
              <Activity className="w-6 h-6" />
            </div>
            <h3 className="font-medium text-lg mb-2">Active Intelligence</h3>
            <p className="text-sm text-muted-foreground">Every ETM works alongside a dedicated Avatar to process incoming intelligence and tasking.</p>
            <span className="mt-4 block text-xs font-semibold uppercase tracking-[0.12em] text-secondary">Explore the operation →</span>
          </Link>
          <Link href="/sign-in" onClick={() => trackSignIn("unified_operations_card")} className="group bg-card border border-border rounded-xl p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-primary mb-4">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="font-medium text-lg mb-2">Unified Operations</h3>
            <p className="text-sm text-muted-foreground">Seamless connectivity with HCHC systems, keeping the executive team aligned.</p>
            <span className="mt-4 block text-xs font-semibold uppercase tracking-[0.12em] text-secondary">Meet your workspace →</span>
          </Link>
        </div>

        <div className="mb-14 w-full max-w-4xl">
          <YouTubeCarousel
            videos={STANDARD_VIDEOS}
            eyebrow="HCHC Inc. · Leadership in motion"
            title="Inside the executive operation"
            description="Explore the ideas, people, and momentum behind the HCHC Executive Team."
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-4 items-center">
          <Button size="lg" className="w-full sm:w-auto px-8" asChild>
            <Link href="/sign-in" onClick={() => {
              trackSignIn("primary_cta");
              trackEvent("workspace_access_clicked");
            }}>Access Workspace</Link>
          </Button>
          <p className="text-sm text-muted-foreground mt-4 sm:mt-0 sm:ml-4">
            Invitation required for new accounts.
          </p>
        </div>
      </main>
      
      <footer className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">
        <nav aria-label="Legal policies" className="mb-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/policies/privacy" className="hover:text-foreground hover:underline">Privacy</Link>
          <Link href="/policies/terms" className="hover:text-foreground hover:underline">Terms</Link>
          <Link href="/policies/acceptable-use" className="hover:text-foreground hover:underline">Acceptable Use</Link>
          <Link href="/policies/cookies" className="hover:text-foreground hover:underline">Cookies</Link>
          <Link href="/policies/accessibility" className="hover:text-foreground hover:underline">Accessibility</Link>
        </nav>
        <CopyrightNotice />
      </footer>
    </div>
  );
}