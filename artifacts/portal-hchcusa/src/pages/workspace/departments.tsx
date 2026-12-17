import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetPortalDepartmentsQueryKey,
  useCreatePortalDepartmentApprovalRequest,
  useGetPortalDepartments,
  useUpdatePortalDepartmentWorkItem,
  type DepartmentWorkItem,
} from "@workspace/api-client-react";
import { AlertTriangle, Building2, CheckCircle2, Clock3, Loader2, LockKeyhole, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";

const statusLabel = (value: string) => value.replaceAll("_", " ");

export function DepartmentOperations() {
  const { data: workspaces, isLoading, isError } = useGetPortalDepartments({
    query: { queryKey: getGetPortalDepartmentsQueryKey(), staleTime: 5_000, refetchOnMount: "always" },
  });
  const updateWork = useUpdatePortalDepartmentWorkItem();
  const requestApproval = useCreatePortalDepartmentApprovalRequest();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [evidence, setEvidence] = useState<Record<string, string>>({});

  const refresh = () => queryClient.invalidateQueries({ queryKey: getGetPortalDepartmentsQueryKey() });
  const update = (departmentId: string, item: DepartmentWorkItem, status: "in_progress" | "blocked" | "completed") => {
    const evidenceNote = evidence[item.id]?.trim();
    updateWork.mutate({
      departmentId,
      workItemId: item.id,
      data: {
        status,
        ...(status === "completed" ? { completionEvidence: [{ note: evidenceNote || "" }] } : {}),
        ...(status === "blocked" ? { blockedReason: evidenceNote || "Blocked pending administrator guidance" } : {}),
      },
    }, {
      onSuccess: () => { toast({ title: `Work item ${statusLabel(status)}` }); void refresh(); },
      onError: (error) => toast({ title: "Update failed", description: error instanceof Error ? error.message : "The work item could not be updated.", variant: "destructive" }),
    });
  };

  if (isLoading) return <div className="p-10 text-center"><Loader2 className="mx-auto h-7 w-7 animate-spin" aria-label="Loading department operations" /></div>;
  if (isError) return <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6" role="alert">Department operations could not be loaded.</div>;

  return (
    <div className="space-y-8">
      <header className="flex items-start gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Building2 className="h-6 w-6" /></div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">Governed executive operations</p>
          <h1 className="mt-1 text-3xl font-display font-medium">Department Operations Center</h1>
          <p className="mt-2 text-muted-foreground">Assigned work, operating guidance, evidence, and human approvals in one controlled workspace.</p>
        </div>
      </header>

      {workspaces?.length === 0 && (
        <section className="rounded-2xl border bg-card p-10 text-center">
          <Building2 className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
          <h2 className="text-xl font-medium">No department assignment yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">An administrator must assign your ETM account to an active department.</p>
        </section>
      )}

      {workspaces?.map((workspace) => {
        const completion = workspace.workItems.length
          ? Math.round((workspace.metrics.completed / workspace.workItems.length) * 100)
          : 0;
        return (
          <section key={workspace.department.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="border-b bg-primary px-5 py-6 text-primary-foreground sm:px-7">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <div className="mb-2 flex flex-wrap gap-2">
                    <Badge className="bg-white/15 text-white hover:bg-white/20">{workspace.membershipRole}</Badge>
                    <Badge className="bg-white/15 text-white hover:bg-white/20">{statusLabel(workspace.department.autonomyLevel)}</Badge>
                  </div>
                  <h2 className="text-2xl font-display font-medium">{workspace.department.name}</h2>
                  <p className="mt-2 max-w-2xl text-sm text-primary-foreground/75">{workspace.department.description}</p>
                </div>
                <div className="min-w-40">
                  <div className="mb-2 flex justify-between text-xs"><span>Work complete</span><span>{completion}%</span></div>
                  <Progress value={completion} className="h-2 bg-white/20" />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-5">
              {[
                ["Open", workspace.metrics.open],
                ["Blocked", workspace.metrics.blocked],
                ["Overdue", workspace.metrics.overdue],
                ["Complete", workspace.metrics.completed],
                ["Approvals", workspace.metrics.pendingApproval],
              ].map(([label, value]) => <div key={label} className="bg-card p-4"><p className="text-2xl font-display">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}
            </div>
            {workspace.blueprint && (
              <div className="border-b bg-muted/25 px-5 py-4 sm:px-7">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Active blueprint · Version {workspace.blueprint.version}</p>
                <p className="mt-1 text-sm">{workspace.blueprint.payload.mission}</p>
              </div>
            )}
            <div className="divide-y">
              {workspace.workItems.map((item) => {
                const approval = workspace.approvals.find((entry) => entry.workItemId === item.id);
                const consequential = !["general", "internal_finance"].includes(item.actionType);
                return (
                  <article key={item.id} className="p-5 sm:p-7">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <Badge variant={item.status === "completed" ? "secondary" : "outline"}>{statusLabel(item.status)}</Badge>
                          <Badge variant="outline">{item.priority}</Badge>
                          {consequential && <Badge variant="destructive"><LockKeyhole className="mr-1 h-3 w-3" />approval gated</Badge>}
                        </div>
                        <h3 className="font-medium">{item.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
                        {item.dueAt && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Due {new Date(item.dueAt).toLocaleDateString()}</p>}
                        {approval && <p className="mt-2 text-xs font-medium">Approval: <span className="capitalize">{approval.status}</span>{approval.status === "pending" ? ` · expires ${new Date(approval.expiresAt).toLocaleString()}` : ""}</p>}
                      </div>
                      {!["completed", "rejected"].includes(item.status) && (
                        <div className="w-full space-y-2 lg:w-72">
                          <Input value={evidence[item.id] ?? ""} onChange={(event) => setEvidence((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Evidence note or blocked reason" aria-label={`Evidence for ${item.title}`} />
                          <div className="flex flex-wrap gap-2">
                            {item.status !== "in_progress" && item.status !== "needs_approval" && <Button size="sm" variant="outline" onClick={() => update(workspace.department.id, item, "in_progress")} disabled={updateWork.isPending}><Play className="mr-1 h-3.5 w-3.5" />Start</Button>}
                            {consequential && !approval && <Button size="sm" variant="outline" onClick={() => requestApproval.mutate({ departmentId: workspace.department.id, workItemId: item.id, data: { requestSummary: `Approval requested to complete: ${item.title}`, expiresInHours: 24 } }, { onSuccess: () => { toast({ title: "Approval requested" }); void refresh(); }, onError: (error) => toast({ title: "Request failed", description: error instanceof Error ? error.message : undefined, variant: "destructive" }) })} disabled={requestApproval.isPending}><LockKeyhole className="mr-1 h-3.5 w-3.5" />Request approval</Button>}
                            <Button size="sm" variant="outline" onClick={() => update(workspace.department.id, item, "blocked")} disabled={updateWork.isPending}><AlertTriangle className="mr-1 h-3.5 w-3.5" />Block</Button>
                            <Button size="sm" onClick={() => update(workspace.department.id, item, "completed")} disabled={updateWork.isPending || !evidence[item.id]?.trim()}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Complete</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
              {workspace.workItems.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">No work has been assigned to this department.</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}