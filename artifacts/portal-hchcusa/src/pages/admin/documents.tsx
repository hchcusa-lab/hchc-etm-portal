import { useState } from "react";
import {
  getGetAdminDocumentsQueryKey,
  getGetAdminPoliciesQueryKey,
  getGetAdminPolicySignaturesQueryKey,
  useGetAdminDocuments,
  useGetAdminPolicies,
  useGetAdminPolicySignatures,
  usePublishAdminPolicy,
  useRequestUploadUrl,
  useReviewAdminDocument,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import { Check, X, Loader2, Download, FileText, ShieldAlert, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PolicyAudienceFields, PolicyAssignmentDialog, defaultPolicyAudience } from "./policy-assignment";

export function AdminDocuments() {
  const { data: documents, isLoading } = useGetAdminDocuments({
    query: { queryKey: getGetAdminDocumentsQueryKey(), staleTime: 10_000, refetchOnMount: "always" },
  });
  const reviewDoc = useReviewAdminDocument();
  const { data: policies = [], isError: policiesError } = useGetAdminPolicies({ query: { queryKey: getGetAdminPoliciesQueryKey(), staleTime: 10_000, refetchOnMount: "always" } });
  const [publicationAudience, setPublicationAudience] = useState(defaultPolicyAudience);
  const [assignmentPolicy, setAssignmentPolicy] = useState<{ id: string; title: string } | null>(null);
  const requestUrl = useRequestUploadUrl();
  const publishPolicy = usePublishAdminPolicy();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [reviewNote, setReviewNote] = useState("");
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"approve" | "reject" | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [expandedPolicyId, setExpandedPolicyId] = useState<string | null>(null);
  const {
    data: signatures = [],
    isLoading: signaturesLoading,
    isError: signaturesError,
  } = useGetAdminPolicySignatures(expandedPolicyId ?? "", {
    query: {
      queryKey: getGetAdminPolicySignaturesQueryKey(expandedPolicyId ?? ""),
      enabled: Boolean(expandedPolicyId),
      staleTime: 10_000,
    },
  });

  const publishFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (file.type !== "application/pdf" || file.size < 1 || file.size > 50 * 1024 * 1024) { toast({ title: "A PDF up to 50 MB is required", variant: "destructive" }); return; }
    const title = window.prompt("Policy title (shown to candidates)")?.trim();
    const requestedSlug = window.prompt("Policy slug (lowercase letters, numbers, hyphens)")?.trim();
    const consentVersion = window.prompt("Electronic consent version", "v1")?.trim();
    const slug = requestedSlug?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!title || !slug || !consentVersion) {
      toast({ title: "Policy details are required", description: "Enter a title, a slug containing letters or numbers, and a consent version.", variant: "destructive" });
      event.target.value = "";
      return;
    }
    if (title.length > 200 || slug.length > 120 || consentVersion.length > 80) {
      toast({ title: "Policy details are too long", description: "Shorten the title, slug, or consent version and try again.", variant: "destructive" });
      event.target.value = "";
      return;
    }
    setPublishing(true);
    try {
      const authToken = await getToken({ skipCache: true });
      if (!authToken) throw new Error("Your administrator session expired. Please sign in again.");
      const { uploadURL, uploadToken, uploadId } = await requestUrl.mutateAsync({ data: { name: file.name, size: file.size, contentType: "application/pdf" } });
      const upload = await fetch(uploadURL, { method: "PUT", body: file, headers: { "Authorization": `Bearer ${authToken}`, "Content-Type": "application/pdf", "X-Upload-Token": uploadToken } });
      if (!upload.ok) {
        const detail = await upload.json().catch(() => null) as { error?: string } | null;
        throw new Error(detail?.error ?? "Private PDF upload was rejected");
      }
      await publishPolicy.mutateAsync({ data: { uploadId, slug, title, fileName: file.name, sizeBytes: file.size, consentVersion, consentText: "I agree to use electronic records and signatures and acknowledge that I have reviewed this policy.", assignment: publicationAudience } });
      queryClient.invalidateQueries({ queryKey: getGetAdminPoliciesQueryKey() });
      toast({ title: "Policy published", description: "The original PDF and this version are immutable." });
    } catch (error) { toast({ title: "Publication failed", description: error instanceof Error ? error.message : "Unable to publish policy.", variant: "destructive" }); }
    finally { setPublishing(false); event.target.value = ""; }
  };

  if (isLoading) return <div className="p-8 text-center" data-testid="loading-indicator"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!documents) return null;

  const handleReview = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedDocId || !reviewDecision) return;

    reviewDoc.mutate({
      id: selectedDocId,
      data: {
        decision: reviewDecision,
        note: reviewNote || undefined
      }
    }, {
      onSuccess: () => {
        toast({ title: `Document ${reviewDecision}d` });
        queryClient.invalidateQueries({ queryKey: getGetAdminDocumentsQueryKey() });
        setReviewOpen(false);
        setReviewNote("");
        setSelectedDocId(null);
        setReviewDecision(null);
      },
      onError: (error) => toast({ title: "Review failed", description: error instanceof Error ? error.message : "The decision could not be saved.", variant: "destructive" }),
    });
  };

  const openReviewDialog = (id: string, decision: "approve" | "reject") => {
    setSelectedDocId(id);
    setReviewDecision(decision);
    setReviewNote("");
    setReviewOpen(true);
  };

  return (
    <div className="max-w-5xl space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-medium mb-2">Candidate Documents</h1>
          <p className="text-muted-foreground text-lg">Review and manage candidate document submissions.</p>
        </div>
      </header>
      <section className="bg-card border rounded-xl p-6 space-y-4">
        <div className="flex justify-between gap-4"><div><h2 className="font-semibold text-lg">Signable policies</h2><p className="text-sm text-muted-foreground">Choose the audience before publishing an immutable PDF version. You can change assignments later without changing signatures.</p></div><Button asChild disabled={publishing}><label className="cursor-pointer"><input type="file" disabled={publishing || (publicationAudience.audience === "cohort" && !publicationAudience.cohortId)} className="hidden" accept="application/pdf,.pdf" onChange={publishFile} />{publishing ? "Publishing…" : "Upload & publish PDF"}</label></Button></div>
        <PolicyAudienceFields value={publicationAudience} onChange={setPublicationAudience} disabled={publishing} />
        {policiesError && <p role="alert" className="text-destructive">Published policies could not be loaded.</p>}
        <div className="divide-y">
          {policies.map(policy => {
            const expanded = expandedPolicyId === policy.id;
            return <div key={policy.id} className="py-4 text-sm">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="font-medium">{policy.title} v{policy.version}</p>
                  <p className="text-muted-foreground">{policy.signatureCount} completed signatures · PDF SHA-256: {policy.contentSha256}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAssignmentPolicy({ id: policy.id, title: `${policy.title} v${policy.version}` })}>Manage assignment</Button>
                  <Button size="sm" variant="outline" asChild><a href={policy.downloadUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1 h-4 w-4" />Review PDF</a></Button>
                  <Button size="sm" variant="outline" asChild><a href={`/api/storage/policies/${policy.id}/download`}><Download className="mr-1 h-4 w-4" />Download PDF</a></Button>
                  <Button size="sm" variant={expanded ? "secondary" : "default"} onClick={() => setExpandedPolicyId(expanded ? null : policy.id)} aria-expanded={expanded} aria-controls={`policy-signatures-${policy.id}`}>
                    {expanded ? <ChevronUp className="mr-1 h-4 w-4" /> : <ChevronDown className="mr-1 h-4 w-4" />} Signatures ({policy.signatureCount})
                  </Button>
                </div>
              </div>
              {expanded && <div id={`policy-signatures-${policy.id}`} className="mt-4 rounded-md border bg-muted/20">
                {signaturesLoading && <p className="p-4 text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading completed signatures…</p>}
                {signaturesError && <p className="p-4 text-destructive">Signature records could not be loaded. Please try again.</p>}
                {!signaturesLoading && !signaturesError && signatures.length === 0 && <p className="p-4 text-muted-foreground">No completed signatures for this policy version.</p>}
                {!signaturesLoading && !signaturesError && signatures.map(signature => <div key={signature.id} className="border-t p-4 first:border-t-0">
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                      <p className="font-medium">{signature.signerName}</p>
                      <p className="text-muted-foreground">{signature.signerEmail}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Signed (UTC): {new Date(signature.signedAt).toISOString()} · {signature.signatureType} signature · consent {signature.consentVersion}</p>
                      <p className="mt-1 break-all text-xs text-muted-foreground">Document SHA-256: {signature.contentSha256}</p>
                      <p className="mt-1 break-all text-xs text-muted-foreground">Signature SHA-256: {signature.signatureSha256}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button size="sm" variant="outline" asChild><a href={policy.downloadUrl} target="_blank" rel="noopener noreferrer">Review PDF</a></Button>
                      <Button size="sm" variant="outline" asChild><a href={signature.policyDownloadUrl}><Download className="mr-1 h-4 w-4" />PDF</a></Button>
                      <Button size="sm" variant="outline" asChild><a href={signature.evidenceDownloadUrl}><Download className="mr-1 h-4 w-4" />Evidence</a></Button>
                    </div>
                  </div>
                </div>)}
              </div>}
            </div>;
          })}
          {!policies.length && <p className="text-sm text-muted-foreground">No policies published.</p>}
        </div>
      </section>

      <div className="space-y-4">
        {documents.map(doc => (
          <section key={doc.id} className="bg-card border rounded-xl shadow-sm overflow-hidden" data-testid={`card-admin-document-${doc.id}`}>
            <div className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <h3 className="font-medium text-lg break-all" data-testid={`text-filename-${doc.id}`}>
                    <FileText className="w-5 h-5 inline-block mr-2 text-muted-foreground mb-0.5" />
                    {doc.fileName}
                  </h3>
                  <Badge variant={doc.status === "quarantined" ? "secondary" : doc.status === "approved" ? "default" : "destructive"} data-testid={`badge-status-${doc.id}`}>
                    {doc.status}
                  </Badge>
                  <Badge variant="outline">{doc.contentType}</Badge>
                </div>
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>
                    <span className="font-medium text-foreground">Owner:</span> {doc.ownerEmail}
                  </p>
                  <p>
                    {(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB
                    <span className="mx-2">•</span>
                    Submitted {new Date(doc.createdAt).toLocaleString()}
                  </p>
                  {doc.reviewedAt && (
                    <p>Reviewed {new Date(doc.reviewedAt).toLocaleString()}</p>
                  )}
                </div>
                {doc.reviewNote && (
                  <div className="mt-4 text-sm bg-muted/50 p-3 rounded-md border border-border" data-testid={`text-review-note-${doc.id}`}>
                    <span className="font-medium mr-2 text-foreground">Review Note:</span>
                    {doc.reviewNote}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 lg:flex-col lg:items-end">
                {doc.downloadUrl && (
                  <Button size="sm" variant="outline" asChild className="w-full lg:w-auto justify-start" data-testid={`button-download-${doc.id}`}>
                    <a href={doc.downloadUrl} target="_blank" rel="noopener noreferrer">
                      <Download className="w-4 h-4 mr-2" /> Download
                    </a>
                  </Button>
                )}
                {doc.status === "quarantined" && (
                  <div className="flex gap-2 w-full lg:w-auto">
                    <Button size="sm" variant="outline" className="flex-1 lg:flex-none text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/20" onClick={() => openReviewDialog(doc.id, "reject")} data-testid={`button-reject-${doc.id}`}>
                      <X className="w-4 h-4 mr-1" /> Reject
                    </Button>
                    <Button size="sm" className="flex-1 lg:flex-none" onClick={() => openReviewDialog(doc.id, "approve")} data-testid={`button-approve-${doc.id}`}>
                      <Check className="w-4 h-4 mr-1" /> Approve
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>
        ))}
        {documents.length === 0 && (
          <div className="bg-card border rounded-xl p-12 text-center text-muted-foreground" data-testid="empty-admin-documents">
            <ShieldAlert className="w-10 h-10 mx-auto mb-4 text-muted-foreground/30" />
            <p>No documents found.</p>
          </div>
        )}
      </div>

      {assignmentPolicy && <PolicyAssignmentDialog key={assignmentPolicy.id} versionId={assignmentPolicy.id} title={assignmentPolicy.title} onClose={() => setAssignmentPolicy(null)} />}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{reviewDecision === "approve" ? "Approve Document" : "Reject Document"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReview} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="reviewNote">Review Note (Optional)</Label>
              <Textarea
                id="reviewNote" 
                value={reviewNote} 
                onChange={(e) => setReviewNote(e.target.value)} 
                maxLength={500}
                placeholder="Add any comments or reasons for your decision..."
                className="min-h-[100px] resize-none"
                data-testid="input-review-note"
              />
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => setReviewOpen(false)} data-testid="button-cancel-review">Cancel</Button>
              <Button type="submit" disabled={reviewDoc.isPending} variant={reviewDecision === "reject" ? "destructive" : "default"} data-testid="button-confirm-review">
                {reviewDoc.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Confirm {reviewDecision === "approve" ? "Approval" : "Rejection"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
