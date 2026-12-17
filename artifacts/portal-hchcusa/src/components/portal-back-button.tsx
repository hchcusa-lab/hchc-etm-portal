import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";

const portalRouteStack: string[] = [];

function fallbackForPath(path: string): string {
  if (path.startsWith("/admin/")) return "/admin";
  if (path === "/admin") return "/workspace";
  if (path.startsWith("/workspace/")) return "/workspace";
  return "/";
}

export function PortalBackButton() {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    const existingIndex = portalRouteStack.lastIndexOf(location);
    if (existingIndex >= 0) {
      portalRouteStack.splice(existingIndex + 1);
    } else {
      portalRouteStack.push(location);
    }
  }, [location]);

  const handleBack = () => {
    if (portalRouteStack.length > 1 && window.history.length > 1) {
      window.history.back();
      return;
    }

    const fallback = fallbackForPath(location);
    portalRouteStack.splice(0, portalRouteStack.length, fallback);
    setLocation(fallback, { replace: true });
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={handleBack}
      className="min-h-10 gap-2 px-2 text-muted-foreground hover:text-foreground"
      aria-label="Go back to the previous portal page"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>Back</span>
    </Button>
  );
}