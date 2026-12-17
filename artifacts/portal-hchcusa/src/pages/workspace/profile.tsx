import { useState, useEffect } from "react";
import { useGetPortalMe, useUpdatePortalProfile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

export function Profile() {
  const { data: me, isLoading } = useGetPortalMe();
  const updateProfile = useUpdatePortalProfile();
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    displayName: "",
    preferredName: "",
    title: "",
    department: "",
    entity: "",
    professionalPhone: "",
    city: "",
    state: "",
    bio: "",
    timezone: ""
  });

  useEffect(() => {
    if (me?.profile) {
      setFormData({
        displayName: me.profile.displayName || "",
        preferredName: me.profile.preferredName || "",
        title: me.profile.title || "",
        department: me.profile.department || "",
        entity: me.profile.entity || "",
        professionalPhone: me.profile.professionalPhone || "",
        city: me.profile.city || "",
        state: me.profile.state || "",
        bio: me.profile.bio || "",
        timezone: me.profile.timezone || ""
      });
    }
  }, [me]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile.mutate({ data: formData }, {
      onSuccess: () => {
        toast({
          title: "Profile Updated",
          description: "Your professional profile has been saved.",
        });
      },
      onError: () => {
        toast({
          variant: "destructive",
          title: "Update Failed",
          description: "There was a problem saving your profile.",
        });
      }
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <header className="mb-8">
        <h1 className="text-3xl font-display font-medium text-foreground tracking-tight mb-2">
          Professional Profile
        </h1>
        <p className="text-muted-foreground text-lg">
          Manage your executive identity and contact information.
        </p>
      </header>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
        <form onSubmit={handleSubmit} className="p-6 md:p-8 space-y-8">
          
          <div className="space-y-4">
            <h3 className="text-lg font-medium border-b pb-2">Identity</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="displayName">Legal Full Name</Label>
                <Input 
                  id="displayName" 
                  name="displayName" 
                  value={formData.displayName} 
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="preferredName">Preferred Name</Label>
                <Input 
                  id="preferredName" 
                  name="preferredName" 
                  value={formData.preferredName} 
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-medium border-b pb-2">Role & Organization</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="title">Job Title</Label>
                <Input 
                  id="title" 
                  name="title" 
                  value={formData.title} 
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="department">Department</Label>
                <Input 
                  id="department" 
                  name="department" 
                  value={formData.department} 
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="entity">Legal Entity / Organization</Label>
                <Input 
                  id="entity" 
                  name="entity" 
                  value={formData.entity} 
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-medium border-b pb-2">Contact & Location</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="professionalPhone">Professional Phone</Label>
                <Input 
                  id="professionalPhone" 
                  name="professionalPhone" 
                  value={formData.professionalPhone} 
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="timezone">Timezone</Label>
                <Input 
                  id="timezone" 
                  name="timezone" 
                  value={formData.timezone} 
                  onChange={handleChange}
                  placeholder="e.g. America/New_York"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="city">City</Label>
                <Input 
                  id="city" 
                  name="city" 
                  value={formData.city} 
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="state">State / Region</Label>
                <Input 
                  id="state" 
                  name="state" 
                  value={formData.state} 
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-medium border-b pb-2">Biography</h3>
            <div className="space-y-2">
              <Label htmlFor="bio">Professional Biography</Label>
              <Textarea 
                id="bio" 
                name="bio" 
                value={formData.bio} 
                onChange={handleChange}
                className="h-32 resize-y"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t">
            <Button type="submit" size="lg" disabled={updateProfile.isPending}>
              {updateProfile.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}