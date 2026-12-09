'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Settings2, Send, Check, Copy, HelpCircle, Trash2, Pen, RotateCw, Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { useTheme } from 'next-themes';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Separator } from "@/components/ui/separator";
import { useLanguage } from '@/contexts/LanguageContext';
import { replaceVariables } from '@/lib/promptVariables';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api-client';
import { useModelCatalog, getProviderDefaults } from '@/hooks/use-model-catalog';

const STORAGE_KEY = 'chat_settings';
const NUMBER_INPUT_CLASS = 'w-16 h-6 text-xs text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

function MessageLoading() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className="text-foreground">
      {[
        { cx: 4, id: 'spinner_qFRN', begin: '0;spinner_OcgL.end+0.25s' },
        { cx: 12, begin: 'spinner_qFRN.begin+0.1s' },
        { cx: 20, id: 'spinner_OcgL', begin: 'spinner_qFRN.begin+0.2s' },
      ].map(({ cx, id, begin }) => (
        <circle key={cx} cx={cx} cy="12" r="2" fill="currentColor">
          <animate id={id} begin={begin} attributeName="cy" calcMode="spline" dur="0.6s" values="12;6;12" keySplines=".33,.66,.66,1;.33,0,.66,.33" />
        </circle>
      ))}
    </svg>
  );
}

function ChatIcon({ className, strokeWidth = '2' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={strokeWidth} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
    </svg>
  );
}

function Tip({ content, side = 'top', className, children }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side={side} className={className}><p>{content}</p></TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function ParamSlider({ label, tooltip, value, onChange, min, max, step, parse = parseFloat }) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <Tip content={tooltip} side="top" className="max-w-60">
          <div className="flex items-center gap-1 text-xs text-muted-foreground cursor-help">
            {label}
            <HelpCircle className="h-3 w-3" />
          </div>
        </Tip>
        <Input
          type="text"
          value={value}
          onChange={(e) => {
            const parsed = parse(e.target.value);
            if (!isNaN(parsed) && parsed >= min && parsed <= max) onChange(parsed);
          }}
          className={NUMBER_INPUT_CLASS}
        />
      </div>
      <Slider value={[value]} onValueChange={(v) => onChange(v[0])} min={min} max={max} step={step} />
    </div>
  );
}

