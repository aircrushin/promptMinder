'use client';

import { useCallback, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Plus, Trash2, GripVertical, Copy, Loader2, TestTube, ChevronDown, ChevronUp } from 'lucide-react';
import { getVariableType, getVariablePlaceholder, generateVariableExamples } from '@/lib/promptVariables';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';

export function TestCaseList({ testCases, variables, onChange, runningCases }) {
  const { t } = useLanguage();
  const pg = t?.playground || {};
  const [expandedCases, setExpandedCases] = useState(() => new Set(testCases[0]?.id ? [testCases[0].id] : []));

  const toggleExpanded = (id) => {
    setExpandedCases((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const addTestCase = useCallback((index = 0) => {
    const newCase = { id: crypto.randomUUID(), name: `Test Case ${index + 1}`, variables: {} };
    onChange([...testCases, newCase]);
    setExpandedCases((prev) => new Set([...prev, newCase.id]));
  }, [testCases, onChange]);

  const removeTestCase = useCallback((id) => {
    if (testCases.length <= 1) return;
    onChange(testCases.filter((tc) => tc.id !== id));
    setExpandedCases((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, [testCases, onChange]);

  const duplicateTestCase = useCallback((testCase) => {
    const newCase = { ...testCase, id: crypto.randomUUID(), name: `${testCase.name} (copy)` };
    const idx = testCases.findIndex((tc) => tc.id === testCase.id);
    const next = [...testCases];
    next.splice(idx + 1, 0, newCase);
    onChange(next);
    setExpandedCases((prev) => new Set([...prev, newCase.id]));
  }, [testCases, onChange]);

  const updateTestCase = useCallback((id, updates) => {
    onChange(testCases.map((tc) => (tc.id === id ? { ...tc, ...updates } : tc)));
  }, [testCases, onChange]);

  const updateVariables = useCallback((id, patch) => {
    onChange(testCases.map((tc) => (tc.id === id ? { ...tc, variables: { ...tc.variables, ...patch } } : tc)));
  }, [testCases, onChange]);

  return (
    <Card className="border-0 shadow-lg shadow-slate-200/50 dark:shadow-none">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <TestTube className="h-5 w-5 text-emerald-500 dark:text-emerald-300" />
            {pg.testCases || 'Test Cases'}
            <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-600 rounded-full dark:bg-muted dark:text-muted-foreground">
              {testCases.length}
            </span>
          </CardTitle>
          <Button onClick={() => addTestCase(testCases.length)} variant="outline" size="sm">
            <Plus className="h-4 w-4 mr-1" />
            {pg.addCase || 'Add Case'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 overflow-y-auto">
        {testCases.map((testCase, index) => {
          const isRunning = runningCases.has(testCase.id);
          const isExpanded = expandedCases.has(testCase.id);

          return (
            <div
              key={testCase.id}
              className={cn(
                'border rounded-xl transition-all duration-200',
                isRunning
                  ? 'border-indigo-300 bg-indigo-50/50 ring-2 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/50'
                  : 'border-slate-200 hover:border-slate-300 bg-white dark:border-border dark:hover:border-border dark:bg-card'
              )}
            >
              <div className="flex items-center gap-3 p-4 cursor-pointer" onClick={() => toggleExpanded(testCase.id)}>
                <div className="flex items-center gap-2 text-slate-400 dark:text-muted-foreground">
                  <GripVertical className="h-4 w-4" />
                  <span className="text-sm font-medium text-slate-500 dark:text-muted-foreground">#{index + 1}</span>
                </div>

                <Input
                  value={testCase.name}
                  onChange={(e) => {
                    e.stopPropagation();
                    updateTestCase(testCase.id, { name: e.target.value });
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 border-0 bg-transparent font-medium text-slate-900 focus-visible:ring-0 focus-visible:ring-offset-0 p-0 h-auto dark:text-foreground"
                  placeholder={pg.testCaseNamePlaceholder || 'Test case name...'}
                />

                <div className="flex items-center gap-1">
                  {isRunning && <Loader2 className="h-4 w-4 text-indigo-500 animate-spin mr-2 dark:text-indigo-300" />}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-slate-400 hover:text-slate-600 dark:text-muted-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicateTestCase(testCase);
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-slate-400 hover:text-red-500 dark:text-muted-foreground dark:hover:text-red-300"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeTestCase(testCase.id);
                    }}
                    disabled={testCases.length <= 1}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {isExpanded
                    ? <ChevronUp className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />
                    : <ChevronDown className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />}
                </div>
              </div>

              {isExpanded && (
                <div className="px-4 pb-4 pt-0 border-t border-slate-100 dark:border-border">
                  <div className="pt-4 space-y-1.5">
                    <Label className="text-sm font-medium text-slate-700 dark:text-foreground">{pg.userPrompt || 'User Prompt'}</Label>
                    <Textarea
                      value={testCase.userPrompt || ''}
                      onChange={(e) => updateTestCase(testCase.id, { userPrompt: e.target.value })}
                      placeholder={pg.userPromptPlaceholder || 'Enter user message...'}
                      className="min-h-[80px] text-sm resize-none"
                    />
                  </div>

                  {variables.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                      {pg.noVariables || 'No variables detected. Add {{variableName}} to your prompt template.'}
                    </p>
                  ) : (
                    <div className="space-y-4 pt-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 uppercase tracking-wide dark:text-muted-foreground">
                          {pg.variables || 'Variables'} ({variables.length})
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs h-7"
                          onClick={() => updateVariables(testCase.id, generateVariableExamples(variables))}
                        >
                          {pg.fillExamples || 'Fill Examples'}
                        </Button>
                      </div>
                      <div className="grid gap-4">
                        {variables.map((variable) => {
                          const type = getVariableType(variable);
                          const placeholder = getVariablePlaceholder(variable);
                          const id = `${testCase.id}-${variable}`;
                          const value = testCase.variables[variable] || '';
                          const onVarChange = (e) => updateVariables(testCase.id, { [variable]: e.target.value });

                          return (
                            <div key={variable} className="space-y-1.5">
                              <Label htmlFor={id} className="text-sm font-medium text-slate-700 dark:text-foreground">{variable}</Label>
                              {type === 'textarea' ? (
                                <Textarea id={id} value={value} onChange={onVarChange} placeholder={placeholder} className="min-h-[80px] text-sm resize-none" />
                              ) : (
                                <Input id={id} type={type} value={value} onChange={onVarChange} placeholder={placeholder} className="text-sm" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {testCases.length === 0 && (
          <div className="text-center py-8">
            <p className="text-muted-foreground mb-4">{pg.noTestCases || 'No test cases yet'}</p>
            <Button onClick={() => addTestCase(0)} variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              {pg.addFirstTestCase || 'Add First Test Case'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
