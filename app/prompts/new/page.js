'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { useTeam } from '@/contexts/team-context';
import { PromptForm } from '@/components/prompt/PromptForm';
import { normalizeTagOptions, OptimizePreviewModal, usePromptOptimizer } from '@/components/prompt/PromptOptimizeModal';

const MotionDiv = dynamic(() => import('framer-motion').then((mod) => mod.motion.div), {
  loading: () => <div className="animate-pulse" />,
  ssr: false,
});

export default function NewPrompt() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const router = useRouter();
  const { activeTeamId } = useTeam();

  const [prompt, setPrompt] = useState({ title: '', content: '', description: '', tags: 'Chatbot', version: '1.0.0', is_public: false });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tagOptions, setTagOptions] = useState([]);
  const [errors, setErrors] = useState({});
  const teamOpts = activeTeamId ? { teamId: activeTeamId } : {};

  const optimizer = usePromptOptimizer({
    onError: () => toast({ variant: 'destructive', description: t?.newPromptPage?.optimizeError, duration: 3000 }),
  });

  useEffect(() => {
    apiClient.getTags(activeTeamId ? { teamId: activeTeamId } : {})
      .then((data) => {
        const mapped = normalizeTagOptions(data);
        setTagOptions(mapped);
        if (mapped.length > 0) setPrompt((prev) => (prev.tags ? prev : { ...prev, tags: mapped[0].value }));
      })
      .catch((error) => toast({ variant: 'destructive', description: error.message || '获取标签失败' }));
  }, [activeTeamId, toast]);

  if (!t) return null;
  const tp = t.newPromptPage;

  const handleFieldChange = (field, value) => {
    setPrompt((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async () => {
    const validationErrors = {};
    if (!prompt.title.trim()) validationErrors.title = tp.errorTitleRequired;
    if (!prompt.content.trim()) validationErrors.content = tp.errorContentRequired;
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length) return;

    setIsSubmitting(true);
    try {
      const now = new Date().toISOString();
      const result = await apiClient.createPrompt({ ...prompt, id: crypto.randomUUID(), created_at: now, updated_at: now }, teamOpts);
      if (result?.mode === 'approval_required' && result?.change_request?.id) {
        toast({ description: '已提交审批请求', duration: 2000 });
        router.push(`/prompts/reviews/${result.change_request.id}`);
      } else {
        toast({ description: '提示词创建成功', duration: 2000 });
        router.push('/prompts');
      }
    } catch (error) {
      toast({ variant: 'destructive', description: error.message || '创建提示词失败', duration: 2000 });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTag = async (inputValue) => {
    try {
      await apiClient.createTag({ name: inputValue, scope: activeTeamId ? 'team' : 'personal' }, teamOpts);
      const newOption = { value: inputValue, label: inputValue };
      setTagOptions((prev) => [...prev, newOption]);
      return newOption;
    } catch (error) {
      toast({ variant: 'destructive', description: error.message || '创建标签失败', duration: 2000 });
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
                prompt={prompt}
                onFieldChange={handleFieldChange}
                tagOptions={tagOptions}
                onCreateTag={handleCreateTag}
                onSubmit={handleSubmit}
                onCancel={() => router.back()}
                onOptimize={() => optimizer.optimize(prompt.content)}
                isSubmitting={isSubmitting}
                isOptimizing={optimizer.isOptimizing}
                errors={errors}
                copy={tp}
              />
            </CardContent>
          </Card>
        </MotionDiv>
      </Suspense>
      <OptimizePreviewModal
        open={optimizer.showOptimizeModal}
        onOpenChange={optimizer.setShowOptimizeModal}
        content={optimizer.optimizedContent}
        onApply={() => { setPrompt((prev) => ({ ...prev, content: optimizer.optimizedContent })); optimizer.setShowOptimizeModal(false); }}
        copy={tp}
      />
    </>
  );
}
