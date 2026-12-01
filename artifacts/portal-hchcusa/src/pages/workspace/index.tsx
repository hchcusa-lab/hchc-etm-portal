import {
  useGetPortalMe,
  useGetPortalTraining,
  useGetPortalMeetings,
  useGetPortalAnnouncements,
  useGetPortalOpportunities,
  useGetPortalPolicies,
  useGetPortalUpdates,
  useMarkPortalAppUpdateRead,
  getGetPortalUpdatesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  CheckSquare,
  GraduationCap,
  ArrowRight,
  FileText,
  Calendar,
  Bell,
  Briefcase,
  Check,
  CircleAlert,
  ExternalLink,
  Stethoscope,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { IntegrationProviderCard } from "@/components/integration-provider-card";

export function Workspace() {
  const queryClient = useQueryClient();
  const { data: me, isLoading: meLoading } = useGetPortalMe();
  const { data: training, isLoading: trainingLoading } = useGetPortalTraining();
  const { data: meetings, isLoading: meetingsLoading } = useGetPortalMeetings();
  const { data: announcements, isLoading: announcementsLoading } =
    useGetPortalAnnouncements();
  const { data: opportunities, isLoading: opportunitiesLoading } =
    useGetPortalOpportunities();
  const { data: policies, isLoading: policiesLoading } = useGetPortalPolicies();
  const { data: portalUpdates, isLoading: updatesLoading, isError: updatesError, refetch: refetchUpdates } = useGetPortalUpdates();
  const markRead = useMarkPortalAppUpdateRead();

  const isLoading =
    meLoading ||
    trainingLoading ||
    meetingsLoading ||
    announcementsLoading ||
    opportunitiesLoading ||
    policiesLoading;

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-muted rounded w-1/3 mb-8"></div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-muted rounded-xl"></div>
          ))}
        </div>
      </div>
    );
  }

  if (!me || !training || !meetings || !announcements || !opportunities || !policies)
    return null;

  const activeAssignments = me.assignments.filter(
    (a) => a.status !== "completed",
  );
  const missingCompliance = me.complianceRecords.filter(
    (c) => c.status !== "compliant",
  );
  const unreadAnnouncements = announcements.filter((a) => !a.read);
  const pendingTraining = training.filter(
    (t) => t.status !== "completed" && t.required,
  );
  const openOpportunities = opportunities.filter((o) => o.status === "open");
  const upcomingMeetings = meetings
    .filter((m) => new Date(m.startsAt) > new Date())
    .slice(0, 3);
  const unreadCount = portalUpdates?.unreadCount ?? 0;
  const markUpdateRead = (id: string) => {
    markRead.mutate({ id }, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetPortalUpdatesQueryKey() });
      },
    });
  };
  const unsignedPolicies = policies.filter((policy) => !policy.signed);

  return (
    <div className="space-y-8 pb-12">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
        <BrandLogo variant="badge" className="h-10 w-10 sm:h-12 sm:w-12" />
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
            HCHC Inc. · Executive workspace
          </p>
          <h1 className="text-3xl font-display font-medium text-foreground tracking-tight mb-2">
            Welcome,{" "}
            {me.profile.preferredName || me.profile.displayName.split(" ")[0]}
          </h1>
          <p className="text-muted-foreground text-lg">
            Executive Operations Overview
          </p>
        </div>
        </div>
        <a
          href="#whats-new"
          aria-label={`What's New. ${unreadCount} unread updates`}
          data-testid="link-whats-new-bell"
          className="relative mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unreadCount > 0 && <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold leading-none text-destructive-foreground" data-testid="badge-unread-update-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
        </a>
      </header>

      {unreadCount > 0 && (
        <aside className="flex flex-col gap-4 rounded-2xl border border-secondary/30 bg-secondary/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6" role="status" data-testid="banner-unread-updates">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card text-secondary"><Bell className="h-4 w-4" aria-hidden="true" /></div>
            <div>
              <p className="font-semibold">{portalUpdates?.updates.find((update) => !update.read)?.title ?? `${unreadCount} new updates from HCHC`}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{portalUpdates?.updates.find((update) => !update.read)?.summary ?? "A quick look at what changed in your workspace."}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" className="shrink-0" onClick={() => {
              const newestUnread = portalUpdates?.updates.find((update) => !update.read);
              if (newestUnread) markUpdateRead(newestUnread.id);
            }} disabled={markRead.isPending} data-testid="button-dismiss-newest-update">Got it</Button>
            <Button asChild variant="ghost" className="shrink-0" data-testid="button-view-whats-new">
              <Link href="#whats-new">Review updates <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></Link>
            </Button>
          </div>
        </aside>
      )}

      <section
        className="rounded-xl border border-primary/30 bg-primary/5 p-5 shadow-sm sm:p-6"
        aria-labelledby="required-policies-heading"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 id="required-policies-heading" className="text-xl font-display font-medium">
                Required policy acknowledgments
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {unsignedPolicies.length === 0
                ? "All published policy acknowledgments are complete."
                : `${unsignedPolicies.length} ${unsignedPolicies.length === 1 ? "policy requires" : "policies require"} your signature.`}
            </p>
          </div>
          {unsignedPolicies.length > 0 && (
            <Button asChild>
              <Link href="/workspace/documents">Review &amp; sign <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          )}
        </div>
        <div className="mt-5 divide-y divide-border rounded-lg border border-border bg-card">
          {policies.map((policy) => (
            <div key={policy.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium">{policy.title} <span className="text-muted-foreground">v{policy.version}</span></p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {policy.signed ? "Signed" : "Signature required"} · PDF SHA-256: {policy.contentSha256}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="outline" asChild>
                  <a href={policy.downloadUrl} target="_blank" rel="noopener noreferrer">View PDF</a>
                </Button>
                {!policy.signed && <Button size="sm" asChild><Link href="/workspace/documents">Review &amp; sign</Link></Button>}
              </div>
            </div>
          ))}
          {policies.length === 0 && <p className="p-4 text-sm text-muted-foreground">No policies are currently published.</p>}
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded bg-primary/10 flex items-center justify-center text-primary">
              <CheckSquare className="w-5 h-5" />
            </div>
            <h3 className="font-medium">Assignments</h3>
          </div>
          <div className="mt-auto">
            <div className="text-3xl font-display mb-1">
              {activeAssignments.length}
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Active tasks pending
            </p>
            <Button
              variant="outline"
              className="w-full justify-between"
              asChild
            >
              <Link href="/workspace/assignments">
                View Tasks <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded bg-secondary/10 flex items-center justify-center text-secondary">
              <Bell className="w-5 h-5" />
            </div>
            <h3 className="font-medium">Communications</h3>
          </div>
          <div className="mt-auto">
            <div className="text-3xl font-display mb-1">
              {unreadAnnouncements.length}
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Unread announcements
            </p>
            <Button
              variant="outline"
              className="w-full justify-between"
              asChild
            >
              <Link href="/workspace/communications">
                Read News <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded bg-muted flex items-center justify-center text-muted-foreground">
              <GraduationCap className="w-5 h-5 text-foreground" />
            </div>
            <h3 className="font-medium">Training</h3>
          </div>
          <div className="mt-auto">
            <div className="text-3xl font-display mb-1">
              {pendingTraining.length === 0
                ? "Up to date"
                : pendingTraining.length}
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              {pendingTraining.length === 0
                ? "All courses complete"
                : "Required modules pending"}
            </p>
            <Button
              variant="outline"
              className="w-full justify-between"
              asChild
            >
              <Link href="/workspace/training">
                Open Catalog <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded bg-muted flex items-center justify-center text-muted-foreground">
              <Briefcase className="w-5 h-5 text-foreground" />
            </div>
            <h3 className="font-medium">Opportunities</h3>
          </div>
          <div className="mt-auto">
            <div className="text-3xl font-display mb-1">
              {openOpportunities.length}
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Internal openings
            </p>
            <Button
              variant="outline"
              className="w-full justify-between"
              asChild
            >
              <Link href="/workspace/opportunities">
                Browse Openings <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>

        <IntegrationProviderCard
          integration={me.integrations.find((integration) => integration.provider === "cna_buddy")}
          fallbackLabel="CNA Buddy"
          description="Open CNA training with your HCHC executive account."
          actionLabel="Open CNA Buddy"
          icon={<Stethoscope className="w-5 h-5" />}
        />
      </div>

      <section id="whats-new" aria-labelledby="whats-new-heading" className="scroll-mt-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Product notes</p>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-secondary" aria-hidden="true" />
              <h2 id="whats-new-heading" className="text-2xl font-display">What’s New</h2>
              {unreadCount > 0 && <span className="rounded-full bg-secondary/10 px-2.5 py-1 text-xs font-semibold text-foreground">{unreadCount} unread</span>}
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Release notes from the HCHC team</p>
        </div>
        {updatesLoading ? (
          <div className="grid gap-3 md:grid-cols-2" aria-label="Loading updates" data-testid="skeleton-whats-new">
            <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
            <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
          </div>
        ) : updatesError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-card p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="error-whats-new">
            <div className="flex items-start gap-3">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <p className="text-sm">Updates are temporarily unavailable.</p>
            </div>
            <Button variant="outline" onClick={() => void refetchUpdates()} data-testid="button-retry-whats-new">Try again</Button>
          </div>
        ) : portalUpdates?.updates.length ? (
          <div className="grid gap-3 md:grid-cols-2" data-testid="list-whats-new">
            {portalUpdates.updates.map((update) => {
              const safeLink = update.link?.startsWith("/") && !update.link.startsWith("//") ? update.link : null;
              return (
                <article key={update.id} className={`relative overflow-hidden rounded-xl border bg-card p-5 shadow-sm ${update.read ? "border-border" : "border-secondary/40"}`} data-testid={`card-portal-update-${update.id}`}>
                  {!update.read && <span className="absolute inset-y-0 left-0 w-1 bg-secondary" aria-hidden="true" />}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{update.read ? "Update" : "New"}</span>
                        <time className="text-xs text-muted-foreground" dateTime={update.publishedAt}>{new Date(update.publishedAt).toLocaleDateString([], { dateStyle: "medium" })}</time>
                      </div>
                      <h3 className="text-xl font-display leading-snug" data-testid={`text-update-title-${update.id}`}>{update.title}</h3>
                    </div>
                    {!update.read && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-secondary" aria-label="Unread" />}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground" data-testid={`text-update-summary-${update.id}`}>{update.summary}</p>
                  {update.details && <p className="mt-3 whitespace-pre-wrap border-t border-border pt-3 text-sm leading-6 text-foreground/80">{update.details}</p>}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{update.publishedByName || "HCHC"}</span>
                      <span className="font-mono">Release {update.deploymentId}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {!update.read && (
                        <Button type="button" size="sm" variant="ghost" disabled={markRead.isPending} onClick={() => markUpdateRead(update.id)} data-testid={`button-mark-update-read-${update.id}`}>
                          <Check className="mr-1.5 h-4 w-4" aria-hidden="true" /> Mark read
                        </Button>
                      )}
                      {safeLink && <Button asChild size="sm" variant="outline" data-testid={`link-update-${update.id}`}><Link href={safeLink} onClick={() => { if (!update.read) markUpdateRead(update.id); }}>Open <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" /></Link></Button>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-8 text-center" data-testid="empty-whats-new">
            <Sparkles className="mx-auto h-6 w-6 text-secondary" aria-hidden="true" />
            <p className="mt-3 font-medium">You’re up to date</p>
            <p className="mt-1 text-sm text-muted-foreground">New workspace releases will be noted here.</p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-display font-medium">
              Upcoming Briefings
            </h2>
            <Button variant="link" size="sm" asChild>
              <Link href="/workspace/communications">View all</Link>
            </Button>
          </div>
          <div className="bg-card border border-border rounded-xl shadow-sm divide-y divide-border">
            {upcomingMeetings.map((meeting) => (
              <div key={meeting.id} className="p-4 flex items-start gap-4">
                <Calendar className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{meeting.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {new Date(meeting.startsAt).toLocaleString([], {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </p>
                </div>
                {meeting.rsvpStatus === "attending" && (
                  <span className="inline-flex items-center rounded-full bg-secondary/10 px-2 py-1 text-xs font-medium text-secondary">
                    Attending
                  </span>
                )}
              </div>
            ))}
            {upcomingMeetings.length === 0 && (
              <div className="p-8 text-center text-muted-foreground">
                <p className="text-sm">No upcoming briefings scheduled.</p>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-display font-medium">
              Recent Documents
            </h2>
            <Button variant="link" size="sm" asChild>
              <Link href="/workspace/documents">View all</Link>
            </Button>
          </div>
          <div className="bg-card border border-border rounded-xl shadow-sm divide-y divide-border">
            {me.documents.slice(0, 3).map((doc) => (
              <div key={doc.id} className="p-4 flex items-center gap-4">
                <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{doc.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
              </div>
            ))}
            {me.documents.length === 0 && (
              <div className="p-8 text-center text-muted-foreground">
                <p className="text-sm">No documents uploaded yet.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
