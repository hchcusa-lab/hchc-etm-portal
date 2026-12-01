import { useGetAdminOverview } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Loader2 } from "lucide-react";
import { Fragment, useState } from "react";
import { MemberPolicyStatus } from "@/components/member-policy-status";

export function AdminMembers() {
  const { data: overview, isLoading } = useGetAdminOverview();
  const [selectedMember, setSelectedMember] = useState<string | null>(null);

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!overview) return null;

  return (
    <div className="max-w-5xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Member Roster</h1>
        <p className="text-muted-foreground text-lg">Executive team directory and status.</p>
      </header>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="bg-muted/50 border-b text-muted-foreground uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-4 font-medium">Member</th>
                <th className="px-6 py-4 font-medium">Role</th>
                <th className="px-6 py-4 font-medium">Department</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Policy evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {overview.members.map(member => (
                <Fragment key={member.id}>
                <tr className="hover:bg-muted/30 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="w-8 h-8 rounded border">
                        <AvatarFallback className="rounded bg-primary/10 text-primary text-xs">
                          {member.profile.displayName?.substring(0, 2).toUpperCase() || 'ET'}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium text-foreground">{member.profile.displayName}</p>
                        <p className="text-xs text-muted-foreground">{member.profile.title || 'No Title'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 capitalize">{member.role}</td>
                  <td className="px-6 py-4">{member.profile.department || '-'}</td>
                  <td className="px-6 py-4">
                    <Badge variant={member.status === 'active' ? 'secondary' : 'outline'} className="uppercase text-[10px]">
                      {member.status}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button className="text-primary font-medium hover:underline" aria-expanded={selectedMember === member.id}
                      onClick={() => setSelectedMember(selectedMember === member.id ? null : member.id)}>
                      {selectedMember === member.id ? "Hide evidence" : "View policy status"}
                    </button>
                  </td>
                </tr>
                {selectedMember === member.id && <tr><td colSpan={5} className="px-6 py-4 bg-muted/20"><MemberPolicyStatus userId={member.id} /></td></tr>}
                </Fragment>
              ))}
              {overview.members.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    No members found in the roster.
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