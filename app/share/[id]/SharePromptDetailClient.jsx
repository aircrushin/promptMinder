'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Calendar, ClipboardList, Copy, FolderPlus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@clerk/nextjs';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { useClipboard } from '@/lib/clipboard';

export default function SharePromptDetailClient({ initialPrompt, id }) {
  const { t } = useLanguage();
  const { isSignedIn, userId } = useAuth();
  const { toast } = useToast();
  const { copy, copied } = useClipboard();
  const [prompt, setPrompt] = useState(initialPrompt);
  const [copyToWorkspaceLoading, setCopyToWorkspaceLoading] = useState(false);
  const router = useRouter();

  useEffect(() => { if (initialPrompt) setPrompt(initialPrompt); }, [initialPrompt]);

  useEffect(() => {
    if (!id || initialPrompt) return;
    apiClient.request(`/api/share/${id}`)
      .then((data) => setPrompt({ ...data, tags: data.tags ? data.tags.split(',') : [] }))
      .catch((error) => console.error('Error fetching prompt:', error));
  }, [id, initialPrompt]);

  const tp = t?.sharePage;
  if (!tp || !prompt) return <div className="flex justify-center items-center h-64"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const handleCopyToWorkspace = async () => {
    if (!isSignedIn) { router.push('/sign-in'); return; }
    setCopyToWorkspaceLoading(true);
    try {
      await apiClient.request('/api/prompts/copy', { method: 'POST', body: { sourceId: id } });
      toast({ title: tp.copyToWorkspaceSuccess, description: '您可以在工作台中查看和编辑复制的提示词' });
    } catch (error) {
      console.error('Failed to copy to workspace:', error);
      if (error.status === 400 && error.data?.error === 'Cannot copy your own prompt') {
        router.push('/prompts');
        return;
      }
      toast({ title: tp.copyToWorkspaceError, description: error.message || tp.copyToWorkspaceError, variant: 'destructive' });
    } finally {
      setCopyToWorkspaceLoading(false);
    }
  };

  const showCopyToWorkspace = !isSignedIn || prompt.user_id !== userId;

  return (
    <div className="bg-gradient-to-b from-background to-secondary/5 py-12">
      <div className="mx-auto p-4 sm:p-6 max-w-4xl">
        <Card className="border-none shadow-2xl backdrop-blur-sm bg-background/80">
          <CardContent className="p-8">
            <h1 className="text-4xl sm:text-5xl font-bold mb-6 bg-gradient-to-r from-primary to-primary-foreground [-webkit-background-clip:text] [background-clip:text] text-transparent drop-shadow-sm dark:text-foreground dark:bg-none">
              {prompt.title}
            </h1>

            <div className="space-y-8">
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground border-b border-border/50 pb-6">
                <div className="flex items-center px-4 py-2 rounded-xl bg-primary/5 shadow-sm">
                  <Calendar className="w-4 h-4 mr-2 opacity-70" />
                  {new Date(prompt.created_at).toLocaleDateString()}
                </div>
                <div className="flex items-center">
                  {prompt.versions?.length > 1 ? (
                    <Select onValueChange={(newId) => { if (newId !== id) router.push(`/share/${newId}`); }} value={id}>
                      <SelectTrigger className="w-full bg-primary/5 shadow-sm border-none rounded-xl px-4 py-2">
                        <SelectValue placeholder="Select a version" />
                      </SelectTrigger>
                      <SelectContent>
                        {prompt.versions.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            <div className="flex items-center gap-2">
                              <ClipboardList className="w-4 h-4 opacity-70" />
                              <span className="pr-2">Version {v.version}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="flex items-center px-4 py-2 rounded-xl bg-primary/5 shadow-sm">
                      <ClipboardList className="w-4 h-4 mr-2 opacity-70" />
                      Version {prompt.version}
                    </div>
                  )}
                </div>
                {prompt.tags?.map((tag) => (
                  <Badge key={tag} variant="secondary" className="px-4 py-2 rounded-xl bg-primary/5 shadow-sm">#{tag}</Badge>
                ))}
              </div>

              <div className="space-y-6">
                <p className="text-lg text-muted-foreground leading-relaxed">{prompt.description}</p>
                <div className="relative">
                  <div className="absolute -top-px left-4 right-4 h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent" />
                  <div className="rounded-2xl border border-border/50 bg-secondary/5 backdrop-blur-sm overflow-hidden shadow-lg">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-border/50 bg-secondary/10">
                      <div className="text-sm font-medium text-muted-foreground">{tp.contentTitle}</div>
                      <div className="flex items-center gap-2">
                        <Button onClick={() => copy(prompt.content)} variant={copied ? 'success' : 'secondary'} className="relative px-4 py-2 text-sm font-medium" size="sm">
                          <Copy className="w-4 h-4 mr-2" />
                          {copied ? tp.copyButtonSuccess : tp.copyButton}
                        </Button>
                        {showCopyToWorkspace && (
                          <Button onClick={handleCopyToWorkspace} disabled={copyToWorkspaceLoading} variant="default" className="relative px-4 py-2 text-sm font-medium" size="sm">
                            <FolderPlus className="w-4 h-4 mr-2" />
                            {copyToWorkspaceLoading ? tp.copyToWorkspaceButtonLoading : tp.copyToWorkspaceButton}
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="p-6 max-h-[600px] overflow-y-auto bg-gradient-to-b from-transparent to-secondary/5">
                      <p className="text-base leading-relaxed whitespace-pre-wrap font-mono selection:bg-primary/20">{prompt.content}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
