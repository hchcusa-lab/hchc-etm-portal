import { useRef, useState } from "react";
import { useGetPortalMe, useGetPortalPolicies, useRequestUploadUrl, useCreatePortalDocument, useSignPortalPolicy, getGetPortalMeQueryKey, getGetPortalPoliciesQueryKey, type DocumentContentType } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Loader2, FileText, UploadCloud, Download, ShieldAlert, CheckCircle2, XCircle, Info } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trackEvent } from "@/lib/analytics";

const contentTypeByExtension: Record<string, DocumentContentType> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  mp4: "video/mp4",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function Documents() {
  const { data: me, isLoading } = useGetPortalMe();
  const requestUrl = useRequestUploadUrl();
  const createDoc = useCreatePortalDocument();
  const { data: policies = [], isError: policiesError } = useGetPortalPolicies({
    query: { queryKey: getGetPortalPoliciesQueryKey(), staleTime: 0, refetchOnMount: "always", refetchInterval: 30_000 },
  });
  const signPolicy = useSignPortalPolicy();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [policy, setPolicy] = useState<typeof policies[number] | null>(null);
  const [signatureType, setSignatureType] = useState<"typed" | "drawn">("typed");
  const [typedSignature, setTypedSignature] = useState("");
  const [consent, setConsent] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const points = useRef<string[]>([]);

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas || !drawing.current) return;
    const rect = canvas.getBoundingClientRect(); const x = Math.round((event.clientX - rect.left) * canvas.width / rect.width); const y = Math.round((event.clientY - rect.top) * canvas.height / rect.height);
    const context = canvas.getContext("2d"); if (!context) return;
    context.lineTo(x, y); context.stroke(); points.current.push(`${x},${y}`);
  };
  const openSign = (item: typeof policies[number]) => { setPolicy(item); setSignatureType("typed"); setTypedSignature(""); setConsent(false); points.current = []; };
  const downloadEvidence = (item: typeof policies[number]) => {
    if (!item.evidence) return;
    trackEvent("policy_evidence_downloaded", { policy_slug: item.slug, version: item.version, count: 1 });
    window.location.assign(`/api/portal/policy-evidence/${item.id}/download`);
  };
  const submitSignature = async () => {
    if (!policy || !consent) return;
    const drawnSignature = signatureType === "drawn" ? `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="180" viewBox="0 0 600 180"><path d="M ${points.current.join(" L ")}" fill="none" stroke="black" stroke-width="3"/></svg>` : undefined;
    if ((signatureType === "typed" && !typedSignature.trim()) || (signatureType === "drawn" && points.current.length < 2)) { toast({ title: "Signature required", description: "Enter or draw your signature before continuing.", variant: "destructive" }); return; }
    try {
      await signPolicy.mutateAsync({ versionId: policy.id, data: { signatureType, typedSignature: signatureType === "typed" ? typedSignature.trim() : undefined, drawnSignature, consentAccepted: true } });
      trackEvent("policy_signed", { policy_slug: policy.slug, version: policy.version, count: 1 });
      queryClient.invalidateQueries({ queryKey: getGetPortalPoliciesQueryKey() }); setPolicy(null);
      toast({ title: "Policy signed", description: "Your signed evidence has been recorded." });
    } catch { toast({ title: "Signature could not be recorded", variant: "destructive" }); }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      toast({ title: "File too large", description: "Maximum file size is 50MB.", variant: "destructive" });
      e.target.value = '';
      return;
    }
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = contentTypeByExtension[extension];
    if (!contentType || (file.type && file.type !== contentType)) {
      toast({ title: "Unsupported file", description: "Choose a PDF, JPEG, PNG, MP4, Word, or Excel file with a matching extension.", variant: "destructive" });
      e.target.value = "";
      return;
    }

    setUploading(true);
    try {
      // 1. Request URL
      const { uploadURL, uploadToken, uploadId } = await requestUrl.mutateAsync({
        data: {
          name: file.name,
          size: file.size,
          contentType,
        }
      });

      // 2. Put File directly
      const authToken = await getToken({ skipCache: true });
      if (!authToken) throw new Error("Your session expired. Please sign in again.");
      const uploadResponse = await fetch(uploadURL, {
        method: "PUT",
        body: file,
        headers: {
          "Authorization": `Bearer ${authToken}`,
          "Content-Type": contentType,
          "X-Upload-Token": uploadToken
        }
      });
      if (!uploadResponse.ok) {
        throw new Error("The private upload was rejected.");
      }

      // 3. Create Record
      await createDoc.mutateAsync({
        data: {
          uploadId,
          fileName: file.name,
          contentType,
          sizeBytes: file.size
        }
      });

      trackEvent("document_upload_completed", {
        content_type: contentType,
        size_mb: Math.round((file.size / 1024 / 1024) * 10) / 10,
      });
      toast({ title: "Document uploaded successfully", description: "Your document is in quarantine pending administrative review." });
      queryClient.invalidateQueries({ queryKey: getGetPortalMeQueryKey() });
    } catch (error) {
      toast({ title: "Upload failed", description: error instanceof Error ? error.message : "The upload could not be completed.", variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (isLoading) return <div className="p-8 text-center" data-testid="loading-indicator"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!me) return null;

  return (
    <div className="max-w-4xl space-y-8">
      {policiesError && <p role="alert" className="text-destructive">Assigned policies could not be loaded. Please refresh and try again.</p>}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-medium mb-2">Documents</h1>
          <p className="text-muted-foreground text-lg">Secure document uploads and verification history.</p>
        </div>
        <div>
          <input 
            type="file" 
            id="file-upload" 
            accept=".pdf,.jpg,.jpeg,.png,.mp4,.doc,.docx,.xls,.xlsx"
            className="hidden" 
            onChange={handleFileUpload}
            disabled={uploading}
            data-testid="input-file-upload"
          />
          <Button asChild disabled={uploading} data-testid="button-upload">
            <label htmlFor="file-upload" className="cursor-pointer">
              {uploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
              Upload Document
            </label>
          </Button>
        </div>
      </header>

      <Alert>
        <ShieldAlert className="w-4 h-4" />
        <AlertTitle>Security and Quarantine</AlertTitle>
        <AlertDescription>
          Every upload is validated and held in secure quarantine. An administrator must approve it before you can download or use it in the portal.
        </AlertDescription>
      </Alert>
      <section className="space-y-3">
        <div><h2 className="text-xl font-semibold">Required policy acknowledgments</h2><p className="text-sm text-muted-foreground">Only policies assigned to you are shown here. These are separate from your uploaded documents.</p></div>
        <div className="bg-card border rounded-xl divide-y">
          {policies.map(item => <div className="p-4 flex flex-wrap items-center justify-between gap-3" key={item.id}>
            <div><p className="font-medium">{item.title} <span className="text-muted-foreground">v{item.version}</span></p><p className="text-xs text-muted-foreground">SHA-256: {item.contentSha256}</p></div>
            <div className="flex flex-wrap gap-2 items-center">
              <Button size="sm" variant="outline" asChild><a href={item.downloadUrl} target="_blank" rel="noreferrer">View PDF</a></Button>
              {item.signed ? (
                <>
                  <Badge>Signed</Badge>
                  <Button size="sm" variant="outline" onClick={() => downloadEvidence(item)}>Download evidence</Button>
                </>
              ) : <Button size="sm" onClick={() => openSign(item)}>Review &amp; sign</Button>}
            </div>
          </div>)}
          {!policies.length && !policiesError && <p className="p-4 text-sm text-muted-foreground">No policies are currently assigned to you.</p>}
        </div>
      </section>

      <div className="bg-card border rounded-xl shadow-sm overflow-hidden divide-y divide-border">
        {me.documents.map(doc => (
          <div key={doc.id} className="p-4 md:p-6 flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row hover:bg-muted/50 transition-colors" data-testid={`card-document-${doc.id}`}>
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-10 h-10 rounded bg-muted flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <FileText className="w-5 h-5 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <p className="font-medium truncate" data-testid={`text-filename-${doc.id}`}>{doc.fileName}</p>
                  <Badge
                    variant={doc.status === "quarantined" ? "secondary" : doc.status === "approved" ? "default" : "destructive"}
                    className="flex items-center gap-1.5 whitespace-nowrap"
                    data-testid={`badge-status-${doc.id}`}
                  >
                    {doc.status === "quarantined" && <Info className="w-3 h-3" />}
                    {doc.status === "approved" && <CheckCircle2 className="w-3 h-3" />}
                    {doc.status === "rejected" && <XCircle className="w-3 h-3" />}
                    <span className="capitalize">{doc.status}</span>
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB • {doc.contentType}
                </p>
                {doc.reviewNote && (
                  <p className="text-sm mt-2 p-2 bg-muted rounded-md text-foreground" data-testid={`text-review-note-${doc.id}`}>
                    <span className="font-semibold text-muted-foreground mr-2">Note:</span>
                    {doc.reviewNote}
                  </p>
                )}
              </div>
            </div>
            {doc.downloadUrl && (
              <Button variant="ghost" size="icon" asChild data-testid={`link-download-${doc.id}`}>
                <a
                  href={doc.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Download Document"
                  onClick={() => trackEvent("document_download_started", {
                    content_type: doc.contentType,
                  })}
                >
                  <Download className="w-4 h-4" />
                </a>
              </Button>
            )}
          </div>
        ))}
        {me.documents.length === 0 && (
          <div className="p-12 text-center text-muted-foreground" data-testid="empty-documents">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <FileText className="w-6 h-6 text-muted-foreground/50" />
            </div>
            <p>No documents uploaded yet.</p>
          </div>
        )}
      </div>
      <Dialog open={Boolean(policy)} onOpenChange={(open) => !open && setPolicy(null)}>
        <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Sign {policy?.title}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{policy?.consentText}</p>
            <div className="flex gap-2"><Button size="sm" variant={signatureType === "typed" ? "default" : "outline"} onClick={() => setSignatureType("typed")}>Type signature</Button><Button size="sm" variant={signatureType === "drawn" ? "default" : "outline"} onClick={() => setSignatureType("drawn")}>Draw signature</Button></div>
            {signatureType === "typed" ? <Input value={typedSignature} onChange={e => setTypedSignature(e.target.value)} maxLength={240} placeholder="Your legal name" /> : <canvas ref={canvasRef} width={600} height={180} className="w-full border rounded touch-none bg-white" onPointerDown={e => { drawing.current = true; points.current = []; const c = e.currentTarget.getContext("2d"); c?.beginPath(); c?.moveTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={draw} onPointerUp={() => { drawing.current = false; }} />}
            <label className="flex gap-2 text-sm items-start"><Checkbox checked={consent} onCheckedChange={value => setConsent(value === true)} /> <span>I agree to use electronic records and signatures and consent to the policy above (consent {policy?.consentVersion}).</span></label>
            <Button className="w-full" disabled={!consent || signPolicy.isPending} onClick={submitSignature}>{signPolicy.isPending ? "Recording…" : "Sign policy"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
