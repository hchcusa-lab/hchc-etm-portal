import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Menu, X, ArrowRight } from "lucide-react";
import { policies } from "./policy-content";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { useGetLegalPolicies, useGetLegalPolicyVersion } from "@workspace/api-client-react";

interface PoliciesProps {
  slug?: string;
}

export default function Policies({ slug }: PoliciesProps) {
  const currentSlug = slug || "privacy";
  const tracked = ["privacy", "terms", "acceptable-use"].includes(currentSlug);
  const versionId = new URLSearchParams(window.location.search).get("version");
  const release = useGetLegalPolicies({ query: { queryKey: ["/api/legal-policies"], enabled: tracked && !versionId, staleTime: 0 } });
  const archived = useGetLegalPolicyVersion(versionId ?? "", { query: { queryKey: ["/api/legal-policies", versionId], enabled: tracked && Boolean(versionId) } });
  const snapshot = versionId ? archived.data : release.data?.find(policy => policy.slug === currentSlug);
  const basePolicy = policies.find(p => p.slug === currentSlug) || policies[0];
  const activePolicy = useMemo(() => snapshot ? {
    ...basePolicy, title: snapshot.title,
    lastUpdated: new Date(snapshot.publishedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }),
    sections: snapshot.sections.map(section => ({ ...section, content: <div dangerouslySetInnerHTML={{ __html: section.html }} /> })),
  } : basePolicy, [snapshot, basePolicy]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${activePolicy.title} | HCHC Executive Portal`;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = description?.content;
    if (description) description.content = activePolicy.summary;
    return () => {
      document.title = previousTitle;
      if (description && previousDescription !== undefined) description.content = previousDescription;
    };
  }, [activePolicy.summary, activePolicy.title]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.filter(e => e.isIntersecting);
        if (intersecting.length > 0) {
          // Find the intersecting section closest to the top
          intersecting.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          setActiveSection(intersecting[0].target.id);
        }
      },
      { rootMargin: "-100px 0px -40% 0px", threshold: 0 }
    );

    activePolicy.sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activePolicy]);

  // Scroll to top and reset active section when switching policies
  useEffect(() => {
    window.scrollTo({ top: 0 });
    setActiveSection(""); 
    trackEvent("policy_viewed", { policy: activePolicy.slug });
  }, [activePolicy.slug]);

  if (tracked && (!snapshot || snapshot.slug !== currentSlug)) {
    const failed = versionId ? archived.isError : release.isError;
    return <main className="min-h-screen flex items-center justify-center p-6">
      <section className="space-y-4 text-center" role={failed ? "alert" : "status"}>
        <h1 className="text-xl font-medium">{failed || snapshot ? "Policy version unavailable" : "Loading policy…"}</h1>
        <p>{failed ? "We could not load the policy. Reload to try again." : snapshot ? "This version belongs to another policy." : "Retrieving the published policy text."}</p>
        <Button variant="outline" asChild><Link href="/policies">Policy Center</Link></Button>
      </section>
    </main>;
  }

  return (
    <main className="min-h-screen bg-background text-foreground pb-20">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex min-h-20 w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <BrandLogo className="h-10 w-10" />
            <span>
              <span className="block font-display text-lg font-medium tracking-tight">HCHC Inc.</span>
              <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Policy Center</span>
            </span>
          </Link>
          <Button variant="outline" asChild>
            <Link href="/sign-in">Portal sign in</Link>
          </Button>
        </div>
      </header>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex flex-col lg:flex-row lg:gap-12 xl:gap-16">
          
          {/* Mobile Sidebar Toggle */}
          <div className="lg:hidden mb-8">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-policy-navigation"
              className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-5 py-4 text-sm font-medium shadow-sm transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            >
              <span className="font-display text-base">Policy Navigation</span>
              {mobileMenuOpen ? <X className="h-5 w-5 text-muted-foreground" /> : <Menu className="h-5 w-5 text-muted-foreground" />}
            </button>
            
            {mobileMenuOpen && (
              <div id="mobile-policy-navigation" className="mt-3 rounded-xl border border-border bg-card p-5 shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                <h3 className="text-xs font-bold text-muted-foreground mb-3 uppercase tracking-wider">HCHC Policies</h3>
                <ul className="space-y-1 mb-6">
                  {policies.map(p => (
                    <li key={p.slug}>
                      <Link 
                        href={`/policies/${p.slug}`} 
                        onClick={() => setMobileMenuOpen(false)} 
                        className={`flex items-center justify-between rounded-md px-3 py-2.5 text-sm transition-colors ${p.slug === activePolicy.slug ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                      >
                        {p.title}
                        {p.slug === activePolicy.slug && <ArrowRight className="h-3 w-3" />}
                      </Link>
                    </li>
                  ))}
                </ul>
                <h3 className="text-xs font-bold text-muted-foreground mb-3 uppercase tracking-wider">Contents</h3>
                <ul className="space-y-1">
                  {activePolicy.sections.map(s => (
                    <li key={s.id}>
                      <a 
                        href={`#${s.id}`} 
                        onClick={() => setMobileMenuOpen(false)} 
                        className={`block rounded-md px-3 py-2 text-sm transition-colors ${activeSection === s.id ? 'bg-accent text-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                      >
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Desktop Sidebar */}
          <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0">
            <div className="sticky top-12 max-h-[calc(100vh-6rem)] overflow-y-auto pr-6 pb-8 custom-scrollbar">
              <h3 className="text-xs font-bold text-muted-foreground mb-4 uppercase tracking-wider">HCHC Policies</h3>
              <nav className="mb-10 flex flex-col space-y-1">
                {policies.map(p => (
                  <Link 
                    key={p.slug}
                    href={`/policies/${p.slug}`} 
                    className={`flex items-center justify-between rounded-lg px-4 py-2.5 text-sm transition-colors ${p.slug === activePolicy.slug ? 'bg-primary text-primary-foreground font-medium shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                  >
                    {p.title}
                  </Link>
                ))}
              </nav>

              <h3 className="text-xs font-bold text-muted-foreground mb-4 uppercase tracking-wider">Contents</h3>
              <nav className="flex flex-col space-y-1 border-l-2 border-border/60 pl-4">
                {activePolicy.sections.map(s => (
                  <a 
                    key={s.id}
                    href={`#${s.id}`} 
                    className={`block py-1.5 text-sm transition-all duration-200 ${activeSection === s.id ? 'text-primary font-medium -ml-[18px] border-l-2 border-primary pl-[16px]' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    {s.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          {/* Main Content Area */}
          <article className="flex-1 max-w-4xl min-w-0">
            <header className="mb-12">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-secondary mb-3 block">
                {activePolicy.eyebrow}
              </span>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-semibold tracking-tight text-foreground mb-6">
                {activePolicy.title}
              </h1>
              <p className="text-lg sm:text-xl text-muted-foreground mb-6 leading-relaxed max-w-3xl">
                {activePolicy.summary}
              </p>
              <div className="flex items-center text-sm text-muted-foreground border-t border-border pt-6 mt-2">
                <span className="uppercase tracking-wider text-xs font-medium mr-3">Last updated:</span> 
                <span className="bg-muted px-2.5 py-1 rounded-md font-medium text-foreground">{activePolicy.lastUpdated}</span>
              </div>
              {snapshot && <p className="mt-3 break-all text-xs text-muted-foreground" data-testid="policy-version">
                Immutable version: {snapshot.id}<br />SHA-256: {snapshot.contentSha256}
              </p>}
            </header>

            <div className="space-y-16">
              {activePolicy.sections.map(section => (
                <section key={section.id} id={section.id} className="scroll-mt-28">
                  <h2 className="text-xl sm:text-2xl font-display font-semibold tracking-tight text-foreground mb-5 pb-2 border-b border-border/50">
                    {section.title}
                  </h2>
                  <div className="prose prose-sm sm:prose-base dark:prose-invert max-w-none text-muted-foreground prose-p:leading-relaxed prose-headings:font-display prose-headings:font-medium prose-a:text-primary prose-a:no-underline hover:prose-a:underline prose-strong:text-foreground prose-strong:font-semibold">
                    {section.content}
                  </div>
                </section>
              ))}
            </div>
            
            <div className="mt-16 pt-8 border-t border-border">
              <p className="text-sm text-muted-foreground">
                End of document. For questions, please contact administration.
              </p>
            </div>
          </article>

        </div>
      </div>
    </main>
  );
}
