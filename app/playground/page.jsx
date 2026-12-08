'use client';

import { Suspense, useState, useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { TestCaseList } from '@/components/playground/TestCaseList';
import { ResultComparison } from '@/components/playground/ResultComparison';
import { PlaygroundSettings } from '@/components/playground/PlaygroundSettings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Toaster } from '@/components/ui/toaster';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { extractVariables, replaceVariables } from '@/lib/promptVariables';
import { Play, Loader2, Sparkles, RotateCcw, Download, Search, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

const LOCAL_STORAGE_KEY = 'playground_state';
const DEFAULT_SETTINGS = {
  provider: 'openai',
  useStoredKey: false,
  baseURL: '',
  apiKey: '',
  model: 'gpt-4o',
  temperature: 0.7,
  maxTokens: 2000,
  topP: 0.7,
};

const createEmptyTestCase = () => ({ id: crypto.randomUUID(), name: 'Test Case 1', variables: {}, userPrompt: '' });

const fmt = (template, values = {}) =>
  template
    ? Object.entries(values).reduce((res, [k, v]) => res.replace(new RegExp(`\{${k}\}`, 'g'), v), template)
    : '';

function PlaygroundContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { t } = useLanguage();
  const pg = t?.playground || {};
  const header = t?.header || {};

  const [promptTemplate, setPromptTemplate] = useState('');
  const [testCases, setTestCases] = useState(() => [createEmptyTestCase()]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [results, setResults] = useState({});
  const [isRunning, setIsRunning] = useState(false);
  const [runningCases, setRunningCases] = useState(new Set());
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [promptSearch, setPromptSearch] = useState('');
  const [promptResults, setPromptResults] = useState([]);
  const [isLoadingPrompts, setIsLoadingPrompts] = useState(false);
  const [promptsError, setPromptsError] = useState('');
  const [selectedVersions, setSelectedVersions] = useState({});

  const groupedPrompts = useMemo(() => {
    const groups = {};
    for (const p of promptResults) {
      const title = p.title || 'Untitled';
      (groups[title] ||= []).push(p);
    }
    const ver = (v) => parseInt((v || 'v1').replace('v', ''), 10) || 1;
    Object.values(groups).forEach((list) => list.sort((a, b) => ver(b.version) - ver(a.version)));
    return groups;
  }, [promptResults]);

  const variables = extractVariables(promptTemplate);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.promptTemplate) setPromptTemplate(parsed.promptTemplate);
        if (parsed.testCases?.length) setTestCases(parsed.testCases);
        if (parsed.settings) setSettings((prev) => ({ ...prev, ...parsed.settings }));
      }
    } catch (e) {
      console.error('Failed to load playground state:', e);
    }

    const promptParam = searchParams.get('prompt');
    if (promptParam) setPromptTemplate(decodeURIComponent(promptParam));

    const promptIdParam = searchParams.get('promptId');
    if (promptIdParam) {
      fetch(`/api/prompts/${promptIdParam}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data?.content) return;
          setPromptTemplate(data.content);
          toast({
            title: pg.importSuccessTitle || 'Prompt imported',
            description: fmt(pg.importSuccessDescription, { title: data.title || '' }) || `"${data.title || 'Prompt'}" loaded into the template`,
          });
        })
        .catch((err) => console.error('Failed to load prompt by id:', err));
    }
  }, [searchParams, toast, pg]);

  useEffect(() => {
    try {
      const { apiKey: _omitted, ...persistedSettings } = settings;
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({ promptTemplate, testCases, settings: persistedSettings }));
    } catch (e) {
      console.error('Failed to save playground state:', e);
    }
  }, [promptTemplate, testCases, settings]);

  const fetchPrompts = useCallback(async (search = '') => {
    setIsLoadingPrompts(true);
    setPromptsError('');
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (search.trim()) params.set('search', search.trim());
      const response = await fetch(`/api/prompts?${params.toString()}`);
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error || pg.unableToLoadPrompts || 'Unable to load prompts');
      }
      const data = await response.json();
      setPromptResults(data?.prompts || []);
    } catch (error) {
      console.error('Failed to load prompts:', error);
      setPromptsError(error.message || pg.unableToLoadPrompts || 'Unable to load prompts');
    } finally {
      setIsLoadingPrompts(false);
    }
  }, [pg]);

  useEffect(() => {
    if (!isImportOpen) return;
    const handler = setTimeout(() => fetchPrompts(promptSearch), 300);
    return () => clearTimeout(handler);
  }, [isImportOpen, promptSearch, fetchPrompts]);

  const handleImportPrompt = useCallback((prompt) => {
    if (!prompt?.content) {
      toast({
        title: pg.importFailedTitle || pg.error || 'Import failed',
        description: pg.importFailedDescription || 'Selected prompt has no content',
        variant: 'destructive',
      });
      return;
    }
    const promptTitle = prompt.title || pg.untitledPrompt || 'Untitled prompt';
    setPromptTemplate(prompt.content);
    setIsImportOpen(false);
    toast({
      title: pg.importSuccessTitle || 'Prompt imported',
      description: fmt(pg.importSuccessDescription, { title: promptTitle }) || `"${promptTitle}" loaded into the template`,
    });
  }, [pg, toast]);

  const runTestCase = useCallback(async (testCase) => {
    const startTime = Date.now();
    let output = '';
    let usage = null;
    let finishReason = null;

    const saveResult = (patch) => {
      const result = { id: testCase.id, duration: Date.now() - startTime, timestamp: new Date().toISOString(), ...patch };
      setResults((prev) => ({ ...prev, [testCase.id]: result }));
      return result;
    };

    try {
      const response = await fetch('/api/playground/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: replaceVariables(promptTemplate, testCase.variables),
          userPrompt: testCase.userPrompt || '',
          settings,
          stream: true,
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Request failed');
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response stream received');

      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const event of events) {
          const line = event.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          let parsed;
          try {
            parsed = JSON.parse(payload);
          } catch {
            console.warn('Unable to parse stream chunk:', payload);
            continue;
          }
          if (parsed.type === 'delta' && parsed.content) {
            output += parsed.content;
            saveResult({ status: 'streaming', output, usage, finishReason });
          } else if (parsed.type === 'final') {
            usage = parsed.usage;
            finishReason = parsed.finishReason;
            if (!output && parsed.output) output = parsed.output;
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'Request failed');
          }
        }
      }
      return saveResult({ status: 'success', output, usage, finishReason });
    } catch (error) {
      return saveResult({ status: 'error', error: error.message || 'Network error' });
    }
  }, [promptTemplate, settings]);

  const runAllTestCases = useCallback(async () => {
    if (!promptTemplate.trim()) {
      toast({ title: pg.error || 'Error', description: pg.errorPromptRequired || 'Please enter a prompt template', variant: 'destructive' });
      return;
    }
    if (!settings.useStoredKey && !settings.apiKey) {
      toast({ title: pg.error || 'Error', description: pg.errorApiKeyRequired || 'Please provide an API key or enable a stored credential', variant: 'destructive' });
      return;
    }

    setIsRunning(true);
    setRunningCases(new Set(testCases.map((tc) => tc.id)));
    setResults({});

    const queue = [...testCases];
    const worker = async () => {
      while (queue.length > 0) {
        const tc = queue.shift();
        await runTestCase(tc);
        setRunningCases((prev) => {
          const next = new Set(prev);
          next.delete(tc.id);
          return next;
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));

    setRunningCases(new Set());
    setIsRunning(false);
    toast({
      title: pg.completed || 'Completed',
      description: fmt(pg.finishedRunning, { count: testCases.length }) || `Finished running ${testCases.length} test case(s)`,
    });
  }, [pg, promptTemplate, runTestCase, settings, testCases, toast]);

  const handleReset = useCallback(() => {
    setPromptTemplate('');
    setTestCases([createEmptyTestCase()]);
    setResults({});
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    toast({ title: pg.reset || 'Reset', description: pg.resetComplete || 'Playground has been reset' });
  }, [pg, toast]);

  const completedCount = Object.keys(results).length;
  const runAllLabel = fmt(pg.runAllWithCount, { count: testCases.length }) || `Run All (${testCases.length})`;
  const runningLabel = fmt(pg.runningWithCount, { count: testCases.length }) || `Running ${testCases.length}`;
  const configuredLabel = fmt(pg.configuredCount, { count: testCases.length }) || `${testCases.length} configured`;
  const completedLabel = fmt(pg.completedCount, { count: completedCount }) || `${completedCount} completed`;
  const panelHeaderClass = 'pb-4 border-b bg-gradient-to-br from-white to-slate-50 dark:from-background dark:to-background';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/50 dark:from-background dark:via-background dark:to-background">
      <Toaster />

      <main className="container mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-col gap-4 border-b pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{header.playground || 'Playground'}</p>
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 mt-2 dark:text-foreground">
                {pg.title || 'Prompt Experiment Console'}
              </h1>
              <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
                {pg.subtitle || 'A workspace aligned with the prompt detail page so you can import templates, tweak variables, and visually compare results for multiple scenarios.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button variant="outline" className="gap-2" onClick={handleReset}>
                <RotateCcw className="h-4 w-4" />
                {pg.resetWorkspace || 'Reset Workspace'}
              </Button>
              <Button onClick={runAllTestCases} disabled={isRunning || !promptTemplate.trim()} className="gap-2">
                {isRunning ? <><Loader2 className="h-4 w-4 animate-spin" />{runningLabel}</> : <><Play className="h-4 w-4" />{runAllLabel}</>}
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 flex flex-col gap-6">
            <Card className="border-none shadow-lg bg-gradient-to-br from-white to-indigo-50/40 dark:from-background">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-indigo-500 dark:text-indigo-300" />
                  {pg.promptTemplate || 'Prompt Template'}
                </CardTitle>
                <CardDescription className="text-sm">
                  {pg.promptTemplateDescription || 'Same editing experience as the prompt detail page with quick imports from your library.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {pg.templateSource || 'Template Source'}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => {
                      setIsImportOpen(true);
                      fetchPrompts(promptSearch);
                    }}
                  >
                    <Download className="h-4 w-4" />
                    {pg.importFromPrompts || 'Import from Prompts'}
                  </Button>
                </div>
                <Textarea
                  value={promptTemplate}
                  onChange={(e) => setPromptTemplate(e.target.value)}
                  placeholder={pg.promptTemplatePlaceholder || 'Enter your prompt template here...\n\nExample:\nWrite a {{tone}} email to {{recipient}} about {{topic}}.'}
                  className="min-h-[200px] font-mono text-sm resize-none"
                />
                {variables.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {variables.map((v) => (
                      <span key={v} className="px-2 py-1 text-xs font-medium bg-indigo-100 text-indigo-700 rounded-md dark:bg-indigo-950/30 dark:text-indigo-300">
                        {`{{${v}}}`}
                      </span>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg">
              <CardHeader className={panelHeaderClass}>
                <CardTitle className="text-base">{pg.modelApiSettings || 'Model & API Settings'}</CardTitle>
                <CardDescription>{pg.modelApiSettingsDescription || 'Mirror the testing controls from prompt details with reusable presets.'}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <PlaygroundSettings settings={settings} onSettingsChange={setSettings} />
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2 flex flex-col gap-6">
            <Card className="border-none shadow-lg flex-1 flex flex-col">
              <CardHeader className={panelHeaderClass}>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base">{pg.testCases || 'Test Cases'}</CardTitle>
                    <CardDescription>{pg.testCasesDescription || 'Configure variable sets similar to the variable panel on the prompt page.'}</CardDescription>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">{configuredLabel}</span>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <TestCaseList testCases={testCases} variables={variables} onChange={setTestCases} runningCases={runningCases} />
              </CardContent>
            </Card>

            <Card className="border-none shadow-lg">
              <CardHeader className={panelHeaderClass}>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base">{pg.resultComparisonTitle || 'Result Comparison'}</CardTitle>
                    <CardDescription>{pg.resultComparisonDescription || 'Inspect resolved prompts, completions, timing, and usage for every test case.'}</CardDescription>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground text-right">{completedLabel}</span>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <ResultComparison testCases={testCases} results={results} promptTemplate={promptTemplate} runningCases={runningCases} />
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{pg.importDialogTitle || 'Import from Prompt Library'}</DialogTitle>
            <DialogDescription>{pg.importDialogDescription || 'Choose an existing prompt from your workspace and load its content into the playground.'}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="relative">
              <Input
                placeholder={pg.searchPlaceholder || 'Search prompts by title or description...'}
                value={promptSearch}
                onChange={(e) => setPromptSearch(e.target.value)}
                className="pl-9"
              />
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            </div>

            <div className="border rounded-xl max-h-[420px] overflow-y-auto divide-y">
              {isLoadingPrompts ? (
                <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {pg.loadingPrompts || 'Loading prompts...'}
                </div>
              ) : promptsError ? (
                <div className="py-10 text-center text-sm text-red-500 dark:text-red-300">{promptsError}</div>
              ) : Object.keys(groupedPrompts).length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  {pg.noPromptsFound || 'No prompts found. Try adjusting your search.'}
                </div>
              ) : (
                Object.entries(groupedPrompts).map(([title, prompts]) => {
                  const selectedPrompt = prompts.find((p) => p.id === selectedVersions[title]) || prompts[0];
                  const hasMultipleVersions = prompts.length > 1;
                  const updatedDate = new Date(selectedPrompt.updated_at || selectedPrompt.created_at).toLocaleDateString();

                  return (
                    <div key={title} className="w-full text-left p-4 hover:bg-slate-50 transition-colors dark:hover:bg-muted">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/30 dark:text-indigo-300">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-medium text-slate-900 line-clamp-1 flex-1 dark:text-foreground">
                              {title || pg.untitledPrompt || 'Untitled prompt'}
                            </h4>
                            <div className="flex items-center gap-2">
                              {hasMultipleVersions ? (
                                <Select
                                  value={selectedPrompt.id}
                                  onValueChange={(value) => setSelectedVersions((prev) => ({ ...prev, [title]: value }))}
                                >
                                  <SelectTrigger className="h-7 w-auto min-w-[70px] text-xs">
                                    <SelectValue>{selectedPrompt.version || 'v1'}</SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {prompts.map((p) => (
                                      <SelectItem key={p.id} value={p.id}>{p.version || 'v1'}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <span className="text-xs text-muted-foreground">{selectedPrompt.version || 'v1'}</span>
                              )}
                              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => handleImportPrompt(selectedPrompt)}>
                                {pg.importButton || 'Import'}
                              </Button>
                            </div>
                          </div>
                          {selectedPrompt.description && (
                            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{selectedPrompt.description}</p>
                          )}
                          <div className="mt-2 text-xs text-muted-foreground flex items-center gap-2">
                            {selectedPrompt.tags && (
                              <>
                                <span className="inline-flex items-center gap-1">
                                  {Array.isArray(selectedPrompt.tags) ? selectedPrompt.tags.join(', ') : selectedPrompt.tags}
                                </span>
                                <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
                              </>
                            )}
                            <span>{fmt(pg.updatedAt, { date: updatedDate }) || `Updated ${updatedDate}`}</span>
                            {hasMultipleVersions && (
                              <>
                                <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
                                <span className="text-indigo-600 dark:text-indigo-300">{prompts.length} {pg.versions || 'versions'}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <DialogFooter className="justify-start">
            <p className="text-xs text-muted-foreground">
              {pg.importAccessNote || 'Only prompts you have access to in the console are shown here.'}
            </p>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function PlaygroundPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading playground...</span>
        </div>
      }
    >
      <PlaygroundContent />
    </Suspense>
  );
}
