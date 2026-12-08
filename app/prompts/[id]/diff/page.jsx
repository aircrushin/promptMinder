'use client';
import { use, useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, GitCompare, Clock, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePromptDetail } from '@/hooks/use-prompt-detail';
import { SkillFilesDiff } from '@/components/skill/SkillFiles';
import PromptDiffViewer from '@/components/prompt/PromptDiffViewer';
import { PromptSkeleton } from '@/components/prompt/PromptSkeleton';
import { apiClient } from '@/lib/api-client';

export default function PromptDiffPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { t } = useLanguage();
  const { prompt, versions, isLoading } = usePromptDetail(id);
  const [leftVersion, setLeftVersion] = useState(null);
  const [rightVersion, setRightVersion] = useState(null);
  const [leftContent, setLeftContent] = useState('');
  const [rightContent, setRightContent] = useState('');
  const [loadingContent, setLoadingContent] = useState(false);
  const [filePackages, setFilePackages] = useState([null, null]);
  const [contentError, setContentError] = useState('');

  const sortedVersions = useMemo(
    () => (versions?.length ? [...versions].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) : []),
    [versions]
  );

  useEffect(() => {
    if (sortedVersions.length && !leftVersion && !rightVersion) {
      setRightVersion(sortedVersions[0].id);
      setLeftVersion((sortedVersions[1] || sortedVersions[0]).id);
    }
  }, [sortedVersions, leftVersion, rightVersion]);

  useEffect(() => {
    let cancelled = false;
    const chosen = [leftVersion, rightVersion].map((v) => versions?.find((item) => item.id === v));
    if (chosen.some((item) => !item)) return;
    setLoadingContent(true);
    setContentError('');
    setFilePackages([null, null]);
    Promise.all(chosen.map((item) => (item.has_skill_package || !item.content ? apiClient.getPrompt(item.id) : item)))
      .then((pair) => {
        if (cancelled) return;
        setLeftContent(pair[0].content || '');
        setRightContent(pair[1].content || '');
        setFilePackages(pair.map((item) => item.skill_package));
      })
      .catch((error) => { if (!cancelled) setContentError(error.message); })
      .finally(() => { if (!cancelled) setLoadingContent(false); });
    return () => { cancelled = true; };
  }, [leftVersion, rightVersion, versions]);

  if (!t || isLoading) return <PromptSkeleton />;
  const tp = t.promptDiffPage || {};

  if (!prompt || !sortedVersions.length) {
    return (
      <div className="container mx-auto p-4 sm:p-6 max-w-7xl">
        <div className="flex items-center space-x-2 mb-6">
          <Button variant="ghost" className="text-muted-foreground hover:bg-secondary" onClick={() => router.push(`/prompts/${id}`)}>
            <ArrowLeft className="h-4 w-4 mr-2" />{t.promptDetailPage?.backToList || '返回'}
          </Button>
        </div>
        <Card><CardContent className="p-6"><p className="text-muted-foreground">{tp.noVersions || '未找到版本信息'}</p></CardContent></Card>
      </div>
    );
  }

  const byId = (vid) => versions.find((item) => item.id === vid);
  const sides = [
    { key: 'left', label: tp.leftVersionLabel || '旧版本', value: leftVersion, onChange: setLeftVersion, dot: 'bg-orange-500', trigger: 'hover:border-orange-300 dark:hover:border-orange-800', text: 'text-orange-600 dark:text-orange-300' },
    { key: 'right', label: tp.rightVersionLabel || '新版本', value: rightVersion, onChange: setRightVersion, dot: 'bg-green-500', trigger: 'hover:border-green-300 dark:hover:border-green-800', text: 'text-green-600 dark:text-green-300' },
  ];

  return (
    <div className="container mx-auto p-4 sm:p-6 max-w-7xl">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => router.push(`/prompts/${id}`)} className="text-muted-foreground hover:bg-secondary">
            <ArrowLeft className="h-4 w-4 mr-2" />{tp.backToDetail || t.promptDetailPage?.backToList || '返回详情'}
          </Button>
          <div className="h-6 w-px bg-gray-200 dark:bg-muted" />
          <div className="flex items-center gap-2">
            <GitCompare className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
            <h1 className="text-lg font-semibold">{tp.title || '版本差异对比'}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 rounded-full border border-gray-200 dark:bg-muted dark:border-border">
          <span className="text-sm text-gray-700 font-medium dark:text-foreground">{prompt.title}</span>
        </div>
      </div>

      <Card className="mb-6 shadow-lg">
        <CardContent className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-indigo-50 rounded-lg dark:bg-indigo-950/30"><Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-300" /></div>
            <div>
              <h2 className="text-base font-semibold">{tp.selectVersionsToCompare || '选择版本进行对比'}</h2>
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{tp.compareDifferences || '对比两个版本之间的差异'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 md:gap-6 items-end">
            {sides.flatMap((side, sideIndex) => {
              const selected = byId(side.value);
              const picker = (
                <div key={side.key} className="space-y-2">
                  <label className="text-sm font-medium flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${side.dot}`} />{side.label}
                  </label>
                  <Select value={side.value || ''} onValueChange={side.onChange}>
                    <SelectTrigger className={`transition-colors ${side.trigger}`}>
                      <SelectValue placeholder={tp.selectVersionPlaceholder || '选择版本'}>
                        {selected && (
                          <div className="flex items-center justify-between w-full">
                            <span className={`font-mono ${side.text}`}>v{selected.version}</span>
                            <span className="text-xs text-gray-500 ml-2 dark:text-muted-foreground">{new Date(selected.created_at).toLocaleDateString()}</span>
                          </div>
                        )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {sortedVersions.map((v, index) => (
                        <SelectItem key={v.id} value={v.id}>
                          <div className="flex items-center justify-between gap-4 w-full">
                            <div className="flex items-center gap-2">
                              <span className="font-mono">v{v.version}{v.has_skill_package ? ` · ${v.id.slice(0, 8)}` : ''}</span>
                              {index === 0 && <span className="text-[10px] px-1.5 py-0.5 bg-green-50 text-green-600 rounded border border-green-200 dark:bg-green-950/30 dark:text-green-300 dark:border-green-800">{tp.latestBadge || '最新'}</span>}
                            </div>
                            <span className="text-xs text-gray-500 dark:text-muted-foreground">{new Date(v.created_at).toLocaleDateString()}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
              return sideIndex === 0
                ? [picker, <div key="divider" className="hidden md:flex items-center justify-center pb-2"><ChevronRight className="h-5 w-5 text-gray-400 dark:text-muted-foreground" /></div>]
                : [picker];
            })}
          </div>

          <div className="md:hidden flex items-center justify-center py-4">
            <div className="flex items-center gap-3 text-gray-400 dark:text-muted-foreground">
              <div className="w-16 h-px bg-gray-300" /><span className="text-sm font-medium">VS</span><div className="w-16 h-px bg-gray-300" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-lg overflow-hidden">
        <div className="border-b border-gray-200 px-6 py-4 flex items-center justify-between bg-gray-50/50 dark:border-border dark:bg-muted/50">
          <div className="flex items-center gap-3">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-red-400" /><div className="w-3 h-3 rounded-full bg-yellow-400" /><div className="w-3 h-3 rounded-full bg-green-400" />
            </div>
            <div className="h-4 w-px bg-gray-300" />
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-500 dark:text-muted-foreground">{tp.versionComparison || '对比'}</span>
              <span className="font-mono text-orange-600 dark:text-orange-300">v{byId(leftVersion)?.version || '-'}</span>
              <span className="text-gray-400 dark:text-muted-foreground">→</span>
              <span className="font-mono text-green-600 dark:text-green-300">v{byId(rightVersion)?.version || '-'}</span>
            </div>
          </div>
          {loadingContent && (
            <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-muted-foreground">
              <div className="w-4 h-4 border-2 border-gray-200 border-t-indigo-600 rounded-full animate-spin dark:border-border" />{tp.loading || '加载中...'}
            </div>
          )}
        </div>
        <div className="h-[calc(100vh-28rem)] min-h-[500px]">
          {contentError ? <p role="alert" className="p-4 text-destructive">{contentError}</p> : loadingContent ? (
            <div className="h-full flex flex-col items-center justify-center gap-4">
              <div className="relative">
                <div className="w-16 h-16 border-4 border-gray-200 rounded-full dark:border-border" />
                <div className="absolute top-0 left-0 w-16 h-16 border-4 border-transparent border-t-indigo-600 rounded-full animate-spin" />
              </div>
              <p className="text-gray-500 text-sm dark:text-muted-foreground">{tp.loadingVersionContent || tp.loading || '正在加载版本内容...'}</p>
            </div>
          ) : (
            <div className="h-full"><PromptDiffViewer oldContent={leftContent} newContent={rightContent} t={t} /></div>
          )}
        </div>
      </Card>
      <SkillFilesDiff before={filePackages[0]} after={filePackages[1]} />
    </div>
  );
}
