'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Switch } from '@/components/ui/switch';
import { Settings2, Eye, EyeOff, HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useModelCatalog, getProviderDefaults } from '@/hooks/use-model-catalog';
import { useLanguage } from '@/contexts/LanguageContext';

const fmt = (tpl, vals = {}) =>
  tpl ? Object.entries(vals).reduce((r, [k, v]) => r.replace(new RegExp(`\{${k}\}`, 'g'), v), tpl) : '';

function ParamSlider({ label, displayValue, value, onChange, min, max, step, hint }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-sm">{label}</Label>
        <span className="text-sm font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded dark:text-muted-foreground dark:bg-muted">
          {displayValue}
        </span>
      </div>
      <Slider value={[value]} onValueChange={([v]) => onChange(v)} min={min} max={max} step={step} className="w-full" />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function PlaygroundSettings({ settings, onSettingsChange }) {
  const { toast } = useToast();
  const { t } = useLanguage();
  const pg = t?.playground || {};
  const [showApiKey, setShowApiKey] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [providerStatuses, setProviderStatuses] = useState({});
  const [isLoadingProviders, setIsLoadingProviders] = useState(false);
  const [isManagingKey, setIsManagingKey] = useState(false);
  const [providerKeyInput, setProviderKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);

  const selectedProvider = settings.provider || 'openai';
  const updateSetting = useCallback(
    (key, value) => onSettingsChange((prev) => ({ ...prev, [key]: value })),
    [onSettingsChange]
  );

  const {
    providerOptions,
    selectedProviderConfig,
    providerEndpoints,
    endpointOptions,
    providerModels,
    modelOptions,
    isLoadingModels,
    customModel,
    setCustomModel,
    setCustomEndpoint,
    isCustomModel,
    endpointSelectValue,
    loadCatalogModels,
  } = useModelCatalog({
    provider: selectedProvider,
    model: settings.model,
    baseURL: settings.baseURL,
    customModelLabel: pg.customModelOption,
    customEndpointLabel: pg.customEndpointOption,
  });

  const providerStatus = providerStatuses[selectedProvider];
  const canUseStoredCredential = Boolean(providerStatus?.connected);

  useEffect(() => {
    setIsLoadingProviders(true);
    fetch('/api/provider-keys')
      .then((res) => {
        if (!res.ok) throw new Error(pg.loadCredentialError || 'Failed to load provider credentials');
        return res.json();
      })
      .then((payload) => {
        const next = {};
        (payload.providers || []).forEach((item) => { next[item.provider] = item; });
        setProviderStatuses(next);
      })
      .catch((error) => console.error('Provider credential fetch error:', error))
      .finally(() => setIsLoadingProviders(false));
  }, [pg]);

  useEffect(() => {
    if (isLoadingModels || providerModels.length === 0 || customModel !== '') return;
    if (!settings.model || !providerModels.some((m) => m.value === settings.model)) {
      updateSetting('model', providerModels[0].value);
    }
  }, [customModel, isLoadingModels, providerModels, settings.model, updateSetting]);

  useEffect(() => {
    if (selectedProvider === 'custom') return;
    const hasPreset = providerEndpoints.some((e) => e.url === settings.baseURL && e.value !== 'custom');
    if (!hasPreset) {
      setCustomEndpoint('');
      updateSetting('baseURL', providerEndpoints[0]?.url || selectedProviderConfig?.baseURL || '');
    }
  }, [providerEndpoints, selectedProvider, selectedProviderConfig, settings.baseURL, setCustomEndpoint, updateSetting]);

  useEffect(() => {
    if (!isLoadingProviders && !canUseStoredCredential && settings.useStoredKey) {
      updateSetting('useStoredKey', false);
    }
  }, [canUseStoredCredential, isLoadingProviders, settings.useStoredKey, updateSetting]);

  useEffect(() => {
    setIsManagingKey(false);
    setProviderKeyInput('');
  }, [selectedProvider]);

  const handleModelChange = (value) => {
    if (value === 'custom') return setCustomModel(settings.model);
    setCustomModel('');
    updateSetting('model', value);
  };

  const handleEndpointChange = (value) => {
    if (value === 'custom') return setCustomEndpoint(settings.baseURL || '');
    setCustomEndpoint('');
    updateSetting('baseURL', endpointOptions.find((e) => e.value === value)?.url || '');
  };

  const handleProviderChange = (value) => {
    setCustomEndpoint('');
    setCustomModel('');
    const { model } = getProviderDefaults(value);
    onSettingsChange((prev) => ({ ...prev, provider: value, model, useStoredKey: false }));
  };

  const mutateProviderKey = async (action) => {
    if (action === 'save' && !providerKeyInput) return;
    setIsSavingKey(true);
    try {
      const response = action === 'save'
        ? await fetch('/api/provider-keys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: selectedProvider, apiKey: providerKeyInput }),
          })
        : await fetch(`/api/provider-keys?provider=${selectedProvider}`, { method: 'DELETE' });
      const payload = await response.json();
      if (!response.ok) {
        const fallbackErr = action === 'save' ? (pg.saveKeyError || 'Unable to save key') : (pg.deleteKeyError || 'Unable to delete key');
        throw new Error(payload.error || fallbackErr);
      }
      setProviderStatuses((prev) => {
        const next = { ...prev };
        if (action === 'save') next[selectedProvider] = payload;
        else delete next[selectedProvider];
        return next;
      });
      updateSetting('useStoredKey', action === 'save');
      setProviderKeyInput('');
      setIsManagingKey(false);
      toast({
        title: action === 'save' ? (pg.credentialSavedTitle || 'Credential saved') : (pg.credentialRemovedTitle || 'Credential removed'),
        description: action === 'save'
          ? (fmt(pg.credentialSavedDescription, { provider: selectedProviderConfig.label }) || `${selectedProviderConfig.label} key stored for this workspace.`)
          : (fmt(pg.credentialRemovedDescription, { provider: selectedProviderConfig.label }) || `${selectedProviderConfig.label} key deleted.`),
      });
    } catch (error) {
      toast({
        title: action === 'save' ? (pg.saveKeyErrorTitle || 'Unable to save key') : (pg.deleteKeyErrorTitle || 'Unable to delete key'),
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setIsSavingKey(false);
    }
  };

  const storedDisabled = settings.useStoredKey && selectedProvider !== 'custom';

  return (
    <Card className="border-0 shadow-lg shadow-slate-200/50 dark:shadow-none">
      <CardHeader className="pb-3 cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Settings2 className="h-5 w-5 text-amber-500 dark:text-amber-300" />
            {pg.apiSettings || 'API Settings'}
          </CardTitle>
          {isExpanded
            ? <ChevronUp className="h-5 w-5 text-slate-400 dark:text-muted-foreground" />
            : <ChevronDown className="h-5 w-5 text-slate-400 dark:text-muted-foreground" />}
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label className="text-sm font-medium">{pg.modelProvider || 'Model Provider'}</Label>
            <Select value={selectedProvider} onValueChange={handleProviderChange}>
              <SelectTrigger><SelectValue placeholder={pg.selectProvider || 'Select provider'} /></SelectTrigger>
              <SelectContent>
                {providerOptions.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{selectedProviderConfig?.description}</p>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium">{pg.apiEndpoint || 'API Endpoint'}</Label>
            <Select value={endpointSelectValue} onValueChange={handleEndpointChange}>
              <SelectTrigger><SelectValue placeholder={pg.selectEndpoint || 'Select endpoint'} /></SelectTrigger>
              <SelectContent>
                {endpointOptions.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {endpointSelectValue === 'custom' && (
              <Input
                value={settings.baseURL}
                onChange={(e) => updateSetting('baseURL', e.target.value)}
                placeholder={pg.customEndpointPlaceholder || 'https://api.example.com/v1'}
                className="mt-2"
              />
            )}
          </div>

          {selectedProvider !== 'custom' && (
            <div className="space-y-3 rounded-lg border bg-white/70 p-3 dark:bg-card/70">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{pg.storedCredential || 'Stored Credential'}</p>
                  <p className="text-xs text-muted-foreground">
                    {providerStatus?.connected
                      ? `${pg.storedCredentialConnected || 'Connected'}${
                          providerStatus.lastFour
                            ? ` · ${fmt(pg.storedCredentialEndsWith, { lastFour: providerStatus.lastFour }) || `ends with ${providerStatus.lastFour}`}`
                            : ''
                        }`
                      : pg.storedCredentialMissing || 'No credential saved for this provider.'}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setIsManagingKey((prev) => !prev)} disabled={isLoadingProviders}>
                  {providerStatus?.connected ? pg.updateKey || 'Update Key' : pg.addKey || 'Add Key'}
                </Button>
              </div>

              {isManagingKey && (
                <div className="space-y-2">
                  <Input
                    type="password"
                    placeholder={fmt(pg.enterApiKey, { provider: selectedProviderConfig.label }) || `Enter ${selectedProviderConfig.label} API key`}
                    value={providerKeyInput}
                    onChange={(e) => setProviderKeyInput(e.target.value)}
                  />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={() => mutateProviderKey('save')} disabled={isSavingKey || !providerKeyInput}>
                      {isSavingKey ? pg.savingKey || 'Saving...' : pg.saveKey || 'Save Key'}
                    </Button>
                    {providerStatus?.connected && (
                      <Button size="sm" variant="ghost" onClick={() => mutateProviderKey('delete')} disabled={isSavingKey}>
                        {pg.removeKey || 'Remove Key'}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {pg.keyStorageNote || 'Keys are stored securely in your workspace and never shared publicly.'}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between rounded-md border bg-slate-50 px-3 py-2 dark:bg-muted">
                <div>
                  <p className="text-sm font-medium">{pg.useStoredKey || 'Use stored key'}</p>
                  <p className="text-xs text-muted-foreground">
                    {canUseStoredCredential
                      ? pg.useStoredKeyEnabled || 'Requests will use the saved credential.'
                      : pg.useStoredKeyDisabled || 'Save a key to enable this option.'}
                  </p>
                </div>
                <Switch
                  checked={settings.useStoredKey && canUseStoredCredential}
                  disabled={!canUseStoredCredential}
                  onCheckedChange={(checked) => updateSetting('useStoredKey', checked)}
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-sm font-medium">{pg.inlineApiKey || 'API Key (inline)'}</Label>
            <div className="relative">
              <Input
                type={showApiKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) => updateSetting('apiKey', e.target.value)}
                placeholder={pg.apiKeyPlaceholder || 'sk-...'}
                className="pr-10"
                disabled={storedDisabled}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                onClick={() => setShowApiKey(!showApiKey)}
              >
                {showApiKey
                  ? <EyeOff className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />
                  : <Eye className="h-4 w-4 text-slate-400 dark:text-muted-foreground" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {storedDisabled
                ? pg.inlineApiKeyHintActive || 'Inline value is disabled while a stored credential is active.'
                : pg.inlineApiKeyHint || 'Keys entered here are only kept locally and cleared on refresh.'}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-sm font-medium">{pg.model || 'Model'}</Label>
              {selectedProvider !== 'custom' && (
                <button
                  type="button"
                  onClick={() => loadCatalogModels(selectedProvider, { refresh: true })}
                  disabled={isLoadingModels}
                  className="text-xs text-slate-500 hover:text-slate-950 disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground"
                >
                  {isLoadingModels ? (pg.loadingModels || 'Loading…') : (pg.refreshModels || 'Refresh')}
                </button>
              )}
            </div>
            <Select value={isCustomModel ? 'custom' : settings.model} onValueChange={handleModelChange} disabled={isLoadingModels && providerModels.length === 0}>
              <SelectTrigger>
                <SelectValue placeholder={isLoadingModels ? (pg.loadingModels || 'Loading models…') : (pg.selectModel || 'Select model')} />
              </SelectTrigger>
              <SelectContent className="max-h-72 overflow-y-auto">
                {modelOptions.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {(isCustomModel || customModel !== '') && (
              <Input
                value={settings.model}
                onChange={(e) => updateSetting('model', e.target.value)}
                placeholder={pg.customModelPlaceholder || 'model-name'}
                className="mt-2"
              />
            )}
          </div>

          <div className="space-y-4 pt-2 border-t">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-foreground">
              {pg.modelParameters || 'Model Parameters'}
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger><HelpCircle className="h-4 w-4 text-slate-400 dark:text-muted-foreground" /></TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <p>{pg.modelParametersHint || 'Adjust these parameters to control the creativity and length of AI responses.'}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>

            <ParamSlider
              label={pg.temperature || 'Temperature'}
              displayValue={settings.temperature.toFixed(2)}
              value={settings.temperature}
              onChange={(v) => updateSetting('temperature', v)}
              min={0} max={2} step={0.01}
              hint={pg.temperatureHint || 'Higher values make output more creative but less predictable'}
            />
            <ParamSlider
              label={pg.maxTokens || 'Max Tokens'}
              displayValue={settings.maxTokens}
              value={settings.maxTokens}
              onChange={(v) => updateSetting('maxTokens', v)}
              min={100} max={8000} step={100}
              hint={pg.maxTokensHint || 'Maximum length of the generated response'}
            />
            <ParamSlider
              label={pg.topP || 'Top P'}
              displayValue={settings.topP.toFixed(2)}
              value={settings.topP}
              onChange={(v) => updateSetting('topP', v)}
              min={0} max={1} step={0.01}
              hint={pg.topPHint || 'Controls diversity of word choices'}
            />
          </div>
        </CardContent>
      )}
    </Card>
  );
}
