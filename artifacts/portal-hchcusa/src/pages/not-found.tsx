import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { FileQuestion } from "lucide-react";
import { PortalBackButton } from "@/components/portal-back-button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="mb-8 self-start">
        <PortalBackButton />
      </div>
      <div className="w-16 h-16 bg-muted rounded-xl flex items-center justify-center mb-6">
        <FileQuestion className="w-8 h-8 text-muted-foreground" />
      </div>
      <h1 className="text-4xl font-display font-medium mb-4">404 Not Found</h1>
      <p className="text-lg text-muted-foreground max-w-md mb-8">
        The requested resource could not be found. It may have been moved, deleted, or you may lack the necessary clearance.
      </p>
      <Button asChild size="lg">
        <Link href="/">Return to Operations Center</Link>
      </Button>
    </div>
  );
}