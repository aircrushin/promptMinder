'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Variable, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { analyzePromptVariables, validateVariableValue } from '@/lib/promptVariables';
import { useLanguage } from '@/contexts/LanguageContext';

const MotionDiv = dynamic(() => import('framer-motion').then((mod) => mod.motion.div), {
  loading: () => <div />,
  ssr: false,
});

export default function VariableInputs({ content, onVariablesChange, className = '' }) {
  const { t } = useLanguage();
  const [variableData, setVariableData] = useState(null);
  const [variableValues, setVariableValues] = useState({});
  const [touched, setTouched] = useState({});

  useEffect(() => {
    const data = analyzePromptVariables(content);
    setTouched({});
    setVariableData(data);
    if (!data.hasVariables) {
      setVariableValues({});
      return;
    }
    setVariableValues((prev) => {
      const names = new Set(data.variables.map((v) => v.name));
      const next = Object.fromEntries(Object.entries(prev).filter(([k]) => names.has(k)));
      data.variables.forEach((v) => { if (!(v.name in next)) next[v.name] = v.defaultValue; });
      return next;
    });
  }, [content]);

  useEffect(() => {
    onVariablesChange?.(variableValues, variableData?.hasVariables || false);
  }, [variableValues, variableData, onVariablesChange]);

  if (!variableData?.hasVariables || !t) return null;

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex items-center gap-2">
        <Variable className="w-4 h-4 text-primary" />
        <span className="text-sm font-medium text-muted-foreground">
          {t.variableInputs.title} ({variableData.variableCount})
        </span>
      </div>
      <div className="grid gap-3">
        {variableData.variables.map((variable) => {
          const result = touched[variable.name]
            ? validateVariableValue(variable.name, variableValues[variable.name] || '', variable.type)
            : { isValid: true };
          const error = result.isValid ? null : result.error;
          const props = {
            id: variable.name,
            value: variableValues[variable.name] || '',
            onChange: (e) => setVariableValues((prev) => ({ ...prev, [variable.name]: e.target.value })),
            placeholder: variable.placeholder,
            onBlur: () => setTouched((prev) => ({ ...prev, [variable.name]: true })),
            'aria-invalid': Boolean(error),
            'aria-describedby': error ? `${variable.name}-error` : undefined,
            className: error ? 'border-red-500 focus-visible:ring-red-500' : undefined,
          };
          return (
            <MotionDiv key={variable.name} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-2">
              <div className="flex items-center gap-2">
                <Label htmlFor={variable.name} className="text-sm font-medium">{variable.displayName}</Label>
                <Badge variant="secondary" className="text-xs">{variable.type}</Badge>
                {variable.required && <span className="text-red-500 text-sm dark:text-red-300">*</span>}
              </div>
              {variable.type === 'textarea'
                ? <Textarea rows={3} {...props} />
                : <Input type={variable.type} {...props} />}
              {error && <p id={`${variable.name}-error`} role="alert" className="flex items-center gap-1 text-sm text-red-600 dark:text-red-300"><AlertCircle className="size-4" />{error}</p>}
            </MotionDiv>
          );
        })}
      </div>
    </div>
  );
}
