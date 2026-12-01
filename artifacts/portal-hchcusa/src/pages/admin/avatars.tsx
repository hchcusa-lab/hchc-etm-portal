import { useState } from "react";
import { useGetAdminOverview, useCreateAdminAvatarAssignment } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { getGetAdminOverviewQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Loader2, Bot, Plus, FileText, PlayCircle, ShieldCheck, ExternalLink } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BrandLogo } from "@/components/brand-logo";

export function AdminAvatars() {
  const { data: overview, isLoading } = useGetAdminOverview();
  const assignAvatar = useCreateAdminAvatarAssignment();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedAgent, setSelectedAgent] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [detailsAgentId, setDetailsAgentId] = useState("");

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return null;
  const detailsAgent = overview.avatarCatalog.find((agent) => agent.id === detailsAgentId);
  const formatBytes = (value: number) => value >= 1024 * 1024
    ? `${(value / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(value / 1024))} KB`;

  const handleAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !selectedUser) return;

    assignAvatar.mutate({ data: { avatarAgentId: selectedAgent, userId: selectedUser } }, {
      onSuccess: () => {
        toast({ title: "Avatar Assigned Successfully" });
        setAssignOpen(false);
        queryClient.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() });
      },
      onError: () => {
        toast({ title: "Assignment Failed", variant: "destructive" });
      }
    });
  };

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="flex items-start gap-4">
          <BrandLogo variant="badge" className="h-10 w-10 sm:h-12 sm:w-12" />
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-secondary">HCHC Inc. · AI Operations</p>
            <h1 className="text-3xl font-display font-medium mb-2">Avatar Catalog</h1>
            <p className="text-muted-foreground text-lg">Manage intelligent agents and assignments.</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium text-muted-foreground" aria-label="Avatar catalog summary">
              <span className="rounded-full border border-border bg-card px-3 py-1">{overview.avatarCatalog.length} Avatars</span>
              <span className="rounded-full border border-border bg-card px-3 py-1">
                {overview.avatarCatalog.reduce((total, agent) => total + agent.assets.length, 0)} managed files
              </span>
            </div>
          </div>
        </div>
        
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="w-4 h-4 mr-2" />
              Assign Agent
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Assign Agent to ETM</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleAssign} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label>Select Agent</Label>
                <Select value={selectedAgent} onValueChange={setSelectedAgent}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose an agent..." />
                  </SelectTrigger>
                  <SelectContent>
                    {overview.avatarCatalog.map(agent => (
                      <SelectItem key={agent.id} value={agent.id}>
                        {agent.identity} - {agent.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Select Executive Team Member</Label>
                <Select value={selectedUser} onValueChange={setSelectedUser}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a member..." />
                  </SelectTrigger>
                  <SelectContent>
                    {overview.members.map(member => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.profile.displayName} ({member.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={assignAvatar.isPending || !selectedAgent || !selectedUser}>
                  {assignAvatar.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Confirm Assignment
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {overview.avatarCatalog.map(agent => (
          <div key={agent.id} className="bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
            <div className="p-6 flex flex-col items-center text-center border-b bg-muted/10">
              <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-primary-foreground mb-4 shadow-sm">
                <Bot className="w-8 h-8" />
              </div>
              <h3 className="font-display text-xl font-medium mb-1">{agent.identity}</h3>
              <p className="text-sm text-muted-foreground">{agent.title}</p>
            </div>
            <div className="p-6 bg-card flex-1">
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm font-medium">Managed media</span>
                <span className="text-sm text-muted-foreground">{agent.assets.length}</span>
              </div>
              <div className="space-y-2">
                {agent.assets.slice(0, 3).map(asset => (
                  <div key={asset.id} className="text-xs text-muted-foreground truncate flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0"></span>
                    {asset.fileName}
                  </div>
                ))}
                {agent.assets.length > 3 && (
                  <div className="text-xs text-muted-foreground pl-3.5 italic">
                    +{agent.assets.length - 3} more assets
                  </div>
                )}
                {agent.assets.length === 0 && (
                  <div className="text-xs text-muted-foreground italic">No managed media available.</div>
                )}
              </div>
            </div>
            <div className="p-4 border-t bg-muted/5">
              <Button
                variant="ghost"
                className="w-full text-sm"
                onClick={() => setDetailsAgentId(agent.id)}
                aria-label={`View details for ${agent.identity}`}
              >
                View Details
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={Boolean(detailsAgentId)} onOpenChange={(open) => !open && setDetailsAgentId("")}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>{detailsAgent?.identity ?? "Avatar details"}</DialogTitle>
            <DialogDescription>
              {detailsAgent?.title}. Media is stored privately and is available only to administrators and the assigned ETM.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
            <ShieldCheck className="h-4 w-4 text-secondary shrink-0" aria-hidden="true" />
            <span>{detailsAgent?.assets.length ?? 0} managed files</span>
          </div>
          <div className="overflow-y-auto space-y-2 pr-1">
            {detailsAgent?.assets.map((asset) => {
              const Icon = asset.mediaType === "video/mp4" ? PlayCircle : FileText;
              return (
                <div key={asset.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border p-3">
                  <Icon className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-words">{asset.fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {asset.mediaType === "video/mp4" ? "MP4 video" : "Word document"} · {formatBytes(asset.sizeBytes)} · Version {asset.version}
                    </p>
                  </div>
                  {asset.available ? (
                    <Button variant="outline" size="sm" asChild className="w-full sm:w-auto">
                      <a
                        href={`/api/portal/avatar-assets/${encodeURIComponent(asset.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${asset.fileName}`}
                      >
                        Open <ExternalLink className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Unavailable</span>
                  )}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}