'use client';

import { use, useEffect, useMemo, useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { SkillFiles, SkillFolderInput } from '@/components/skill/SkillFiles';
import { useTeam } from '@/contexts/team-context';
import { PromptForm } from '@/components/prompt/PromptForm';
import { normalizeTagOptions, OptimizePreviewModal, usePromptOptimizer } from '@/components/prompt/PromptOptimizeModal';

const MotionDiv = dynamic(() => import('framer-motion').then((mod) => mod.motion.div), {
  loading: () => <div className="animate-pulse" />,
  ssr: false,
});

export default function EditPrompt({ params }) {
  const router = useRouter();
  const { t } = useLanguage();
  const { toast } = useToast();
  const { activeTeamId } = useTeam();
  const paramsResource = useMemo(
    () => (params && typeof params.then === 'function' ? params : Promise.resolve(params)),
    [params]
  );
  const promptId = use(paramsResource)?.id;

  const [prompt, setPrompt] = useState(null);
  const [originalVersion, setOriginalVersion] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tagOptions, setTagOptions] = useState([]);

  const optimizer = usePromptOptimizer({
    onError: (error) => toast({ title: '错误', description: error.message || t?.promptEditPage?.optimizeRetry, variant: 'destructive' }),
  });

  useEffect(() => {
    let cancelled = false;
    setPrompt(null);
    if (!promptId) return;
    Promise.all([
      apiClient.request(`/api/prompts/${promptId}`, { teamId: activeTeamId }),
      apiClient.getTags({ teamId: activeTeamId }),
    ])
      .then(([promptData, tagsData]) => {
        if (cancelled) return;
        setPrompt(promptData);
        setOriginalVersion(promptData.version);
        setTagOptions(normalizeTagOptions(tagsData));
      })
      .catch((error) => {
        if (!cancelled) toast({ variant: 'destructive', description: error.message || '加载提示词失败' });
      });
    return () => { cancelled = true; };
  }, [promptId, activeTeamId, toast]);

  if (!t || !prompt) {
    return <div className="flex min-h-[70vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  const tp = t.promptEditPage;

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      const isNewVersion = originalVersion !== prompt.version;
      if (isNewVersion && !prompt.skill_package) {
        const now = new Date().toISOString();
        const { team_id, ...rest } = prompt;
        const result = await apiClient.createPrompt({ ...rest, id: crypto.randomUUID(), created_at: now, updated_at: now }, { teamId: activeTeamId });
        if (result?.mode === 'approval_required' && result?.change_request?.id) {
          toast({ title: '成功', description: tp.submitApprovalSuccess || '版本变更已提交审批' });
          router.push(`/prompts/reviews/${result.change_request.id}`);
        } else {
          toast({ title: '成功', description: tp.createVersionSuccess });
          router.push(`/prompts/${result.id}`);
        }
      } else {
        const result = await apiClient.updatePrompt(promptId, { ...prompt }, { teamId: activeTeamId });
        if (result?.mode === 'approval_required' && result?.change_request?.id) {
          toast({ title: '成功', description: tp.submitApprovalSuccess || '版本变更已提交审批' });
          router.push(`/prompts/reviews/${result.change_request.id}`);
        } else {
          toast({ title: '成功', description: tp.updateSuccess });
          router.push(result?.prompt?.id ? `/prompts/${result.prompt.id}` : '/prompts');
        }
      }
    } catch (error) {
      toast({ title: '错误', description: error.message || tp.updateError, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTag = async (inputValue) => {
    try {
      await apiClient.createTag({ name: inputValue }, { teamId: activeTeamId });
      const newOption = { value: inputValue, label: inputValue };
      setTagOptions((prev) => [...prev, newOption]);
      return newOption;
    } catch (error) {
      toast({ variant: 'destructive', description: error.message || '创建标签失败' });
      return null;
    }
  };

  return (
    <>
      <Suspense fallback={<div className="container mx-auto max-w-7xl p-6 animate-pulse"><Skeleton className="mb-6 h-8 w-48" /><Card><CardContent className="pt-6"><Skeleton className="h-96 w-full" /></CardContent></Card></div>}>
        <MotionDiv initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="container mx-auto max-w-7xl p-6">
          <h1 className="mb-6 text-3xl font-bold">{tp.title}</h1>
          <Card>
            <CardContent className="pt-6">
              <PromptForm
                mode="full"
                prompt={{ ...prompt, description: prompt.description || '', version: prompt.version || '' }}
                onFieldChange={(field, value) => setPrompt((prev) => ({ ...prev, [field]: value }))}
                tagOptions={tagOptions}
                onCreateTag={handleCreateTag}
                onSubmit={handleSubmit}
                onCancel={() => router.back()}
                onOptimize={() => optimizer.optimize(prompt.content)}
                isSubmitting={isSubmitting}
                isOptimizing={optimizer.isOptimizing}
                copy={tp}
                submitLabel={tp.submitButton}
                cancelLabel={tp.cancelButton}
                afterContent={prompt.skill_package && (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">{t.workspaceSkills.versionHint}</p>
                    <SkillFolderInput source={prompt.skill_package.source} onChange={(value) => setPrompt((prev) => ({ ...prev, skill_package: value, content: value.files.find((f) => f.path === 'SKILL.md').contents }))} />
                    <SkillFiles value={prompt.skill_package} hideMain onChange={(value) => setPrompt((prev) => ({ ...prev, skill_package: value }))} />
                  </div>
                )}
              />
            </CardContent>
          </Card>
        </MotionDiv>
      </Suspense>
      <OptimizePreviewModal
        open={optimizer.showOptimizeModal}
        onOpenChange={optimizer.setShowOptimizeModal}
        content={optimizer.optimizedContent}
        onApply={() => {
          setPrompt((prev) => ({ ...prev, content: optimizer.optimizedContent }));
          optimizer.setShowOptimizeModal(false);
          toast({ title: '成功', description: tp.applyOptimizeSuccess });
        }}
        copy={tp}
      />
    </>
  );
}
