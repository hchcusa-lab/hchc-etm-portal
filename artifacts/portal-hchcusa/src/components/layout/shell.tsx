import { ReactNode } from "react";
import { CopyrightNotice } from "@/components/copyright-notice";
import { Link, useLocation } from "wouter";
import { 
  LayoutDashboard, 
  User, 
  CheckSquare, 
  ShieldCheck, 
  FileText, 
  GraduationCap, 
  Bot, 
  MessageSquare, 
  Briefcase, 
  Wallet,
  Settings,
  Users,
  Inbox,
  Fingerprint,
  Activity,
  AlertCircle,
  LogOut,
  Loader2,
  Menu,
  ChevronRight
  ,Building2,
  HeartPulse,
  Megaphone,
  CalendarRange
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getGetPortalMeQueryKey, useGetPortalMe, useGetMyLegalPolicyStatus, useAcceptLegalPolicies } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { LegalPolicyReview } from "@/components/legal-policy-review";
import { useClerk } from "@clerk/react";
import { BrandLogo } from "@/components/brand-logo";
import { PortalBackButton } from "@/components/portal-back-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ShellProps {
  children: ReactNode;
}

const WORKSPACE_NAV = [
  { href: "/workspace", label: "Overview", icon: LayoutDashboard },
  { href: "/workspace/profile", label: "Profile", icon: User },
  { href: "/workspace/assignments", label: "Assignments", icon: CheckSquare },
  { href: "/workspace/compliance", label: "Compliance", icon: ShieldCheck },
  { href: "/workspace/documents", label: "Documents", icon: FileText },
  { href: "/workspace/training", label: "Training", icon: GraduationCap },
  { href: "/workspace/assistant", label: "Assistant", icon: Bot },
  { href: "/workspace/communications", label: "Communications", icon: MessageSquare },
  { href: "/workspace/opportunities", label: "Opportunities", icon: Briefcase },
  { href: "/workspace/cpr-instructor-class", label: "CPR Instructor Class", icon: HeartPulse },
  { href: "/workspace/pay", label: "Pay", icon: Wallet },
  { href: "/workspace/departments", label: "Operations Center", icon: Building2 },
];

const ADMIN_NAV = [
  { href: "/admin", label: "Administration", icon: Settings },
  { href: "/admin/intakes", label: "Intakes", icon: Inbox },
  { href: "/admin/documents", label: "Documents", icon: FileText },
  { href: "/admin/members", label: "Members", icon: Users },
  { href: "/admin/avatars", label: "Avatars", icon: Fingerprint },
  { href: "/admin/integrations", label: "Integrations", icon: Activity },
  { href: "/admin/audit", label: "Audit Log", icon: ShieldCheck },
  { href: "/admin/department-agents", label: "Department Agents", icon: Building2 },
  { href: "/admin/course-cohorts", label: "Course Cohorts", icon: CalendarRange },
  { href: "/admin/updates", label: "What's New", icon: Megaphone },
];

