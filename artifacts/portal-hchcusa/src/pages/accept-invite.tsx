import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { useGetLegalPolicies, usePreviewInvitation, useRedeemInvitation } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { LegalPolicyReview } from "@/components/legal-policy-review";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { ShieldAlert, CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";

export function AcceptInvite() {
  const token = window.sessionStorage.getItem("pendingInvitationToken");
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const previewStarted = useRef(false);
  const queryClient = useQueryClient();
  const policyRelease = useGetLegalPolicies({ query: { queryKey: ["/api/legal-policies"], staleTime: 0 } });
  const logoUrl = `${import.meta.env.BASE_URL}hchc-inc-logo.jpg`;
  const preview = usePreviewInvitation();
  const redeem = useRedeemInvitation({
    mutation: {
      onSuccess: (result) => {
        trackEvent("invitation_redeemed", { role: result.role });
        window.sessionStorage.removeItem("pendingInvitationToken");
        void queryClient.invalidateQueries();
        setLocation(result.role === "admin" ? "/admin" : "/workspace", { replace: true });
      },
    },
  });

  useEffect(() => {
    if (!token || previewStarted.current) return;
    previewStarted.current = true;
    preview.mutate({ data: { token } });
  }, [preview, token]);

  const invite = preview.data;
  const showInvalid = !token || preview.isError;
  const showVerifying = Boolean(token) && (preview.isPending || !isLoaded || (isSignedIn && redeem.isPending));

  return (
    <main className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
      <section className="bg-card border border-border rounded-xl shadow-lg p-6 sm:p-8 max-w-md w-full" aria-labelledby="invite-title">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 rounded-xl overflow-hidden bg-black border border-border shadow-sm">
            <img src={logoUrl} alt="HCHC Inc." className="h-full w-full object-cover object-[50%_22%]" />
          </div>
        </div>

        {showVerifying && (
          <div className="text-center py-8" aria-live="polite" data-testid="status-invitation-verifying">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-muted-foreground mb-4" aria-hidden="true" />
            <p className="text-muted-foreground">Verifying invitation…</p>
          </div>
        )}

        {showInvalid && !showVerifying && (
          <div className="text-center py-4" role="alert" data-testid="status-invitation-invalid">
            <ShieldAlert className="w-12 h-12 text-destructive mx-auto mb-4" aria-hidden="true" />
            <h1 id="invite-title" className="text-xl font-medium mb-2">Invalid or expired invitation</h1>
            <p className="text-muted-foreground mb-6">
              This invitation is no longer valid. Please contact your HCHC administrator for a new invitation.
            </p>
            <Button variant="outline" className="w-full" asChild>
              <Link href="/" data-testid="link-invitation-home">Return to Home</Link>
            </Button>
          </div>
        )}

        {invite && !showInvalid && !isSignedIn && (
          <div className="text-center" data-testid="status-invitation-verified">
            <CheckCircle2 className="w-12 h-12 text-secondary mx-auto mb-4" aria-hidden="true" />
            <h1 id="invite-title" className="text-2xl font-display font-medium mb-2">Invitation verified</h1>
            <p className="text-muted-foreground mb-6">
              You have been invited to join the HCHC Executive Portal as an{" "}
              <strong className="text-foreground">{invite.role === "admin" ? "Administrator" : "Executive Team Member"}</strong>.
            </p>
            <div className="bg-muted rounded p-4 mb-6 text-sm text-left">
              <p><span className="text-muted-foreground">Expires:</span> {format(new Date(invite.expiresAt), "MMM d, yyyy 'at' h:mm a")}</p>
            </div>
            <Button className="w-full group" size="lg" asChild>
              <Link
                href="/sign-up"
                data-testid="link-invitation-account-setup"
                onClick={() => trackEvent("invitation_setup_started", { role: invite.role })}
              >
                Continue to Account Setup
                <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </Link>
            </Button>
            <p className="text-xs text-muted-foreground mt-6">
              After signing in, you will be asked to accept the HCHC{" "}
              <Link href="/policies/terms" className="font-medium text-foreground underline underline-offset-2">Terms of Use</Link>{" "}
              and{" "}
              <Link href="/policies/acceptable-use" className="font-medium text-foreground underline underline-offset-2">Acceptable Use &amp; Confidentiality Policy</Link>, and acknowledge the{" "}
              <Link href="/policies/privacy" className="font-medium text-foreground underline underline-offset-2">Privacy Policy</Link>.
            </p>
          </div>
        )}

        {invite && isSignedIn && !showInvalid && !showVerifying && (
          <div className="py-4">
            {policyRelease.isLoading && <p aria-live="polite">Loading current policies…</p>}
            {policyRelease.isError && <p role="alert">Unable to load policies. Reload to try again.</p>}
            {policyRelease.data && <LegalPolicyReview
              policies={policyRelease.data}
              invitation
              pending={redeem.isPending}
              error={redeem.isError}
              onConfirm={() => token && redeem.mutate({ data: {
                token, versionIds: policyRelease.data.map(policy => policy.id),
                acceptTerms: true, acceptAcceptableUse: true, acknowledgePrivacy: true,
              } })}
            />}
            {redeem.isError && <p role="alert" className="mt-4 text-sm text-destructive">
              Invitation activation failed. Use the invited, verified email address and a valid invitation. If it expired, contact your administrator.
            </p>}
          </div>
        )}
      </section>
    </main>
  );
}