'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Check, Loader2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ConversationMethodReview } from '@/components/prompt/ConversationMethodReview';

const normalizeRole = (role, index) => ({
  id: role?.id || `role-${index + 1}`,
  title: role?.title || '通用助手',
  description: role?.description || '',
  promptTitle: role?.promptTitle || role?.title || '新提示词',
  promptDescription: role?.promptDescription || role?.description || '',
  promptContent: role?.promptContent || '',
  tags: role?.tags || 'Chatbot',
});

const TAB_CLASS = 'h-9 rounded-md text-sm font-medium text-muted-foreground shadow-none data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-none';

export function OnboardingDialog({
  initialTab = 'role',
  open,
  onOpenChange,
  copy,
  isImporting,
  onApplyRole,
  onImportConversation,
  onApplyDraft,
  onConversationInvalid,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [source, setSource] = useState('chatgpt');
  const [conversation, setConversation] = useState('');
  const [draft, setDraft] = useState(null);

  const uiCopy = copy || {};
  const roles = useMemo(() => (Array.isArray(uiCopy.roles) ? uiCopy.roles.map(normalizeRole) : []), [uiCopy.roles]);
  const importSteps = Array.isArray(uiCopy.importSteps) ? uiCopy.importSteps : [];
  const trimmedConversation = conversation.trim();
  const isConversationValid = trimmedConversation.length >= 20;

  const handleConvert = async () => {
    if (!isConversationValid) {
      onConversationInvalid?.();
      return;
    }
    const result = await onImportConversation?.({ source, conversation: trimmedConversation });
    if (result) setDraft(result);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!isImporting) onOpenChange(nextOpen); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-3xl max-h-[92vh] overflow-y-auto border-border bg-white p-0 shadow-2xl sm:rounded-xl dark:bg-card">
        <div className="bg-white dark:bg-card">
          <div className="border-b border-border px-5 pb-5 pt-6 sm:px-8 sm:pb-6 sm:pt-8">
            <DialogHeader className="space-y-3 text-left">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{uiCopy.headline}</p>
              <DialogTitle className="text-[1.625rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[1.75rem]">{uiCopy.title}</DialogTitle>
              <DialogDescription className="max-w-xl text-[15px] leading-relaxed text-muted-foreground">{uiCopy.description}</DialogDescription>
            </DialogHeader>
          </div>

          <div className="px-5 py-5 sm:px-8 sm:py-6">
            {draft ? (
              <ConversationMethodReview
                draft={draft}
                onBack={() => setDraft(null)}
                onApply={(result) => {
                  onApplyDraft(result);
                  setDraft(null);
                  setConversation('');
                }}
              />
            ) : (
              <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
                <TabsList className="grid h-11 w-full grid-cols-2 rounded-lg border border-border bg-white p-1 dark:bg-card">
                  <TabsTrigger value="role" disabled={isImporting} className={TAB_CLASS}>{uiCopy.startRole}</TabsTrigger>
                  <TabsTrigger value="import" disabled={isImporting} className={TAB_CLASS}>{uiCopy.importFromChat}</TabsTrigger>
                </TabsList>

                <TabsContent value="role" className="mt-0 space-y-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm text-muted-foreground">{uiCopy.roleHint}</p>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground/80">{roles.length} {uiCopy.roleCountSuffix}</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {roles.map((role, index) => (
                      <div key={role.id} className="group flex flex-col border border-border bg-white p-4 transition-colors duration-150 hover:border-foreground dark:bg-card">
                        <div className="mb-3 flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-border text-[11px] font-medium tabular-nums text-muted-foreground transition-colors duration-150 group-hover:border-foreground group-hover:text-foreground">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <h3 className="text-[15px] font-semibold leading-snug tracking-tight text-foreground">{role.title}</h3>
                          </div>
                          {index === 0 && (
                            <span className="shrink-0 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{uiCopy.recommended}</span>
                          )}
                        </div>
                        <p className="mb-3 min-h-[2.5rem] flex-1 text-sm leading-relaxed text-muted-foreground">{role.description}</p>
                        <p className="mb-4 border-t border-border pt-3 text-xs leading-5 text-foreground/70">{role.promptTitle}</p>
                        <Button
                          variant="outline"
                          className="h-10 w-full gap-2 border-border text-sm font-medium transition-colors hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-1 focus-visible:ring-foreground"
                          onClick={() => onApplyRole?.(role)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          {uiCopy.applyRole}
                        </Button>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="import" className="mt-0 space-y-5">
                  <div className="grid gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
                    <div className="space-y-4">
                      <div className="space-y-2.5">
                        <p className="text-sm font-medium text-foreground">{uiCopy.sourceLabel}</p>
                        <div className="flex gap-2">
                          {[{ id: 'chatgpt', label: uiCopy.sourceChatgpt }, { id: 'claude', label: uiCopy.sourceClaude }].map((option) => (
                            <button
                              key={option.id}
                              type="button"
                              disabled={isImporting}
                              onClick={() => setSource(option.id)}
                              className={cn(
                                'h-10 min-w-[96px] border px-4 text-sm font-medium transition-colors duration-150',
                                source === option.id
                                  ? 'border-foreground bg-foreground text-background'
                                  : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground dark:bg-card'
                              )}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <ol className="space-y-0 border border-border">
                        {importSteps.map((step, index) => (
                          <li key={`${step}-${index}`} className={cn('flex gap-3 px-3.5 py-3 text-sm leading-relaxed text-muted-foreground', index < importSteps.length - 1 && 'border-b border-border')}>
                            <span className="w-4 shrink-0 text-xs font-medium tabular-nums text-foreground">{index + 1}</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="import-conversation" className="text-sm font-medium text-foreground">{uiCopy.conversationLabel}</label>
                        <span className="text-xs tabular-nums text-muted-foreground">{trimmedConversation.length} / 50000</span>
                      </div>
                      <Textarea
                        id="import-conversation"
                        maxLength={50000}
                        disabled={isImporting}
                        value={conversation}
                        onChange={(event) => setConversation(event.target.value)}
                        placeholder={uiCopy.conversationPlaceholder}
                        className="min-h-[220px] resize-none rounded-none border-border bg-white text-sm leading-6 focus-visible:ring-1 focus-visible:ring-foreground dark:bg-card"
                      />
                    </div>
                  </div>

                  <p className="text-xs leading-5 text-muted-foreground">{uiCopy.importTip}</p>

                  <Button
                    onClick={handleConvert}
                    disabled={isImporting}
                    className="h-11 w-full gap-2 text-sm font-medium focus-visible:ring-1 focus-visible:ring-foreground"
                    variant={isConversationValid ? 'default' : 'secondary'}
                  >
                    {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    <span>{isImporting ? uiCopy.converting : uiCopy.convert}</span>
                  </Button>
                </TabsContent>
              </Tabs>
            )}
          </div>

          <DialogFooter className="flex-col-reverse gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:space-x-0 sm:px-8">
            <Button variant="ghost" disabled={isImporting} onClick={() => onOpenChange(false)} className="h-10 px-3 text-muted-foreground hover:bg-transparent hover:text-foreground">
              {uiCopy.skip}
            </Button>
            <p className="text-xs leading-5 text-muted-foreground">{uiCopy.footerHint}</p>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default OnboardingDialog;
