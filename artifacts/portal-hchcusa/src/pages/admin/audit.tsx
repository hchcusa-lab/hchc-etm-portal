import { useGetAdminOverview } from "@workspace/api-client-react";
import { Loader2, ShieldAlert } from "lucide-react";

export function AdminAudit() {
  const { data: overview, isLoading } = useGetAdminOverview();

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return null;

  return (
    <div className="max-w-5xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Audit Log</h1>
        <p className="text-muted-foreground text-lg">System security and critical event ledger.</p>
      </header>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="bg-muted/50 border-b text-muted-foreground uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-4 font-medium">Timestamp</th>
                <th className="px-6 py-4 font-medium">Action</th>
                <th className="px-6 py-4 font-medium">Entity Type</th>
                <th className="px-6 py-4 font-medium">Entity ID</th>
                <th className="px-6 py-4 font-medium">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-xs">
              {overview.auditEvents.map(event => (
                <tr key={event.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                    {new Date(event.createdAt).toLocaleString()}
                  </td>
                  <td className="px-6 py-4 font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      {event.action.includes('delete') || event.action.includes('remove') ? (
                        <ShieldAlert className="w-4 h-4 text-destructive" />
                      ) : null}
                      {event.action}
                    </div>
                  </td>
                  <td className="px-6 py-4">{event.entityType}</td>
                  <td className="px-6 py-4 text-muted-foreground">{event.entityId || '-'}</td>
                  <td className="px-6 py-4 text-muted-foreground truncate max-w-[200px]" title={JSON.stringify(event.metadata)}>
                    {event.metadata ? JSON.stringify(event.metadata) : '-'}
                  </td>
                </tr>
              ))}
              {overview.auditEvents.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground font-sans text-sm">
                    No recent audit events recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}