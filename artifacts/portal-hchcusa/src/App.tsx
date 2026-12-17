import { useEffect, useRef, type ComponentType } from "react";
import { ClerkProvider, SignIn, SignUp, Show, useAuth, useClerk } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { Switch, Route, useLocation, Router as WouterRouter, Redirect } from "wouter";
import { QueryClientProvider, useQueryClient, QueryClient } from "@tanstack/react-query";
import { setAuthTokenGetter, useGetPortalMe } from "@workspace/api-client-react";

import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/error-boundary";
import { CopyrightNotice } from "@/components/copyright-notice";

// Pages
import { Landing } from "@/pages/landing";
import { AcceptInvite } from "@/pages/accept-invite";
import { Shell } from "@/components/layout/shell";
import { Workspace } from "@/pages/workspace";
import { Profile } from "@/pages/workspace/profile";
import { Assignments } from "@/pages/workspace/assignments";
import { Compliance } from "@/pages/workspace/compliance";
import { Documents } from "@/pages/workspace/documents";
import { Training } from "@/pages/workspace/training";
import { Assistant } from "@/pages/workspace/assistant";
import { Communications } from "@/pages/workspace/communications";
import { Opportunities } from "@/pages/workspace/opportunities";
import { Pay } from "@/pages/workspace/pay";
import { DepartmentOperations } from "@/pages/workspace/departments";
import { CprInstructorClass } from "@/pages/workspace/cpr-instructor-class";
import Policies from "@/pages/policies";
import { AdminOverview } from "@/pages/admin";
import { AdminDocuments } from "@/pages/admin/documents";
import { AdminIntakes } from "@/pages/admin/intakes";
import { AdminMembers } from "@/pages/admin/members";
import { AdminAvatars } from "@/pages/admin/avatars";
import { AdminIntegrations } from "@/pages/admin/integrations";
import { AdminAudit } from "@/pages/admin/audit";
import { AdminDepartmentAgents } from "@/pages/admin/department-agents";
import { AdminUpdates } from "@/pages/admin/updates";
import { AdminCourseCohorts } from "@/pages/admin/course-cohorts";
import NotFound from "@/pages/not-found";

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function captureInvitationFragment(): void {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
  if (token === null) return;
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    window.sessionStorage.setItem("pendingInvitationToken", token);
  } else {
    window.sessionStorage.removeItem("pendingInvitationToken");
  }
  window.history.replaceState(null, "", `${basePath}/accept-invite`);
}

