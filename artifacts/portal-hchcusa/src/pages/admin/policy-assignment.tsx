import { useState } from "react";
import {
  useGetPolicyAssignmentOptions, getGetPolicyAssignmentOptionsQueryKey,
  useGetAdminPolicyAssignment, getGetAdminPolicyAssignmentQueryKey,
  useSetAdminPolicyAssignment, getGetPortalPoliciesQueryKey,
  type PolicyAssignmentInput,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

export const defaultPolicyAudience: PolicyAssignmentInput = { audience: "all", cohortId: null, memberIds: [] };

export function PolicyAudienceFields({ value, onChange, disabled }: {
  value: PolicyAssignmentInput; onChange: (value: PolicyAssignmentInput) => void; disabled?: boolean;
}) {
  const options = useGetPolicyAssignmentOptions({ query: { queryKey: getGetPolicyAssignmentOptionsQueryKey(), staleTime: 10_000, refetchOnMount: "always" } });
  const [search, setSearch] = useState("");
  return <fieldset disabled={disabled} className="space-y-3">
    <label className="block text-sm font-medium">Assign to
      <select aria-label="Policy audience" className="mt-1 block w-full rounded-md border bg-background p-2" value={value.audience}
        onChange={e => onChange({ audience: e.target.value as PolicyAssignmentInput["audience"], cohortId: null, memberIds: [] })}>
        <option value="all">All active members</option>
        <option value="cohort">Course cohort</option>
        <option value="selected">Selected members</option>
      </select>
    </label>
    {value.audience !== "all" && options.isLoading && <p role="status" className="text-sm">Loading assignment options…</p>}
    {value.audience !== "all" && options.isError && <p role="alert" className="text-sm text-destructive">Assignment options could not be loaded. <button type="button" className="underline" onClick={() => options.refetch()}>Retry</button></p>}
    {value.audience === "cohort" && <label className="block text-sm">Cohort
      <select aria-label="Course cohort" className="mt-1 block w-full rounded-md border bg-background p-2" value={value.cohortId ?? ""} onChange={e => onChange({ ...value, cohortId: e.target.value || null })}>
        <option value="">Choose a cohort</option>
        {options.data?.cohorts.map(cohort => <option key={cohort.id} value={cohort.id}>{cohort.label}</option>)}
      </select>
      <span className="text-muted-foreground">Applies to current and future active enrollments. Cancelled enrollments lose unsigned policy access.</span>
    </label>}
    {value.audience === "selected" && <div className="space-y-2">
      <input aria-label="Search members" placeholder="Search members by email" className="w-full rounded-md border bg-background p-2 text-sm" value={search} onChange={e => setSearch(e.target.value)} />
      <p className="text-sm">{value.memberIds.length} selected <button type="button" className="ml-2 underline" onClick={() => onChange({ ...value, memberIds: [] })}>Clear selections</button></p>
      <div className="max-h-48 overflow-y-auto rounded-md border p-2">
        {[...new Map([...(options.data?.members ?? []), ...value.memberIds.filter(id => !options.data?.members.some(m => m.id === id)).map(id => ({ id, label: `Unavailable member (${id})` }))].map(m => [m.id, m])).values()]
          .filter(m => m.label.toLowerCase().includes(search.toLowerCase())).map(member => <label key={member.id} className="flex items-center gap-2 py-1 text-sm">
            <input type="checkbox" checked={value.memberIds.includes(member.id)} onChange={e => onChange({ ...value, memberIds: e.target.checked ? [...value.memberIds, member.id] : value.memberIds.filter(id => id !== member.id) })} />{member.label}
          </label>)}
        {!options.isLoading && !options.isError && !options.data?.members.length && <p className="text-sm">No active members available.</p>}
      </div>
      <p className="text-sm text-muted-foreground">An empty selection removes this policy from all members’ assigned lists. Completed signatures and evidence are retained.</p>
    </div>}
  </fieldset>;
}

function AssignmentForm({ versionId, initial, onClose }: { versionId: string; initial: PolicyAssignmentInput; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  const mutation = useSetAdminPolicyAssignment();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault();
    if (!window.confirm("Save this audience? Removed members will lose access to unsigned policies. Completed signatures and evidence will remain unchanged.")) return;
    try {
      await mutation.mutateAsync({ versionId, data: value });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetAdminPolicyAssignmentQueryKey(versionId) }),
        queryClient.invalidateQueries({ queryKey: getGetPortalPoliciesQueryKey() }),
      ]);
      toast({ title: "Policy assignment saved" });
      onClose();
    } catch (error) { toast({ title: "Assignment could not be saved", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" }); }
  }}>
    <PolicyAudienceFields value={value} onChange={setValue} disabled={mutation.isPending} />
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>Cancel</Button>
      <Button disabled={mutation.isPending || (value.audience === "cohort" && !value.cohortId)}>{mutation.isPending ? "Saving…" : "Save assignment"}</Button>
    </div>
  </form>;
}

export function PolicyAssignmentDialog({ versionId, title, onClose }: { versionId: string; title: string; onClose: () => void }) {
  const current = useGetAdminPolicyAssignment(versionId, { query: { queryKey: getGetAdminPolicyAssignmentQueryKey(versionId), staleTime: 0, refetchOnMount: "always" } });
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent><DialogHeader><DialogTitle>Assign {title}</DialogTitle></DialogHeader>
      {current.isFetching ? <p role="status">Loading current assignment…</p> : current.isError ? <p role="alert">Assignment could not be loaded. <button className="underline" onClick={() => current.refetch()}>Retry</button></p> : current.data && <AssignmentForm versionId={versionId} initial={current.data} onClose={onClose} />}
    </DialogContent>
  </Dialog>;
}
