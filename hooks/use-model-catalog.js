'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import providerOptions from '@/components/playground/providerOptions.json';
import { PROVIDER_TO_MODELS_DEV } from '@/lib/models-dev';

const DEFAULT_CUSTOM_MODEL_OPTION = { value: 'custom', label: 'Custom Model...' };
const DEFAULT_CUSTOM_ENDPOINT_OPTION = { value: 'custom', label: 'Custom Endpoint...', url: '' };

export function getProviderDefaults(provider) {
  const cfg = providerOptions.find((p) => p.value === provider);
  const baseURL = cfg?.baseURL || cfg?.endpoints?.[0]?.url || '';
  const model = PROVIDER_TO_MODELS_DEV[provider] ? '' : (cfg?.models?.[0]?.value || '');
  return { cfg, baseURL, model };
}

export function useModelCatalog({
  provider,
  model,
  baseURL,
  customModelLabel,
  customEndpointLabel,
}) {
  const [customModel, setCustomModel] = useState('');
  const [customEndpoint, setCustomEndpoint] = useState('');
  const [catalogModels, setCatalogModels] = useState([]);
  const [modelsSource, setModelsSource] = useState(null);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const requestIdRef = useRef(0);

  const selectedProviderConfig = useMemo(
    () => providerOptions.find((p) => p.value === provider) || providerOptions[0],
    [provider]
  );

  const customModelOption = useMemo(
    () => ({ ...DEFAULT_CUSTOM_MODEL_OPTION, label: customModelLabel || DEFAULT_CUSTOM_MODEL_OPTION.label }),
    [customModelLabel]
  );
  const customEndpointOption = useMemo(
    () => ({ ...DEFAULT_CUSTOM_ENDPOINT_OPTION, label: customEndpointLabel || DEFAULT_CUSTOM_ENDPOINT_OPTION.label }),
    [customEndpointLabel]
  );

  const providerEndpoints = useMemo(
    () => selectedProviderConfig?.endpoints || [],
    [selectedProviderConfig]
  );

  const endpointOptions = useMemo(
    () => (providerEndpoints.some((e) => e.value === 'custom') ? providerEndpoints : [...providerEndpoints, customEndpointOption]),
    [providerEndpoints, customEndpointOption]
  );

  const canUseModelsDev = Boolean(PROVIDER_TO_MODELS_DEV[provider]);
  const seedModels = useMemo(() => selectedProviderConfig?.models || [], [selectedProviderConfig]);

  const providerModels = useMemo(() => {
    if (catalogModels.length > 0) return catalogModels;
    if (canUseModelsDev && (isLoadingModels || modelsSource === null)) return [];
    return seedModels;
  }, [canUseModelsDev, catalogModels, isLoadingModels, modelsSource, seedModels]);

  const modelOptions = useMemo(
    () => [...providerModels, customModelOption],
    [providerModels, customModelOption]
  );

  const loadCatalogModels = useCallback(async (targetProvider, { refresh = false } = {}) => {
    const reqId = ++requestIdRef.current;
    if (!targetProvider || targetProvider === 'custom') {
      setCatalogModels([]);
      setModelsSource('fallback');
      setIsLoadingModels(false);
      return;
    }
    setIsLoadingModels(true);
    setCatalogModels([]);
    setModelsSource(null);
    try {
      const url = `/api/playground/models?provider=${encodeURIComponent(targetProvider)}${refresh ? '&refresh=1' : ''}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to load models');
      const payload = await response.json();
      if (requestIdRef.current === reqId) {
        setCatalogModels(payload.models || []);
        setModelsSource(payload.source || 'fallback');
      }
    } catch (error) {
      console.error('Model catalog fetch error:', error);
      if (requestIdRef.current === reqId) {
        setCatalogModels([]);
        setModelsSource('error');
      }
    } finally {
      if (requestIdRef.current === reqId) setIsLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    loadCatalogModels(provider);
    return () => { requestIdRef.current += 1; };
  }, [loadCatalogModels, provider]);

  const isCustomModel = useMemo(
    () => customModel !== '' || !model || !providerModels.some((m) => m.value === model),
    [customModel, model, providerModels]
  );

  const matchedPresetEndpoint = useMemo(
    () => (customEndpoint !== '' ? null : endpointOptions.find((e) => e.url === baseURL && e.value !== 'custom')),
    [customEndpoint, baseURL, endpointOptions]
  );
  const isCustomEndpoint = !matchedPresetEndpoint;
  const endpointSelectValue = matchedPresetEndpoint?.value || 'custom';

  return {
    providerOptions,
    selectedProviderConfig,
    providerEndpoints,
    endpointOptions,
    providerModels,
    modelOptions,
    isLoadingModels,
    customModel,
    setCustomModel,
    customEndpoint,
    setCustomEndpoint,
    isCustomModel,
    isCustomEndpoint,
    endpointSelectValue,
    loadCatalogModels,
  };
}
