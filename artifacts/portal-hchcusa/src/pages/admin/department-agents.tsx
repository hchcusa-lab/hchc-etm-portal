import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminDepartmentAgentsQueryKey,
  getGetAdminOverviewQueryKey,
  useAssignAdminDepartmentMember,
  useCreateAdminDepartmentWorkItem,
  useDecideAdminDepartmentApproval,
  useGetAdminDepartmentAgents,
  useGetAdminOverview,
  useProvisionAdminCfoDepartment,
  useReviewAdminDepartmentBlueprint,
  useUpdateAdminDepartmentAgent,
  type DepartmentActionType,
} from "@workspace/api-client-react";
import { Activity, Building2, Check, FileCheck2, Loader2, Pause, Play, Plus, ShieldCheck, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

const label = (value: string) => value.replaceAll("_", " ");

export function AdminDepartmentAgents() {
  const { data: agents, isLoading } = useGetAdminDepartmentAgents({ query: { queryKey: getGetAdminDepartmentAgentsQueryKey(), refetchOnMount: "always" } });
  const { data: overview } = useGetAdminOverview({ query: { queryKey: getGetAdminOverviewQueryKey() } });
  const provision = useProvisionAdminCfoDepartment();
  const review = useReviewAdminDepartmentBlueprint();
  const updateAgent = useUpdateAdminDepartmentAgent();
  const assign = useAssignAdminDepartmentMember();
  const createWork = useCreateAdminDepartmentWorkItem();
  const decide = useDecideAdminDepartmentApproval();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selectedMember, setSelectedMember] = useState("");
  const [workTitle, setWorkTitle] = useState("");
  const [workDescription, setWorkDescription] = useState("");
  const [actionType, setActionType] = useState<DepartmentActionType>("internal_finance");

  const refresh = () => queryClient.invalidateQueries({ queryKey: getGetAdminDepartmentAgentsQueryKey() });
  const fail = (error: unknown) => toast({ title: "Action failed", description: error instanceof Error ? error.message : "The change could not be saved.", variant: "destructive" });
  const eligibleMembers = overview?.members.filter((member) => member.role === "etm" && member.status === "active") ?? [];

  if (isLoading) return <div className="p-10 text-center"><Loader2 className="mx-auto h-7 w-7 animate-spin" aria-label="Loading department agents" /></div>;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">Administrator governance</p>
          <h1 className="mt-1 text-3xl font-display font-medium">Department Agents</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">Control blueprints, autonomy, membership, durable queues, and human approvals. No live financial systems are connected.</p>
        </div>
        <Button onClick={() => provision.mutate(undefined, { onSuccess: () => { toast({ title: "CFO workspace provisioned" }); void refresh(); }, onError: fail })} disabled={provision.isPending}>
          {provision.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Provision CFO agent
        </Button>
      </header>

      {agents?.length === 0 && <section className="rounded-2xl border bg-card p-10 text-center"><Building2 className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><h2 className="text-xl font-medium">No department agents</h2><p className="mt-2 text-sm text-muted-foreground">Provision the governed CFO workspace from the supplied Financial Department Blueprint.</p></section>}

      {agents?.map((agent) => {
        const currentBlueprint = agent.blueprints.find((item) => item.id === agent.department.activeBlueprintVersionId) ?? agent.blueprints[0];
        const pendingApprovals = agent.approvals.filter((item) => item.status === "pending");
        return (
          <section key={agent.department.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="border-b p-5 sm:p-7">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="mb-2 flex flex-wrap gap-2"><Badge>{agent.department.status}</Badge><Badge variant="outline">{label(agent.department.autonomyLevel)}</Badge><Badge variant="outline">{agent.members.length} members</Badge></div>
                  <h2 className="text-2xl font-display font-medium">{agent.department.name}</h2>
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{agent.department.description}</p>
                </div>
                <div className="flex gap-2">
                  {agent.department.status === "active"
                    ? <Button variant="outline" onClick={() => updateAgent.mutate({ departmentId: agent.department.id, data: { status: "paused" } }, { onSuccess: () => void refresh(), onError: fail })}><Pause className="mr-2 h-4 w-4" />Pause</Button>
                    : agent.department.activeBlueprintVersionId && <Button onClick={() => updateAgent.mutate({ departmentId: agent.department.id, data: { status: "active" } }, { onSuccess: () => void refresh(), onError: fail })}><Play className="mr-2 h-4 w-4" />Activate</Button>}
                </div>
              </div>
            </div>
            <Tabs defaultValue="blueprint" className="p-5 sm:p-7">
              <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-5">
                <TabsTrigger value="blueprint">Blueprint</TabsTrigger><TabsTrigger value="members">Members</TabsTrigger><TabsTrigger value="work">Work queue</TabsTrigger><TabsTrigger value="approvals">Approvals</TabsTrigger><TabsTrigger value="policy">Policy</TabsTrigger>
              </TabsList>
              <TabsContent value="blueprint" className="mt-6 space-y-5">
                {currentBlueprint && <>
                  <div className="flex flex-col gap-4 rounded-xl border bg-muted/25 p-5 sm:flex-row sm:items-start sm:justify-between">
                    <div><div className="flex gap-2"><Badge variant="outline">Version {currentBlueprint.version}</Badge><Badge>{currentBlueprint.status}</Badge></div><h3 className="mt-3 font-medium">{currentBlueprint.title}</h3><p className="mt-1 text-sm text-muted-foreground">{currentBlueprint.payload.mission}</p></div>
                    <div className="flex gap-2">
                      {currentBlueprint.status === "draft" && <Button onClick={() => review.mutate({ departmentId: agent.department.id, blueprintId: currentBlueprint.id, data: { action: "approve" } }, { onSuccess: () => { toast({ title: "Blueprint approved" }); void refresh(); }, onError: fail })}><FileCheck2 className="mr-2 h-4 w-4" />Approve</Button>}
                      {currentBlueprint.status === "approved" && <Button onClick={() => review.mutate({ departmentId: agent.department.id, blueprintId: currentBlueprint.id, data: { action: "activate" } }, { onSuccess: () => { toast({ title: "Blueprint activated" }); void refresh(); }, onError: fail })}><Play className="mr-2 h-4 w-4" />Activate</Button>}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3"><div className="rounded-xl border p-4"><p className="text-2xl font-display">{currentBlueprint.payload.sections.length}</p><p className="text-xs text-muted-foreground">Operating sections</p></div><div className="rounded-xl border p-4"><p className="text-2xl font-display">{currentBlueprint.payload.kpis.length}</p><p className="text-xs text-muted-foreground">KPIs</p></div><div className="rounded-xl border p-4"><p className="text-2xl font-display">{currentBlueprint.unresolvedQuestions.length}</p><p className="text-xs text-muted-foreground">Open decisions</p></div></div>
                  <div className="grid gap-3 md:grid-cols-2">{currentBlueprint.payload.sections.map((section) => <div key={section.key} className="rounded-xl border p-4"><h4 className="font-medium">{section.name}</h4><p className="mt-1 text-sm text-muted-foreground">{section.summary}</p></div>)}</div>
                </>}
              </TabsContent>
              <TabsContent value="members" className="mt-6 space-y-5">
                <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-end">
                  <div className="flex-1"><Label htmlFor={`member-${agent.department.id}`}>Active ETM</Label><Select value={selectedMember} onValueChange={setSelectedMember}><SelectTrigger id={`member-${agent.department.id}`} className="mt-2"><SelectValue placeholder="Choose an ETM" /></SelectTrigger><SelectContent>{eligibleMembers.map((member) => <SelectItem key={member.id} value={member.id}>{member.profile.displayName} · {member.profile.title || "ETM"}</SelectItem>)}</SelectContent></Select></div>
                  <Button disabled={!selectedMember || assign.isPending} onClick={() => assign.mutate({ departmentId: agent.department.id, data: { userId: selectedMember, membershipRole: "member" } }, { onSuccess: () => { toast({ title: "Department member assigned" }); setSelectedMember(""); void refresh(); }, onError: fail })}><Users className="mr-2 h-4 w-4" />Assign member</Button>
                </div>
                <div className="divide-y rounded-xl border">{agent.members.map((member) => <div key={member.id} className="flex items-center justify-between gap-4 p-4"><div><p className="font-medium">{member.displayName}</p><p className="text-xs text-muted-foreground">{member.verifiedEmail}</p></div><Badge variant="outline">{member.membershipRole}</Badge></div>)}{agent.members.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No ETMs assigned.</p>}</div>
              </TabsContent>
              <TabsContent value="work" className="mt-6 space-y-5">
                <form className="grid gap-3 rounded-xl border p-4" onSubmit={(event) => { event.preventDefault(); createWork.mutate({ departmentId: agent.department.id, data: { title: workTitle, description: workDescription, actionType, priority: "normal" } }, { onSuccess: () => { toast({ title: "Work item created" }); setWorkTitle(""); setWorkDescription(""); void refresh(); }, onError: fail }); }}>
                  <Label htmlFor={`title-${agent.department.id}`}>Create durable work item</Label><Input id={`title-${agent.department.id}`} value={workTitle} onChange={(event) => setWorkTitle(event.target.value)} placeholder="Work item title" required /><Textarea value={workDescription} onChange={(event) => setWorkDescription(event.target.value)} placeholder="Expected outcome and evidence" required />
                  <div className="flex flex-col gap-3 sm:flex-row"><Select value={actionType} onValueChange={(value) => setActionType(value as DepartmentActionType)}><SelectTrigger aria-label="Action policy"><SelectValue /></SelectTrigger><SelectContent>{agent.toolPolicies.filter((policy) => policy.enabled).map((policy) => <SelectItem key={policy.id} value={policy.actionType}>{policy.label}</SelectItem>)}</SelectContent></Select><Button type="submit" disabled={!workTitle.trim() || createWork.isPending}>Add to queue</Button></div>
                </form>
                <div className="divide-y rounded-xl border">{agent.workItems.map((item) => <div key={item.id} className="p-4"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{label(item.status)}</Badge><Badge variant="outline">{label(item.actionType)}</Badge></div><p className="mt-2 font-medium">{item.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.description}</p></div>)}</div>
              </TabsContent>
              <TabsContent value="approvals" className="mt-6">
                <div className="divide-y rounded-xl border">{pendingApprovals.map((approval) => { const work = agent.workItems.find((item) => item.id === approval.workItemId); return <div key={approval.id} className="p-4"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex gap-2"><Badge variant="destructive">{label(approval.actionType)}</Badge><Badge variant="outline">expires {new Date(approval.expiresAt).toLocaleString()}</Badge></div><p className="mt-2 font-medium">{work?.title ?? "Department action"}</p><p className="mt-1 text-sm text-muted-foreground">{approval.requestSummary}</p></div><div className="flex gap-2"><Button size="sm" onClick={() => decide.mutate({ approvalId: approval.id, data: { decision: "approve", note: "Approved in Department Agent control center." } }, { onSuccess: () => { toast({ title: "Action approved" }); void refresh(); }, onError: fail })}><Check className="mr-1 h-4 w-4" />Approve</Button><Button size="sm" variant="outline" onClick={() => decide.mutate({ approvalId: approval.id, data: { decision: "reject", note: "Rejected in Department Agent control center." } }, { onSuccess: () => void refresh(), onError: fail })}><X className="mr-1 h-4 w-4" />Reject</Button></div></div></div>; })}{pendingApprovals.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No pending approvals.</p>}</div>
              </TabsContent>
              <TabsContent value="policy" className="mt-6 space-y-3">
                <div className="rounded-xl border border-amber-300/50 bg-amber-50 p-4 text-sm text-amber-950"><ShieldCheck className="mb-2 h-5 w-5" /><strong>Human control remains mandatory.</strong> No route in this release can move funds, file regulated submissions, change access, delete records, or contact an external provider.</div>
                {agent.toolPolicies.map((policy) => <div key={policy.id} className="flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"><div><p className="font-medium">{policy.label}</p><p className="text-sm text-muted-foreground">{policy.description}</p></div><div className="flex gap-2"><Badge variant="outline">{label(policy.minimumAutonomy)}</Badge>{policy.requiresApproval && <Badge variant="destructive">approval required</Badge>}</div></div>)}
              </TabsContent>
            </Tabs>
          </section>
        );
      })}
    </div>
  );
}