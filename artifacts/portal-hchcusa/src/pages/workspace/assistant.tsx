import { useGetPortalMe } from "@workspace/api-client-react";
import { Bot, Download, FileAudio, FileText, FileVideo, Image as ImageIcon, User } from "lucide-react";
import { Loader2 } from "lucide-react";

export function Assistant() {
  const { data: me, isLoading } = useGetPortalMe();

  if (isLoading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;
  if (!me) return null;

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">Executive Assistant</h1>
        <p className="text-muted-foreground text-lg">Your assigned intelligent agent and related assets.</p>
      </header>

      {me.avatar ? (
        <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
          <div className="p-6 md:p-8 bg-muted/30 border-b flex flex-col md:flex-row items-center gap-6 text-center md:text-left">
            <div className="w-24 h-24 rounded-full bg-primary flex items-center justify-center text-primary-foreground shadow-md shrink-0">
              <Bot className="w-12 h-12" />
            </div>
            <div>
              <h2 className="text-2xl font-display font-medium mb-1">{me.avatar.identity}</h2>
              <p className="text-muted-foreground">{me.avatar.title || "Dedicated Assistant"}</p>
            </div>
          </div>
          
          <div className="p-6 md:p-8">
            <h3 className="font-medium text-lg mb-4">Source Assets</h3>
            {me.avatar.assets && me.avatar.assets.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {me.avatar.assets.map(asset => (
                  <a
                    key={asset.id}
                    href={asset.available ? `/api/portal/avatar-assets/${asset.id}` : undefined}
                    target={asset.available ? "_blank" : undefined}
                    rel={asset.available ? "noopener noreferrer" : undefined}
                    className={`border rounded-lg p-4 flex items-start gap-3 bg-muted/10 transition-colors ${asset.available ? "hover:bg-muted/30" : "opacity-60 cursor-not-allowed"}`}
                  >
                    {asset.mediaType.startsWith('image') ? <ImageIcon className="w-5 h-5 text-secondary mt-0.5" /> :
                     asset.mediaType.startsWith('video') ? <FileVideo className="w-5 h-5 text-secondary mt-0.5" /> :
                     asset.mediaType.startsWith('audio') ? <FileAudio className="w-5 h-5 text-secondary mt-0.5" /> :
                     <FileText className="w-5 h-5 text-secondary mt-0.5" />}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{asset.fileName}</p>
                      <p className="text-xs text-muted-foreground uppercase">
                        {asset.mediaType.split('/')[1] || asset.mediaType} · Version {asset.version}
                      </p>
                    </div>
                    {asset.available && <Download className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />}
                  </a>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground bg-muted/10 rounded-lg border border-dashed">
                <p>No assets linked to this assistant yet.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-card border rounded-xl p-12 text-center shadow-sm">
          <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
            <User className="w-8 h-8 text-muted-foreground/50" />
          </div>
          <h2 className="text-xl font-medium mb-2">No Agent Assigned</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            Your executive profile has not been assigned a dedicated intelligent agent yet. Please contact administration if you believe this is an error.
          </p>
        </div>
      )}
    </div>
  );
}