captureInvitationFragment();

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/hchc-inc-logo.jpg`,
  },
  variables: {
    colorPrimary: "hsl(222, 47%, 11%)",
    colorPrimaryForeground: "hsl(0, 0%, 100%)",
    colorForeground: "hsl(var(--card-foreground))",
    colorMuted: "hsl(var(--muted))",
    colorMutedForeground: "hsl(var(--muted-foreground))",
    colorDanger: "hsl(var(--destructive))",
    colorBackground: "hsl(var(--card))",
    colorInput: "hsl(var(--background))",
    colorInputForeground: "hsl(var(--foreground))",
    colorNeutral: "hsl(var(--foreground))",
    colorRing: "hsl(var(--ring))",
    fontFamily: "'Inter', sans-serif",
    borderRadius: "0.5rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-card rounded-2xl w-[440px] max-w-full overflow-hidden border border-border",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    logoImage: "max-h-20 w-auto object-contain",
    formButtonPrimary: "!text-white hover:!text-white",
    footerActionLink: "!text-foreground hover:!text-foreground/80",
    formFieldAction: "!text-foreground hover:!text-foreground/80",
  },
};

function SignInPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-muted/30 px-4">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-muted/30 px-4">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in">
        <SignedInHomeRedirect />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}

function SignedInHomeRedirect() {
  const pendingToken = window.sessionStorage.getItem("pendingInvitationToken");
  return <Redirect to={pendingToken ? "/accept-invite" : "/workspace"} />;
}

function PoliciesRoute() {
  const [location] = useLocation();
  const slug = location.startsWith("/policies/")
    ? location.slice("/policies/".length).split("/")[0]
    : undefined;
  return <Policies slug={slug} />;
}

function ProtectedPage({ component: Component }: { component: ComponentType }) {
  return (
    <>
      <Show when="signed-in">
        <Shell>
          <Component />
        </Shell>
      </Show>
      <Show when="signed-out">
        <Redirect to="/sign-in" />
      </Show>
    </>
  );
}

function AdminRoleGuard({ component: Component }: { component: ComponentType }) {
  const { data: me, isLoading } = useGetPortalMe();
  if (isLoading) return <p className="py-8 text-center text-muted-foreground" aria-live="polite">Verifying administrator access…</p>;
  if (me?.role !== "admin") return <Redirect to="/workspace" />;
  return <Component />;
}

function AdminProtectedPage({ component }: { component: ComponentType }) {
  const Guarded = () => <AdminRoleGuard component={component} />;
  return <ProtectedPage component={Guarded} />;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        queryClient.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClient]);

  return null;
}

function ClerkApiAuthBridge() {
  const { getToken, isSignedIn } = useAuth();

  useEffect(() => {
    if (!isSignedIn) {
      setAuthTokenGetter(null);
      return;
    }

    setAuthTokenGetter(() => getToken({ skipCache: true }));
    return () => setAuthTokenGetter(null);
  }, [getToken, isSignedIn]);

  return null;
}

const queryClient = new QueryClient();

function ClerkProviderWithRoutes() {
  const [location, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back",
            subtitle: "Sign in to access the executive portal",
          },
        },
        signUp: {
          start: {
            title: "Executive Account Setup",
            subtitle: "Invitation only. Enter your credentials to continue.",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkApiAuthBridge />
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <ErrorBoundary resetKey={location}>
            <Switch>
              <Route path="/" component={HomeRedirect} />
              <Route path="/sign-in/*?" component={SignInPage} />
              <Route path="/sign-up/*?" component={SignUpPage} />
              <Route path="/policies/:slug" component={PoliciesRoute} />
              <Route path="/policies" component={PoliciesRoute} />
              <Route path="/accept-invite" component={AcceptInvite} />
              <Route path="/workspace/profile">{() => <ProtectedPage component={Profile} />}</Route>
              <Route path="/workspace/assignments">{() => <ProtectedPage component={Assignments} />}</Route>
              <Route path="/workspace/compliance">{() => <ProtectedPage component={Compliance} />}</Route>
              <Route path="/workspace/documents">{() => <ProtectedPage component={Documents} />}</Route>
              <Route path="/workspace/training">{() => <ProtectedPage component={Training} />}</Route>
              <Route path="/workspace/assistant">{() => <ProtectedPage component={Assistant} />}</Route>
              <Route path="/workspace/communications">{() => <ProtectedPage component={Communications} />}</Route>
              <Route path="/workspace/opportunities">{() => <ProtectedPage component={Opportunities} />}</Route>
              <Route path="/workspace/pay">{() => <ProtectedPage component={Pay} />}</Route>
              <Route path="/workspace/departments">{() => <ProtectedPage component={DepartmentOperations} />}</Route>
              <Route path="/workspace/cpr-instructor-class">{() => <ProtectedPage component={CprInstructorClass} />}</Route>
              <Route path="/workspace">{() => <ProtectedPage component={Workspace} />}</Route>
              <Route path="/admin/documents">{() => <AdminProtectedPage component={AdminDocuments} />}</Route>
              <Route path="/admin/intakes">{() => <AdminProtectedPage component={AdminIntakes} />}</Route>
              <Route path="/admin/members">{() => <AdminProtectedPage component={AdminMembers} />}</Route>
              <Route path="/admin/avatars">{() => <AdminProtectedPage component={AdminAvatars} />}</Route>
              <Route path="/admin/integrations">{() => <AdminProtectedPage component={AdminIntegrations} />}</Route>
              <Route path="/admin/audit">{() => <AdminProtectedPage component={AdminAudit} />}</Route>
              <Route path="/admin/department-agents">{() => <AdminProtectedPage component={AdminDepartmentAgents} />}</Route>
              <Route path="/admin/course-cohorts">{() => <AdminProtectedPage component={AdminCourseCohorts} />}</Route>
              <Route path="/admin/updates">{() => <AdminProtectedPage component={AdminUpdates} />}</Route>
              <Route path="/admin">{() => <AdminProtectedPage component={AdminOverview} />}</Route>
              <Route component={NotFound} />
            </Switch>
          </ErrorBoundary>
          {location !== "/" && !/^\/(workspace|admin)(\/|$)/.test(location) && (
            <footer className="border-t border-border px-4 py-6 text-center text-xs text-muted-foreground">
              <CopyrightNotice />
            </footer>
          )}
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
