import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { Check, Copy, Loader2, Pencil, Terminal } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export default function PromptContent({ prompt, onPromptUpdate, hasVariables, renderedContent, t, canManage = true }) {
  const { toast } = useToast();
  const router = useRouter();
  const [copySuccess, setCopySuccess] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const tp = t.promptDetailPage;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(hasVariables ? renderedContent : prompt.content);
      setCopySuccess(true);
      toast({ title: tp.copySuccessTitle, description: hasVariables ? '已复制渲染后的提示词内容' : tp.copySuccessDescription });
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (err) {
      console.error('Failed to copy text:', err);
      toast({ title: tp.copyErrorTitle, description: tp.copyErrorDescription, variant: 'destructive' });
    }
  };

  const handleSaveContent = async () => {
    setIsSaving(true);
    const previousContent = prompt.content;
    onPromptUpdate({ ...prompt, content: editedContent });
    setIsEditing(false);
    try {
      const result = await apiClient.updatePrompt(prompt.id, { content: editedContent });
      if (result?.mode === 'version_created' && result?.prompt?.id) {
        onPromptUpdate({ ...prompt, content: previousContent });
        router.push(`/prompts/${result.prompt.id}`);
        return;
      }
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        onPromptUpdate({ ...prompt, content: previousContent });
        toast({ title: tp.saveSuccessTitle || 'Submitted', description: tp.savePendingApproval || '变更已提交审批。' });
        router.push(`/prompts/reviews/${result.change_request.id}`);
        return;
      }
      toast({ title: 'Success', description: 'Content saved successfully.' });
    } catch (error) {
      console.error('Error saving content:', error);
      onPromptUpdate({ ...prompt, content: previousContent });
      setIsEditing(true);
      toast({ title: 'Error', description: tp.saveError, variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="flex-1 border border-primary/10 bg-secondary/5 backdrop-blur-sm overflow-hidden flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between shrink-0 py-3">
        <CardTitle className="text-base font-semibold flex items-center">
          <span className="bg-primary/10 p-1.5 rounded-lg mr-2"><Terminal className="w-4 h-4 text-primary" /></span>
          {tp.contentCardTitle}
        </CardTitle>
        <div className="flex gap-2">
          <Button variant="ghost" size="icon" onClick={handleCopy} className="transition-all duration-200">
            {copySuccess ? <Check className="w-4 h-4 text-green-500 dark:text-green-300" /> : <Copy className="w-4 h-4" />}
          </Button>
          {canManage && (isEditing ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => { setIsEditing(false); setEditedContent(prompt.content); }} disabled={isSaving}>{tp.cancel}</Button>
              <Button variant="default" size="sm" onClick={handleSaveContent} disabled={isSaving}>
                {isSaving ? <span className="flex items-center gap-1"><Loader2 className="animate-spin h-4 w-4" />{tp.saving}</span> : tp.save}
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="icon" onClick={() => { setIsEditing(true); setEditedContent(prompt.content); }}>
              <Pencil className="w-4 h-4" />
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex-1 p-0 overflow-hidden">
        <ScrollArea className="h-full w-full">
          <div className="p-4 min-h-full">
            <Textarea
              value={isEditing ? editedContent : (hasVariables ? renderedContent : prompt.content)}
              onChange={(e) => isEditing && setEditedContent(e.target.value)}
              readOnly={!isEditing}
              className={cn(
                'w-full min-h-[500px] text-sm leading-relaxed whitespace-pre-wrap bg-gradient-to-br from-background to-secondary/20 border border-border/50 rounded-xl px-5 py-4 shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20 focus:border-primary/50',
                isEditing ? 'bg-background border-primary/30 shadow-md' : 'cursor-default hover:bg-secondary/10'
              )}
              placeholder={tp.editPlaceholder}
              style={{ resize: isEditing ? 'vertical' : 'none' }}
            />
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