export function Shell({ children }: ShellProps) {
  const [location] = useLocation();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const policyStatus = useGetMyLegalPolicyStatus({
    query: { queryKey: ["/api/portal/legal-policies"], staleTime: 0, refetchInterval: 60_000, retry: false },
  });
  const acceptPolicies = useAcceptLegalPolicies({
    mutation: { onSuccess: () => { void queryClient.invalidateQueries(); } },
  });
  const { data: me, isLoading: isMeLoading, isError: isMeError } = useGetPortalMe({
    query: { queryKey: getGetPortalMeQueryKey(), refetchInterval: 60_000, enabled: Boolean(policyStatus.data && !policyStatus.data.requiresReview) },
  });

  if (policyStatus.data?.requiresReview) {
    return (
      <main className="min-h-screen bg-muted/30 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-xl rounded-xl border bg-card p-6 shadow-sm">
          <LegalPolicyReview policies={policyStatus.data.policies} pending={acceptPolicies.isPending} error={acceptPolicies.isError}
            onConfirm={() => acceptPolicies.mutate({ data: {
              versionIds: policyStatus.data!.policies.map(policy => policy.id),
              acceptTerms: true, acceptAcceptableUse: true, acknowledgePrivacy: true,
            } })} />
          <Button variant="ghost" className="mt-4 w-full" onClick={() => signOut({ redirectUrl: import.meta.env.BASE_URL })}>Sign out instead</Button>
        </div>
      </main>
    );
  }

  if (policyStatus.isError) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <section className="max-w-lg space-y-4 text-center" role="alert">
          <h1 className="text-xl font-medium">Unable to verify portal access</h1>
          <p>Use the verified email on your approved invitation. If you already activated access, try again.</p>
          <Button onClick={() => void policyStatus.refetch()}>Try again</Button>
          <Button variant="ghost" onClick={() => signOut({ redirectUrl: import.meta.env.BASE_URL })}>Sign out</Button>
        </section>
      </main>
    );
  }

  if (policyStatus.isLoading || isMeLoading) {
    return (
      <main className="min-h-screen bg-muted/30 flex items-center justify-center px-4">
        <section className="flex flex-col items-center gap-3 text-center" aria-live="polite">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">Loading your portal access…</p>
        </section>
      </main>
    );
  }

  if (isMeError || !me) {
    return (
      <main className="min-h-screen bg-muted/30 flex items-center justify-center px-4 py-8">
        <section
          className="w-full max-w-lg rounded-2xl border bg-card p-6 sm:p-8 text-center shadow-sm"
          role="alert"
          aria-labelledby="portal-access-title"
        >
          <AlertCircle className="w-10 h-10 mx-auto mb-4 text-destructive" aria-hidden="true" />
          <h1 id="portal-access-title" className="text-2xl font-display font-medium mb-3">
            Portal access is not active
          </h1>
          <p className="text-muted-foreground leading-relaxed mb-5">
            You are signed in, but this account is not currently linked to an active HCHC Executive Portal member.
            This usually means the approved invitation has not been accepted with this same email address.
          </p>
          <ol className="text-left text-sm text-muted-foreground space-y-2 mb-6 list-decimal list-inside">
            <li>Open the approved invitation email and accept the invitation.</li>
            <li>Complete account setup using the invited email address.</li>
            <li>Return here and sign in again.</li>
          </ol>
          <Button type="button" onClick={() => signOut({ redirectUrl: "/" })}>
            Sign out and return to sign in
          </Button>
        </section>
      </main>
    );
  }

  const isAdmin = me?.role === "admin";
  const initials = me?.profile?.displayName?.substring(0, 2).toUpperCase() || "ET";

  return (
    <div className="flex min-h-screen bg-muted/30">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 flex-col fixed inset-y-0 left-0 bg-sidebar border-r border-sidebar-border z-10 shadow-sm">
        <div className="p-6 flex items-center gap-3">
          <BrandLogo className="h-9 w-9 rounded-lg border-sidebar-border shadow-sm" />
          <div className="flex flex-col">
            <span className="font-display font-medium text-sidebar-foreground text-lg leading-tight tracking-tight">HCHC Inc.</span>
            <span className="text-xs text-sidebar-foreground/60 font-medium uppercase tracking-wider">Executive Portal</span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          <div className="px-3 py-2 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider">
            Workspace
          </div>
          {WORKSPACE_NAV.map((item) => {
            const isActive = location === item.href;
            const Icon = item.icon;
            
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-200 group text-sm ${
                    isActive 
                      ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" 
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                  }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? "text-sidebar-primary" : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/80"}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {isAdmin && (
            <>
              <div className="px-3 py-2 mt-6 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider">
                Administration
              </div>
              {ADMIN_NAV.map((item) => {
                const isActive = location === item.href;
                const Icon = item.icon;
                
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-200 group text-sm ${
                        isActive 
                          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" 
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                      }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? "text-sidebar-primary" : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/80"}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        <div className="p-4 border-t border-sidebar-border">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="w-full h-auto flex items-center justify-start gap-3 px-2 py-2 hover:bg-sidebar-accent/50">
                <Avatar className="w-8 h-8 rounded border border-sidebar-border">
                  <AvatarFallback className="bg-sidebar-accent text-sidebar-foreground text-xs rounded">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-medium text-sidebar-foreground truncate">{me?.profile?.displayName || "Loading..."}</p>
                  <p className="text-xs text-sidebar-foreground/60 truncate capitalize">{me?.role || "ETM"}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-sidebar-foreground/40" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/workspace/profile" className="cursor-pointer">Profile Settings</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => signOut({ redirectUrl: "/" })} className="text-destructive focus:bg-destructive/10 cursor-pointer">
                <LogOut className="w-4 h-4 mr-2" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 md:pl-64">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between p-4 bg-sidebar border-b border-sidebar-border sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sidebar-foreground">
            <BrandLogo className="h-8 w-8 rounded-md border-sidebar-border" />
            <span className="font-display font-medium tracking-tight">HCHC Inc. Portal</span>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="text-sidebar-foreground">
                <Menu className="w-5 h-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Workspace</DropdownMenuLabel>
              {WORKSPACE_NAV.map((item) => {
                const isActive = location === item.href;
                return (
                  <DropdownMenuItem key={item.href} asChild>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center gap-2 cursor-pointer w-full ${isActive ? "bg-accent font-medium" : ""}`}
                  >
                    <item.icon className="w-4 h-4 text-muted-foreground" />
                    <span>{item.label}</span>
                  </Link>
                  </DropdownMenuItem>
                );
              })}
              {isAdmin && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Administration</DropdownMenuLabel>
                  {ADMIN_NAV.map((item) => {
                    const isActive = location === item.href;
                    return (
                      <DropdownMenuItem key={item.href} asChild>
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={`flex items-center gap-2 cursor-pointer w-full ${isActive ? "bg-accent font-medium" : ""}`}
                      >
                        <item.icon className="w-4 h-4 text-muted-foreground" />
                        <span>{item.label}</span>
                      </Link>
                      </DropdownMenuItem>
                    );
                  })}
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => signOut({ redirectUrl: "/" })} className="text-destructive">
                <LogOut className="w-4 h-4 mr-2" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div className="flex-1 overflow-auto">
          <div className="max-w-5xl mx-auto w-full p-4 md:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
             <div className="mb-5 flex items-center justify-between border-b border-border/70 pb-3">
               <PortalBackButton />
               <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                 HCHC Inc. · Executive Portal
               </span>
             </div>
            {children}
            <footer className="mt-12 border-t border-border pt-6 text-xs text-muted-foreground">
              <nav aria-label="Legal policies" className="flex flex-wrap gap-x-4 gap-y-2">
                <Link href="/policies/privacy" className="hover:text-foreground hover:underline">Privacy</Link>
                <Link href="/policies/terms" className="hover:text-foreground hover:underline">Terms</Link>
                <Link href="/policies/acceptable-use" className="hover:text-foreground hover:underline">Acceptable Use</Link>
                <Link href="/policies/cookies" className="hover:text-foreground hover:underline">Cookies</Link>
                <Link href="/policies/accessibility" className="hover:text-foreground hover:underline">Accessibility</Link>
              </nav>
              <CopyrightNotice className="mt-3" />
            </footer>
          </div>
        </div>
      </main>
    </div>
  );
}