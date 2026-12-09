'use client';

import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { BarChart3, Clock, Coins, Copy, CheckCircle2, XCircle, Loader2, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { replaceVariables } from '@/lib/promptVariables';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';
import { useLanguage } from '@/contexts/LanguageContext';

const formatDuration = (ms) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(2)}s`);

function ResultCard({ testCase, result, promptTemplate, isRunning, pg }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const isStreaming = isRunning && !!result?.output;
  const showLoader = isRunning && !result?.output;
  const resolvedPrompt = useMemo(
    () => replaceVariables(promptTemplate, testCase.variables),
    [promptTemplate, testCase.variables]
  );

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!result?.output) return;
    try {
      await navigator.clipboard.writeText(result.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const statusIcon = isRunning
    ? <Loader2 className="h-4 w-4 text-indigo-500 animate-spin dark:text-indigo-300" />
    : !result
      ? <div className="h-4 w-4 rounded-full bg-slate-200 dark:bg-muted" />
      : result.status === 'success'
        ? <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-300" />
        : <XCircle className="h-4 w-4 text-red-500 dark:text-red-300" />;

  const statusColor = isRunning
    ? 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30'
    : !result
      ? 'border-slate-200 bg-white dark:border-border dark:bg-card'
      : result.status === 'success'
        ? 'border-emerald-200 bg-emerald-50/30 dark:border-emerald-800 dark:bg-emerald-950/30'
        : 'border-red-200 bg-red-50/30 dark:border-red-800 dark:bg-red-950/30';

  const labelClass = 'text-xs font-medium text-slate-500 uppercase tracking-wide mb-2 dark:text-muted-foreground';
  const promptBoxClass = 'p-3 bg-slate-50 rounded-lg text-sm text-slate-700 font-mono whitespace-pre-wrap max-h-32 overflow-y-auto dark:bg-muted dark:text-foreground';

  return (
    <div className={cn('rounded-xl border transition-all duration-200', statusColor)}>
      <div className="flex items-center gap-3 p-4 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        {statusIcon}
        <span className="font-medium text-slate-900 flex-1 dark:text-foreground">{testCase.name}</span>

        {result?.status === 'success' && (
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-muted-foreground">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {formatDuration(result.duration)}
                </TooltipTrigger>
                <TooltipContent>{pg.responseTime || 'Response time'}</TooltipContent>
              </Tooltip>
              {result.usage?.totalTokens && (
                <Tooltip>
                  <TooltipTrigger className="flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5" />
                    {result.usage.totalTokens}
                  </TooltipTrigger>
                  <TooltipContent>
                    {(pg.totalTokensTooltip || 'Total tokens ({promptTokens} prompt + {completionTokens} completion)')
                      .replace('{promptTokens}', result.usage.promptTokens)
                      .replace('{completionTokens}', result.usage.completionTokens)}
                  </TooltipContent>
                </Tooltip>
              )}
            </TooltipProvider>
          </div>
        )}

        <div className="flex items-center gap-1">
          {result?.output && (
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleCopy}>
              {copied
                ? <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-300" />
                : <Copy className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />}
            </Button>
          )}
          {expanded
            ? <ChevronUp className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />
            : <ChevronDown className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />}
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-slate-100 dark:border-border">
          <div className="pt-4">
            <div className={labelClass}>{pg.systemPrompt || 'System Prompt (Resolved)'}</div>
            <div className={promptBoxClass}>{resolvedPrompt || pg.noPromptTemplate || 'No system prompt'}</div>
          </div>

          {testCase.userPrompt && (
            <div className="pt-4">
              <div className={labelClass}>{pg.userPrompt || 'User Prompt'}</div>
              <div className={promptBoxClass}>{testCase.userPrompt}</div>
            </div>
          )}

          <div>
            <div className={labelClass}>
              {pg.output || 'Output'}{' '}
              {isStreaming && <span className="ml-2 text-[11px] text-indigo-500 dark:text-indigo-300">({pg.streaming || 'streaming'})</span>}
            </div>
            {showLoader ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 text-indigo-500 animate-spin dark:text-indigo-300" />
                <span className="ml-2 text-sm text-slate-500 dark:text-muted-foreground">{`${pg.running || 'Running'}...`}</span>
              </div>
            ) : result?.status === 'error' ? (
              <div className="p-4 bg-red-50 rounded-lg border border-red-200 dark:bg-red-950/30 dark:border-red-800">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5 dark:text-red-300" />
                  <div>
                    <div className="font-medium text-red-700 dark:text-red-300">{pg.error || 'Error'}</div>
                    <div className="text-sm text-red-600 mt-1 dark:text-red-300">{result.error}</div>
                  </div>
                </div>
              </div>
            ) : result?.output ? (
              <div className="max-h-[300px] overflow-y-auto p-4 bg-white rounded-lg border border-slate-200 prose prose-sm max-w-none dark:bg-card dark:border-border dark:prose-invert">
                <ReactMarkdown>{result.output}</ReactMarkdown>
              </div>
            ) : (
              <div className="p-8 text-center text-slate-400 text-sm dark:text-muted-foreground">
                {pg.clickToRun || 'Click "Run All Tests" to see results'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ResultComparison({ testCases, results, promptTemplate, runningCases }) {
  const { t } = useLanguage();
  const pg = t?.playground || {};
  const resultCount = Object.keys(results).length;
  const hasResults = resultCount > 0;

  const stats = useMemo(() => {
    const list = Object.values(results);
    if (!list.length) return null;
    const successful = list.filter((r) => r.status === 'success');
    const failed = list.filter((r) => r.status === 'error');
    const avgDuration = successful.length ? successful.reduce((sum, r) => sum + r.duration, 0) / successful.length : 0;
    const totalTokens = successful.reduce((sum, r) => sum + (r.usage?.totalTokens || 0), 0);
    return { successful: successful.length, failed: failed.length, avgDuration, totalTokens };
  }, [results]);

  return (
    <Card className="border-0 shadow-lg shadow-slate-200/50 dark:shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <BarChart3 className="h-5 w-5 text-blue-500 dark:text-blue-300" />
          {pg.results || 'Results'}
          {hasResults && (
            <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-600 rounded-full dark:bg-muted dark:text-muted-foreground">
              {resultCount} / {testCases.length}
            </span>
          )}
        </CardTitle>

        {stats && (
          <div className="flex flex-wrap gap-4 mt-4 pt-4 border-t text-sm text-slate-600 dark:text-muted-foreground">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-300" />
              <span>{stats.successful} {pg.passed || 'passed'}</span>
            </div>
            {stats.failed > 0 && (
              <div className="flex items-center gap-2">
                <XCircle className="h-4 w-4 text-red-500 dark:text-red-300" />
                <span>{stats.failed} {pg.failed || 'failed'}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />
              <span>{pg.avgTime || 'Avg'}: {formatDuration(Math.round(stats.avgDuration))}</span>
            </div>
            {stats.totalTokens > 0 && (
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />
                <span>{stats.totalTokens} {pg.tokens || 'tokens'}</span>
              </div>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {testCases.length === 0 || (!hasResults && runningCases.size === 0) ? (
          <div className="text-center py-12 text-slate-400 dark:text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>{testCases.length === 0 ? (pg.addTestCases || 'Add test cases to see comparison results') : (pg.runTestsToCompare || 'Run tests to see comparison results')}</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {testCases.map((testCase) => (
              <ResultCard
                key={testCase.id}
                testCase={testCase}
                result={results[testCase.id]}
                promptTemplate={promptTemplate}
                isRunning={runningCases.has(testCase.id)}
                pg={pg}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
