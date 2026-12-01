import { useGetAdminOverview } from "@workspace/api-client-react";
import { Link } from "wouter";
import { 
  Users, 
  Inbox, 
  Fingerprint, 
  ShieldCheck,
  Activity,
  ArrowRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";

export function AdminOverview() {
  const { data: overview, isLoading } = useGetAdminOverview();

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return null;

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex items-start gap-4">
        <BrandLogo variant="badge" className="h-10 w-10 sm:h-12 sm:w-12" />
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-secondary">HCHC Inc. · Administrator workspace</p>
          <h1 className="text-3xl font-display font-medium mb-2">Administration</h1>
          <p className="text-muted-foreground text-lg">System overview and executive roster management.</p>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-3 text-muted-foreground mb-3">
            <Users className="w-5 h-5" />
            <h3 className="font-medium text-sm">Total Users</h3>
          </div>
          <p className="text-3xl font-display">{overview.users}</p>
        </div>
        <div className="bg-card border rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-3 text-muted-foreground mb-3">
            <Inbox className="w-5 h-5" />
            <h3 className="font-medium text-sm">Pending Intakes</h3>
          </div>
          <p className="text-3xl font-display">{overview.pendingIntakes}</p>
        </div>
        <div className="bg-card border rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-3 text-muted-foreground mb-3">
            <Fingerprint className="w-5 h-5" />
            <h3 className="font-medium text-sm">Avatars</h3>
          </div>
          <p className="text-3xl font-display">{overview.avatars}</p>
        </div>
        <div className="bg-card border rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-3 text-muted-foreground mb-3">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-medium text-sm">Assignments</h3>
          </div>
          <p className="text-3xl font-display">{overview.assignments}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-card border rounded-xl shadow-sm flex flex-col p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded bg-primary/10 flex items-center justify-center text-primary">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-medium">Member Roster</h2>
          </div>
          <p className="text-muted-foreground mb-6 flex-1">
            Manage ETM profiles, verify identities, and assign roles across the organization.
          </p>
          <Button variant="outline" className="w-full justify-between" asChild>
            <Link href="/admin/members">
              Manage Members <ArrowRight className="w-4 h-4" />
            </Link>
          </Button>
        </div>

        <div className="bg-card border rounded-xl shadow-sm flex flex-col p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded bg-secondary/10 flex items-center justify-center text-secondary">
              <Inbox className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-medium">Intake Review</h2>
          </div>
          <p className="text-muted-foreground mb-6 flex-1">
            Review and approve pending applicant submissions and invitations.
          </p>
          <Button variant="outline" className="w-full justify-between" asChild>
            <Link href="/admin/intakes">
              Review Intakes <ArrowRight className="w-4 h-4" />
            </Link>
          </Button>
        </div>
        
        <div className="bg-card border rounded-xl shadow-sm flex flex-col p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded bg-muted flex items-center justify-center text-foreground">
              <Fingerprint className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-medium">Avatar Catalog</h2>
          </div>
          <p className="text-muted-foreground mb-6 flex-1">
            Assign agents to ETMs and manage the agent source asset library.
          </p>
          <Button variant="outline" className="w-full justify-between" asChild>
            <Link href="/admin/avatars">
              Manage Avatars <ArrowRight className="w-4 h-4" />
            </Link>
          </Button>
        </div>

        <div className="bg-card border rounded-xl shadow-sm flex flex-col p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded bg-muted flex items-center justify-center text-foreground">
              <Activity className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-medium">System Logs</h2>
          </div>
          <p className="text-muted-foreground mb-6 flex-1">
            Review integration statuses and audit critical system events.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" asChild>
              <Link href="/admin/integrations">Integrations</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/admin/audit">Audit Log</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}