const getSavedSettings = () => {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

export default function ChatTest({ prompt, variableValues = {}, hasVariables = false }) {
  const { resolvedTheme } = useTheme();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(() => getSavedSettings()?.provider || 'zhipu');
  const [selectedModel, setSelectedModel] = useState(() => getSavedSettings()?.model || 'glm-4-flash');
  const [baseURL, setBaseURL] = useState(() => getSavedSettings()?.baseURL || 'https://open.bigmodel.cn/api/paas/v4');
  const [apiKey, setApiKey] = useState(() => getSavedSettings()?.apiKey || '');
  const [isLoading, setIsLoading] = useState(false);
  const [useCustomKey, setUseCustomKey] = useState(false);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2000);
  const [topP, setTopP] = useState(0.7);
  const messagesEndRef = useRef(null);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [tempEditingContent, setTempEditingContent] = useState('');

  const {
    providerOptions,
    selectedProviderConfig,
    endpointOptions,
    providerModels,
    modelOptions,
    isLoadingModels,
    customModel,
    setCustomModel,
    setCustomEndpoint,
    isCustomModel,
    isCustomEndpoint,
    endpointSelectValue,
  } = useModelCatalog({ provider: selectedProvider, model: selectedModel, baseURL });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const saveSettings = useCallback((patch) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      provider: selectedProvider,
      model: selectedModel,
      baseURL,
      apiKey,
      ...patch,
    }));
  }, [selectedProvider, selectedModel, baseURL, apiKey]);

  useEffect(() => {
    if (isLoadingModels || providerModels.length === 0 || customModel !== '') return;
    if (!selectedModel || !providerModels.some((m) => m.value === selectedModel)) {
      const nextModel = providerModels[0].value;
      setSelectedModel(nextModel);
      saveSettings({ model: nextModel });
    }
  }, [customModel, isLoadingModels, providerModels, saveSettings, selectedModel]);

  const handleProviderChange = useCallback((value) => {
    setSelectedProvider(value);
    setCustomEndpoint('');
    setCustomModel('');
    const { baseURL: nextBaseURL, model: nextModel } = getProviderDefaults(value);
    setBaseURL(nextBaseURL);
    setSelectedModel(nextModel);
    saveSettings({ provider: value, model: nextModel, baseURL: nextBaseURL });
  }, [saveSettings, setCustomEndpoint, setCustomModel]);

  const handleEndpointChange = useCallback((value) => {
    if (value === 'custom') {
      setCustomEndpoint(baseURL || '');
      return;
    }
    setCustomEndpoint('');
    const nextBaseURL = endpointOptions.find((e) => e.value === value)?.url || '';
    setBaseURL(nextBaseURL);
    saveSettings({ baseURL: nextBaseURL });
  }, [baseURL, endpointOptions, saveSettings]);

  const handleModelChange = useCallback((value) => {
    if (value === 'custom') {
      setCustomModel(selectedModel);
      return;
    }
    setCustomModel('');
    setSelectedModel(value);
    saveSettings({ model: value });
  }, [selectedModel, saveSettings]);

  const handleApiKeyChange = useCallback((e) => {
    setApiKey(e.target.value);
    saveSettings({ apiKey: e.target.value });
  }, [saveSettings]);

  const handleBaseURLChange = useCallback((e) => {
    setBaseURL(e.target.value);
    saveSettings({ baseURL: e.target.value });
  }, [saveSettings]);

  const handleCustomModelChange = useCallback((e) => {
    setSelectedModel(e.target.value);
    saveSettings({ model: e.target.value });
  }, [saveSettings]);

  if (!t) return null;

  const streamAssistantResponse = async (history, systemPrompt) => {
    setIsLoading(true);
    const aiMessage = { role: 'assistant', content: '', timestamp: new Date().toISOString() };
    setMessages([...history, aiMessage]);

    const updateLastAssistant = (content) => {
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') last.content = content;
        return next;
      });
    };

    try {
      const response = await apiClient.chat(
        history.map(({ role, content }) => ({ role, content })),
        {
          apiKey: useCustomKey ? apiKey : undefined,
          model: useCustomKey ? selectedModel : 'glm-4-flash',
          baseURL: useCustomKey ? baseURL : undefined,
          systemPrompt,
          temperature,
          max_tokens: maxTokens,
          top_p: topP,
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t?.promptDetailPage?.chatTest?.sendMessageErrorDefault || '请求失败，请检查 API Key 是否正确');
      }

      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let accumulatedContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulatedContent += decoder.decode(value, { stream: true });
        updateLastAssistant(accumulatedContent);
      }
    } catch (error) {
      console.error('Error:', error);
      const errorMessage =
        t?.promptDetailPage?.chatTest?.sendMessageErrorPrefix?.replace('{errorMessage}', error.message) ||
        `错误：${error.message || t?.promptDetailPage?.chatTest?.sendMessageErrorNetwork || '请求失败，请检查 API Key 是否正确以及网络连接是否正常'}`;
      updateLastAssistant(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const resolvedSystemPrompt = () => (hasVariables ? replaceVariables(prompt.content, variableValues) : prompt.content);

  const handleSendMessage = async () => {
    if (!inputMessage.trim() || (useCustomKey && !apiKey)) return;
    if (hasVariables && variableValues) {
      const missing = Object.keys(variableValues).filter((k) => !variableValues[k] || variableValues[k].toString().trim() === '');
      if (missing.length > 0) {
        toast({ variant: 'destructive', description: t?.promptDetailPage?.chatTest?.variablesRequiredError || '测试前请先填写所有必需的变量字段。' });
        return;
      }
    }
    const newMessage = { role: 'user', content: inputMessage, timestamp: new Date().toISOString() };
    setInputMessage('');
    await streamAssistantResponse([...messages, newMessage], resolvedSystemPrompt());
  };

  const handleRegenerate = async (messageIndex) => {
    if (useCustomKey && !apiKey) return;
    await streamAssistantResponse(messages.slice(0, messageIndex), resolvedSystemPrompt());
  };

  const handleSaveEdit = async (editedMessageIndex) => {
    if (!tempEditingContent.trim()) return;
    setEditingMessage(null);
    const updatedMessages = messages.slice(0, editedMessageIndex + 1).map((msg, idx) =>
      idx === editedMessageIndex ? { ...msg, content: tempEditingContent, timestamp: new Date().toISOString() } : msg
    );
    setTempEditingContent('');
    await streamAssistantResponse(updatedMessages, prompt.content);
  };

  const handleCopyMessage = async (content, index) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(index);
      setTimeout(() => setCopiedMessageId(null), 2000);
    } catch (err) {
      console.error('Failed to copy text:', err);
    }
  };

  return (
    <Card className="h-full flex flex-col shadow-md border-border/40">
      <CardHeader className="px-4 py-3 border-b">
        <div className="flex justify-between items-center">
          <CardTitle className="text-lg font-semibold flex items-center">
            <span className="bg-primary/10 p-2 rounded-lg mr-3">
              <ChatIcon className="w-5 h-5 text-primary" />
            </span>
            <span className="text-foreground">{prompt.title || t.chatTest.defaultPromptTitle}</span>
          </CardTitle>
          <div className="flex items-center gap-2">
            <Tip content={t.chatTest.clearChatTooltip} side="bottom">
              <Button variant="ghost" size="icon" onClick={() => setMessages([])} className="hover:bg-destructive/10 hover:text-destructive h-8 w-8">
                <Trash2 className="h-4 w-4" />
              </Button>
            </Tip>
            <Tip content={t.chatTest.settingsTooltip} side="bottom">
              <Button variant="ghost" size="icon" onClick={() => setShowSettings(!showSettings)} className={`hover:bg-secondary h-8 w-8 ${showSettings ? 'bg-secondary/50' : ''}`}>
                <Settings2 className="h-4 w-4" />
              </Button>
            </Tip>
          </div>
        </div>

        {showSettings && (
          <div className="mt-4 space-y-4 p-4 bg-muted/30 rounded-lg border border-border/50 animate-in fade-in-50 duration-200">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium flex items-center gap-1">
                  {t.chatTest.apiKeyLabel}
                  <Tip content={t.chatTest.apiKeyTooltip} side="right" className="max-w-80">
                    <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                  </Tip>
                </label>
                <Button variant="outline" size="sm" onClick={() => setUseCustomKey(!useCustomKey)} className="text-xs h-7 px-2 border-border/50">
                  {useCustomKey ? t.chatTest.useDefaultKeyButton : t.chatTest.useCustomKeyButton}
                </Button>
              </div>
              {useCustomKey && (
                <div className="space-y-3 rounded-md bg-background p-3 border border-border/30">
                  <div>
                    <p className="text-xs text-muted-foreground mb-1.5">{t.chatTest.providerLabel || '服务商'}</p>
                    <Select value={selectedProvider} onValueChange={handleProviderChange}>
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue placeholder={t.chatTest.selectProviderPlaceholder || 'Select provider'} />
                      </SelectTrigger>
                      <SelectContent className="max-h-60 overflow-y-auto">
                        {providerOptions.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {selectedProviderConfig?.description && <p className="text-xs text-muted-foreground mt-1">{selectedProviderConfig.description}</p>}
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-1.5">{t.chatTest.endpointLabel || 'API 端点'}</p>
                    <Select value={endpointSelectValue} onValueChange={handleEndpointChange}>
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue placeholder={t.chatTest.selectEndpointPlaceholder || 'Select endpoint'} />
                      </SelectTrigger>
                      <SelectContent className="max-h-60 overflow-y-auto">
                        {endpointOptions.map((ep) => <SelectItem key={ep.value} value={ep.value}>{ep.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {isCustomEndpoint && (
                      <Input type="text" value={baseURL} onChange={handleBaseURLChange} placeholder={t.chatTest.baseURLPlaceholder || 'https://api.example.com/v1'} className="font-mono text-xs h-8 mt-2" />
                    )}
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-1.5">{t.chatTest.apiKeyLabel}</p>
                    <Input type="text" value={apiKey} onChange={handleApiKeyChange} placeholder={t.chatTest.apiKeyPlaceholder} className="font-mono text-xs h-8" />
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-1.5">{t.chatTest.modelLabel}</p>
                    <Select value={isCustomModel ? 'custom' : selectedModel} onValueChange={handleModelChange} disabled={isLoadingModels && providerModels.length === 0}>
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue placeholder={isLoadingModels ? (t.chatTest.loadingModels || 'Loading models…') : (t.chatTest.selectModelPlaceholder || 'Select model')} />
                      </SelectTrigger>
                      <SelectContent className="max-h-60 overflow-y-auto">
                        {modelOptions.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {isCustomModel && (
                      <Input type="text" value={selectedModel} onChange={handleCustomModelChange} placeholder={t.chatTest.modelPlaceholder || 'model-name'} className="font-mono text-xs h-8 mt-2" />
                    )}
                  </div>
                </div>
              )}
            </div>

            <Separator className="my-2 bg-border/50" />

            {!useCustomKey && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{t.chatTest.selectModelLabel}</label>
                <Select value={selectedModel} onValueChange={setSelectedModel}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="glm-4-flash">{t.chatTest.glm4FlashModelFree}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium flex items-center gap-1">
                {t.chatTest.modelParametersLabel}
                <Tip content={t.chatTest.modelParametersTooltip} side="right" className="max-w-80">
                  <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                </Tip>
              </label>
              <div className="grid grid-cols-3 gap-4">
                <ParamSlider label={t.chatTest.temperatureLabel} tooltip={t.chatTest.temperatureTooltip} value={temperature} onChange={setTemperature} min={0} max={1} step={0.01} />
                <ParamSlider label={t.chatTest.maxTokensLabel} tooltip={t.chatTest.maxTokensTooltip} value={maxTokens} onChange={setMaxTokens} min={1} max={8192} step={1} parse={parseInt} />
                <ParamSlider label={t.chatTest.topPLabel} tooltip={t.chatTest.topPTooltip} value={topP} onChange={setTopP} min={0} max={1} step={0.01} />
              </div>
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex-1 flex flex-col p-0 min-h-0">
        <ScrollArea className="flex-1 px-4">
          <div className="py-4 space-y-6 h-full">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center p-4">
                <div className="bg-primary/5 p-3 rounded-full mb-4">
                  <ChatIcon className="w-8 h-8 text-primary/70" strokeWidth="1.5" />
                </div>
                <h3 className="text-lg font-medium text-foreground mb-2">{t.chatTest.startConversationTitle}</h3>
                <p className="text-muted-foreground text-sm max-w-md">{t.chatTest.startConversationDescription}</p>
              </div>
            )}

            {messages.map((message, index) => {
              const messageId = `${message.role}-${message.timestamp}-${index}`;
              const isEditing = editingMessage && editingMessage.id === messageId;
              const isUser = message.role === 'user';

              return (
                <div key={messageId} className={`flex flex-col group animate-in slide-in-from-${isUser ? 'right' : 'left'}-10 duration-300 ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="max-w-[80%] space-y-1.5">
                    <div className={`flex items-center gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <p className="text-sm font-medium">{isUser ? t.chatTest.userLabel : prompt.title || t.chatTest.aiAssistantLabel}</p>
                      <span className="text-xs text-muted-foreground">
                        {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {isUser && !isEditing && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => { setEditingMessage({ id: messageId, content: message.content }); setTempEditingContent(message.content); }}
                          title={t.chatTest.editMessageTooltip}
                        >
                          <Pen className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 w-full">
                        <Textarea value={tempEditingContent} onChange={(e) => setTempEditingContent(e.target.value)} className="min-h-[60px] resize-none border-border/50 focus-visible:ring-primary/30 text-sm" autoFocus />
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => { setEditingMessage(null); setTempEditingContent(''); }}>{t.chatTest.cancelButton}</Button>
                          <Button size="sm" onClick={() => handleSaveEdit(index)} disabled={isLoading || !tempEditingContent.trim()}>{t.chatTest.saveAndResendButton}</Button>
                        </div>
                      </div>
                    ) : (
                      <div className={`rounded-lg p-3 ${isUser ? 'bg-primary text-primary-foreground' : message.content ? 'bg-muted/50 border border-border/30' : 'bg-muted/30 border border-border/20'}`}>
                        {!isUser && !message.content ? (
                          <div className="flex items-center space-x-2 h-6"><MessageLoading /></div>
                        ) : !isUser ? (
                          <div className="text-sm prose prose-sm max-w-none prose-p:my-1 prose-pre:my-0 prose-headings:mb-2 prose-headings:mt-4 prose-li:my-0.5 dark:prose-invert">
                            <ReactMarkdown
                              components={{
                                code({ node, inline, className, children, ...props }) {
                                  const match = /language-(\w+)/.exec(className || '');
                                  const text = String(children).replace(/\n$/, '');
                                  return !inline && match ? (
                                    <div className="not-prose rounded-md my-3 bg-black/90 relative group">
                                      <div className="flex items-center justify-between px-4 py-1.5 border-b border-white/10 dark:border-border/10">
                                        <span className="text-xs text-gray-400 dark:text-muted-foreground">{match[1]}</span>
                                        <Button variant="ghost" size="icon" className="h-6 w-6 text-gray-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity dark:text-muted-foreground dark:hover:text-foreground" onClick={() => handleCopyMessage(text, `code-${index}`)}>
                                          {copiedMessageId === `code-${index}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                        </Button>
                                      </div>
                                      <SyntaxHighlighter style={resolvedTheme === 'dark' ? oneDark : oneLight} language={match[1]} PreTag="div" {...props} customStyle={{ margin: 0, padding: '1rem', borderRadius: '0 0 0.375rem 0.375rem' }}>
                                        {text}
                                      </SyntaxHighlighter>
                                    </div>
                                  ) : (
                                    <code className="bg-muted px-1.5 py-0.5 rounded text-sm" {...props}>{children}</code>
                                  );
                                },
                              }}
                            >
                              {message.content}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                        )}
                      </div>
                    )}

                    {!isUser && message.content && !isEditing && (
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Tip content={copiedMessageId === index ? (t.chatTest.copied || '已复制') : (t.chatTest.copyTooltip || '复制')}>
                          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" onClick={() => handleCopyMessage(message.content, index)}>
                            {copiedMessageId === index ? <Check className="h-3.5 w-3.5 text-green-500 dark:text-green-300" /> : <Copy className="h-3.5 w-3.5 text-muted-foreground" />}
                          </Button>
                        </Tip>
                        <Tip content={t.chatTest.regenerateTooltip || '重新生成'}>
                          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" onClick={() => handleRegenerate(index)} disabled={isLoading}>
                            <RotateCw className={`h-3.5 w-3.5 text-muted-foreground ${isLoading ? 'animate-spin' : ''}`} />
                          </Button>
                        </Tip>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>

        <div className="shrink-0 p-4 border-t bg-background/80 backdrop-blur-sm">
          <div className="flex gap-2 items-end">
            <Textarea
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder={t.chatTest.inputPlaceholder}
              className="min-h-[60px] resize-none border-border/50 focus-visible:ring-primary/30"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
            />
            <Button onClick={handleSendMessage} disabled={isLoading || !inputMessage.trim() || (useCustomKey && !apiKey)} className="px-4 h-10">
              {isLoading ? <Loader2 className="animate-spin h-4 w-4" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2 text-center">
            {prompt.title ? `${t.chatTest.currentPromptPrefix} "${prompt.title}" ${t.chatTest.currentPromptSuffix}` : t.chatTest.defaultInputHint}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
