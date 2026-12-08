import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Sun, Moon } from 'lucide-react';
import { settingsService } from '@/api/services';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { cn } from '@/lib/utils';
import type { WorkspaceSettings } from '@/types/domain';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();

  const { data: settings, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['settings'],
    queryFn: settingsService.get,
  });

  const [draft, setDraft] = useState<WorkspaceSettings | null>(null);

  useEffect(() => {
    if (settings) {
      setDraft(settings);
    }
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: (next: WorkspaceSettings) => settingsService.update(next),
    onSuccess: (saved) => {
      queryClient.setQueryData(['settings'], saved);
      toast({
        title: 'Settings saved',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Unexpected error',
        variant: 'error',
      });
    },
  });

  if (isLoading || !draft) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load settings.'}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* User Profile */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">User Profile</CardTitle>
          <CardDescription className="text-xs">
            Reviewer identity recorded on extraction approvals
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="set-name">Full Name</Label>
            <Input
              id="set-name"
              placeholder="Enter full name"
              value={draft.userProfile.fullName}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  userProfile: { ...draft.userProfile, fullName: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-email">Email</Label>
            <Input
              id="set-email"
              type="email"
              placeholder="Enter email address"
              value={draft.userProfile.email}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  userProfile: { ...draft.userProfile, email: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-role">Role</Label>
            <Input
              id="set-role"
              placeholder="Enter role"
              value={draft.userProfile.role}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  userProfile: { ...draft.userProfile, role: e.target.value },
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Organization */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Organization</CardTitle>
          <CardDescription className="text-xs">
            Workspace organization and industry context
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="org-name">Organization Name</Label>
            <Input
              id="org-name"
              placeholder="Enter organization name"
              value={draft.organization.name}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  organization: { ...draft.organization, name: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-ind">Industry Sector</Label>
            <Input
              id="org-ind"
              placeholder="Enter industry sector"
              value={draft.organization.industry}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  organization: { ...draft.organization, industry: e.target.value },
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Theme Preference */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Theme Preference</CardTitle>
          <CardDescription className="text-xs">
            Select light or dark mode appearance
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={cn(
              'flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs font-medium transition-colors',
              theme === 'light'
                ? 'border-primary bg-accent text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            )}
          >
            <Sun className="h-4 w-4" />
            Light Mode
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={cn(
              'flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs font-medium transition-colors',
              theme === 'dark'
                ? 'border-primary bg-accent text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            )}
          >
            <Moon className="h-4 w-4" />
            Dark Mode
          </button>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button size="sm" onClick={() => saveMutation.mutate(draft)} disabled={saveMutation.isPending}>
          <Save className="h-4 w-4" />
          {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
        </Button>
      </div>
    </div>
  );
}
