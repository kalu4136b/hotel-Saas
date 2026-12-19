'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  X,
  Plus,
  History,
  CheckCircle2,
  AlertCircle,
  Clock,
  RotateCw,
  Square,
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
  ArrowRight,
  ShieldCheck,
  Check,
  Cpu,
} from 'lucide-react';
import { aiAssistantApi, authApi, authStorage } from '@/lib/api';
import { getTenantModules, getUserPermissions } from '@/lib/permissions';

export interface AiModelOption {
  id: string;
  modelId: string;
  name: string;
  providerName?: string;
  badge: string;
  description: string;
  status?: 'AVAILABLE' | 'COMING_SOON' | 'DEPRECATED';
  isSelectable?: boolean;
  isDefault?: boolean;
  accessStatus?: 'READY' | 'COMING_SOON' | 'UPGRADE_REQUIRED' | 'DISABLED_BY_ADMIN' | 'RESTRICTED_ROLE';
  restrictionReason?: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  detectedLanguage?: string;
  providerUsed?: string;
  modelUsed?: string;
  inputModality?: 'text' | 'voice';
  createdAt?: string;
  suggestedFollowUps?: string[];
  pendingAction?: {
    confirmationId: string;
    actionType: string;
    previewSummary: string;
    parameters: any;
    expiresAt: string | Date;
    confirmButtonText: string;
    cancelButtonText: string;
    status?: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXECUTED' | 'EXPIRED';
  };
  toolResult?: {
    toolName: string;
    success: boolean;
    data: any;
    summary: string;
  };
}

export default function AiAssistantDrawer() {
  const pathname = usePathname();

  // State
  const [isOpen, setIsOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState<'AUTO' | 'EN' | 'SI'>('AUTO');
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [contextSuggestions, setContextSuggestions] = useState<string[]>([]);
  const [conversationsList, setConversationsList] = useState<any[]>([]);
  const [showHistoryDropdown, setShowHistoryDropdown] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Model Selection
  const [availableModels, setAvailableModels] = useState<AiModelOption[]>([
    {
      id: 'internal',
      modelId: 'builtin-rule-nlp',
      name: 'Hotel Ops Engine',
      providerName: 'Internal',
      badge: 'Always Free / Offline',
      description: 'Deterministic instantaneous PMS, POS, and Channel Manager engine.',
      status: 'AVAILABLE',
      isSelectable: true,
      isDefault: true,
      accessStatus: 'READY',
    },
    {
      id: 'gemini',
      modelId: 'gemini-3.5-flash',
      name: 'Google Gemini',
      providerName: 'Google AI Studio',
      badge: 'Gemini 3.5 Flash',
      description: 'Official Google Gemini model with fast multilingual & multimodal capabilities.',
      status: 'AVAILABLE',
      isSelectable: true,
      accessStatus: 'READY',
    },
    {
      id: 'groq',
      modelId: 'qwen/qwen3.8-27b',
      name: 'Groq Cloud',
      providerName: 'Groq Cloud LPU',
      badge: 'Qwen 3.8 27B',
      description: 'Ultra-fast LPU inference hosting Qwen 3.8 27B model.',
      status: 'AVAILABLE',
      isSelectable: true,
      accessStatus: 'READY',
    },
    {
      id: 'openai',
      modelId: 'gpt-4o-mini',
      name: 'OpenAI GPT',
      providerName: 'OpenAI',
      badge: 'Coming Soon',
      description: 'Industry-standard reasoning and conversational intelligence.',
      status: 'COMING_SOON',
      isSelectable: false,
      accessStatus: 'COMING_SOON',
      restrictionReason: 'Model integration in progress. Coming soon.',
    },
    {
      id: 'claude',
      modelId: 'claude-3-5-sonnet',
      name: 'Anthropic Claude',
      providerName: 'Anthropic',
      badge: 'Coming Soon',
      description: 'Advanced nuance, structured reasoning, and deep analysis.',
      status: 'COMING_SOON',
      isSelectable: false,
      accessStatus: 'COMING_SOON',
      restrictionReason: 'Model integration in progress. Coming soon.',
    },
    {
      id: 'deepseek',
      modelId: 'deepseek-chat',
      name: 'DeepSeek',
      providerName: 'DeepSeek',
      badge: 'Coming Soon',
      description: 'High-speed reasoning and operations assistant.',
      status: 'COMING_SOON',
      isSelectable: false,
      accessStatus: 'COMING_SOON',
      restrictionReason: 'Model integration in progress. Coming soon.',
    },
  ]);
  const [selectedModelId, setSelectedModelId] = useState<string>('internal');
  const [canSelectModel, setCanSelectModel] = useState<boolean>(true);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [hoveredModelId, setHoveredModelId] = useState<string | null>(null);
  const userPickedModelRef = useRef(false);
  const modelDropdownRef = useRef<HTMLDivElement>(null);

  // User & RBAC Permissions State
  const [user, setUser] = useState<any>(null);
  const [tenant, setTenant] = useState<any>(null);
  const [property, setProperty] = useState<any>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const u = authStorage.getUser('tenant') || authStorage.getUser();
    const t = authStorage.getTenant();
    const p = authStorage.getProperty();
    setUser(u);
    setTenant(t);
    setProperty(p);

    // Refresh modules & permissions from the server so changes made by the platform admin
    // (e.g. enabling the AI Co-Pilot module) apply without needing to log out and back in.
    if (u && u.role !== 'SUPER_ADMIN') {
      authApi
        .getMe()
        .then((me: any) => {
          if (me?.tenant) {
            setTenant((prev: any) => ({ ...(prev || {}), modules: me.tenant.modules ?? prev?.modules }));
          }
          if (me?.user) {
            setUser((prev: any) => ({
              ...(prev || {}),
              role: me.user.role ?? prev?.role,
              permissions: me.user.permissions ?? prev?.permissions,
            }));
          }
        })
        .catch(() => {
          // Keep cached session data
        });
    }

    const handleToggle = () => setIsOpen((prev) => !prev);
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('toggle-ai-assistant', handleToggle);
    window.addEventListener('open-ai-assistant', handleOpen);
    return () => {
      window.removeEventListener('toggle-ai-assistant', handleToggle);
      window.removeEventListener('open-ai-assistant', handleOpen);
    };
  }, []);

  const tenantModules = getTenantModules(tenant);
  const userPerms = getUserPermissions(user, tenantModules);
  const isModuleEnabled = tenantModules.includes('ai_copilot');
  const canViewAi = !user || user.role === 'SUPER_ADMIN' || userPerms.includes('ai_view');
  const canChat = !user || user.role === 'SUPER_ADMIN' || userPerms.includes('ai_chat');
  const canSelectModelPerm = !user || user.role === 'SUPER_ADMIN' || userPerms.includes('ai_model_select');
  const canUseVoice = !user || user.role === 'SUPER_ADMIN' || userPerms.includes('ai_voice');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  // Auto-scroll to bottom of chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, interimTranscript]);

  // Keyboard shortcut: Ctrl+K or Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Focus input & load metadata when opening
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 250);
      loadSuggestions();
      loadConversations();
      loadAvailableModels();
    } else {
      stopSpeaking();
      stopRecording();
      setShowModelDropdown(false);
    }
  }, [isOpen, pathname]);

  // Close model dropdown on outside click
  useEffect(() => {
    if (!showModelDropdown) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(event.target as Node)) {
        setShowModelDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showModelDropdown]);

  // Load available models & active status
  const loadAvailableModels = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshingModels(true);
    try {
      const res: any = await aiAssistantApi.getModels();
      if (res?.models?.length) {
        const models: AiModelOption[] = res.models;
        setAvailableModels(models);
        setCanSelectModel(res.canSelectModel ?? true);

        setSelectedModelId((current) => {
          const currentModel = models.find((m) => m.id === current);
          const tenantDefault =
            models.find((m) => m.id === res.defaultProviderId && m.isSelectable) ||
            models.find((m) => m.isDefault && m.isSelectable);

          // Until the user explicitly picks a model, follow the hotel's default model
          if (!userPickedModelRef.current && tenantDefault) return tenantDefault.id;
          // Keep the user's choice while it stays selectable
          if (currentModel?.isSelectable) return current;
          // Otherwise fall back to the default / first selectable model
          return tenantDefault?.id || models.find((m) => m.isSelectable)?.id || 'internal';
        });
      }
    } catch {
      // Keep static defaults
    } finally {
      if (showSpinner) {
        setTimeout(() => setIsRefreshingModels(false), 300);
      }
    }
  }, []);

  // Crisp provider brand icons for the model selector
  const renderProviderIcon = (providerId: string, scope: 'trigger' | 'list' = 'list') => {
    const gradId = `deca-gemini-star-${scope}`;
    switch (providerId) {
      case 'gemini':
        return (
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4285F4" />
                <stop offset="45%" stopColor="#34A853" />
                <stop offset="78%" stopColor="#FBBC05" />
                <stop offset="100%" stopColor="#EA4335" />
              </linearGradient>
            </defs>
            <path
              d="M12 2C12.7 7.1 16.9 11.3 22 12C16.9 12.7 12.7 16.9 12 22C11.3 16.9 7.1 12.7 2 12C7.1 11.3 11.3 7.1 12 2Z"
              fill={`url(#${gradId})`}
            />
          </svg>
        );
      case 'claude':
        return (
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-[#D97757]" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
          </svg>
        );
      case 'groq':
        return (
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-[#F55036]" fill="currentColor" aria-hidden="true">
            <path d="M13.5 2L4.5 13.2h6.3L9.8 22l9.7-11.6h-6.4L13.5 2z" />
          </svg>
        );
      case 'openai':
        return (
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-[#1E293B]" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <circle cx="12" cy="12" r="7.5" />
            <circle cx="12" cy="12" r="2.8" />
            <path d="M12 4.5v4.7M18.5 8.2l-4.1 2.4M18.5 15.8l-4.1-2.4M12 19.5v-4.7M5.5 15.8l4.1-2.4M5.5 8.2l4.1 2.4" />
          </svg>
        );
      case 'deepseek':
        return (
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-[#3B82F6]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
            <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
          </svg>
        );
      default:
        return <Cpu className="w-4 h-4 shrink-0 text-[#00A877]" />;
    }
  };

  // Split model label into clean Primary + subtle Variant text (Antigravity style)
  const getModelDisplay = (model?: AiModelOption): { primary: string; variant: string } => {
    if (!model) return { primary: 'Select Model', variant: '' };
    const name = model.name.trim();

    if (model.id === 'internal') {
      return { primary: name, variant: 'Offline' };
    }
    if (model.id === 'gemini') {
      const cleaned = name.replace(/^Google\s+/i, '');
      const match = cleaned.match(/^(Gemini(?:\s+[\d.]+)?)\s+(.+)$/i);
      if (match) return { primary: match[1], variant: match[2] };
      return { primary: cleaned, variant: 'Flash' };
    }
    if (model.id === 'groq') {
      const parenMatch = name.match(/^([^(]+)\(([^)]+)\)/);
      if (parenMatch) return { primary: parenMatch[1].trim(), variant: parenMatch[2].trim() };
      return { primary: name, variant: model.badge?.includes('Qwen') ? model.badge : 'LPU' };
    }
    if (model.id === 'openai') {
      const cleaned = name.replace(/^OpenAI\s+/i, '');
      const match = cleaned.match(/^(GPT-[\w.]+)\s+(.+)$/i);
      if (match) return { primary: match[1], variant: match[2] };
      return { primary: cleaned, variant: '' };
    }
    if (model.id === 'claude') {
      const cleaned = name.replace(/^Anthropic\s+/i, '');
      const match = cleaned.match(/^(Claude(?:\s+[\d.]+)?)\s+(.+)$/i);
      if (match) return { primary: match[1], variant: match[2] };
      return { primary: cleaned, variant: '' };
    }
    if (model.id === 'deepseek') {
      const match = name.match(/^(DeepSeek[^\s]*)\s+(.+)$/i);
      if (match) return { primary: match[1], variant: match[2] };
      return { primary: name, variant: '' };
    }

    return { primary: name, variant: '' };
  };

  // Load contextual suggestions based on current route
  const loadSuggestions = useCallback(async () => {
    try {
      const res = await aiAssistantApi.getSuggestions(pathname);
      if (res?.suggestions?.length) {
        setContextSuggestions(res.suggestions);
      }
    } catch {
      // Fallback default suggestions
      setContextSuggestions([
        'Show today\'s scheduled arrivals',
        'Show dirty rooms needing turnaround',
        'Check inventory items low on stock',
        'What is our channel sync health?',
      ]);
    }
  }, [pathname]);

  // Load previous conversations
  const loadConversations = async () => {
    try {
      const res = await aiAssistantApi.getConversations();
      if (Array.isArray(res)) {
        setConversationsList(res);
      }
    } catch {
      // Ignore
    }
  };

  // Speech Recognition (Web Speech API)
  const startRecording = () => {
    if (typeof window === 'undefined') return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.');
      return;
    }

    try {
      stopSpeaking();
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = preferredLanguage === 'SI' ? 'si-LK' : 'en-US';

      recognition.onstart = () => {
        setIsRecording(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          transcript += event.results[i][0].transcript;
        }
        setInterimTranscript(transcript);
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition error:', event.error);
        setIsRecording(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsRecording(false);
        if (interimTranscript.trim()) {
          setInputText(interimTranscript.trim());
          setInterimTranscript('');
          // Auto submit dictated speech
          handleSendMessage(interimTranscript.trim(), 'voice');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Failed to start speech recognition:', err);
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsRecording(false);
  };

  // Text to Speech (TTS)
  const speakText = (text: string, lang = 'EN') => {
    if (!ttsEnabled || typeof window === 'undefined' || !window.speechSynthesis) return;

    try {
      window.speechSynthesis.cancel();

      // Clean text of markdown formatting for speech
      const cleanText = text
        .replace(/\|[^\n]+\|/g, '') // remove markdown tables
        .replace(/[*#`_~>\[\]\(\)]/g, '') // remove symbols
        .replace(/\n\s*\n/g, '. ')
        .slice(0, 350); // speak summary of first ~350 chars

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = lang === 'SI' ? 'si-LK' : 'en-US';
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      synthRef.current = window.speechSynthesis;
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('TTS playback error:', err);
      setIsSpeaking(false);
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  // Send message
  const handleSendMessage = async (textToSend?: string, modality: 'text' | 'voice' = 'text') => {
    const messageContent = (textToSend !== undefined ? textToSend : inputText).trim();
    if (!messageContent || isLoading) return;

    stopSpeaking();
    setInputText('');
    setInterimTranscript('');

    const tempUserMessage: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: messageContent,
      inputModality: modality,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, tempUserMessage]);
    setIsLoading(true);

    try {
      const response: any = await aiAssistantApi.sendMessage({
        message: messageContent,
        conversationId: activeConversationId || undefined,
        inputModality: modality,
        currentPage: pathname,
        provider: selectedModelId,
        model: availableModels.find((m) => m.id === selectedModelId)?.modelId,
      });

      if (response) {
        if (!activeConversationId && response.conversationId) {
          setActiveConversationId(response.conversationId);
          loadConversations();
        }

        const assistantMsg: Message = {
          id: response.messageId || `asst-${Date.now()}`,
          role: 'assistant',
          content: response.content,
          detectedLanguage: response.detectedLanguage,
          providerUsed: response.providerUsed,
          modelUsed: response.modelUsed,
          suggestedFollowUps: response.suggestedFollowUps,
          pendingAction: response.pendingAction,
          toolResult: response.toolResult,
          createdAt: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);

        // Speak aloud if enabled
        if (ttsEnabled && response.content) {
          speakText(response.content, response.detectedLanguage);
        }
      }
    } catch (err: any) {
      console.error('Error sending message:', err);
      const errorMsg: Message = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: `⚠️ **Connection Error**: ${err?.message || 'Unable to communicate with Hotel Operations Engine. Please check your network or try again.'}`,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  // Confirm or Reject Action
  const handleConfirmAction = async (confirmationId: string, decision: 'CONFIRM' | 'REJECT') => {
    setActionLoadingId(confirmationId);
    try {
      const res: any = await aiAssistantApi.confirmAction(confirmationId, decision);

      // Update message state
      setMessages((prev) =>
        prev.map((msg) => {
          if (msg.pendingAction?.confirmationId === confirmationId) {
            return {
              ...msg,
              pendingAction: {
                ...msg.pendingAction,
                status: decision === 'CONFIRM' ? 'EXECUTED' : 'REJECTED',
              },
            };
          }
          return msg;
        })
      );

      // Add assistant feedback message
      const feedbackText =
        decision === 'CONFIRM'
          ? `✅ **Action Executed Successfully**\n${res?.message || 'The operation was processed and updated in the system.'}`
          : `❌ **Action Cancelled**\nThe proposed change was cancelled by user request.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `feedback-${Date.now()}`,
          role: 'assistant',
          content: feedbackText,
          createdAt: new Date().toISOString(),
        },
      ]);

      if (ttsEnabled) {
        speakText(feedbackText);
      }
    } catch (err: any) {
      alert(`Action error: ${err?.message || 'Failed to execute action'}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Start new conversation
  const handleNewConversation = () => {
    stopSpeaking();
    setActiveConversationId(null);
    setMessages([]);
    setShowHistoryDropdown(false);
    setTimeout(() => inputRef.current?.focus(), 150);
  };

  // Load conversation history
  const handleSelectConversation = async (convId: string) => {
    setActiveConversationId(convId);
    setShowHistoryDropdown(false);
    setIsLoading(true);
    try {
      const msgs = await aiAssistantApi.getMessages(convId);
      if (Array.isArray(msgs)) {
        setMessages(
          msgs.map((m: any) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            detectedLanguage: m.language,
            providerUsed:
              m.providerId === 'gemini'
                ? 'Google Gemini'
                : m.providerId === 'groq'
                ? 'Groq Cloud'
                : m.providerId === 'internal'
                ? 'Hotel Ops Engine'
                : m.providerId || undefined,
            modelUsed: m.modelId || undefined,
            createdAt: m.createdAt,
            pendingAction: m.actionConfirmation
              ? {
                  confirmationId: m.actionConfirmation.id,
                  actionType: m.actionConfirmation.actionType,
                  previewSummary: m.actionConfirmation.previewSummary,
                  parameters: m.actionConfirmation.parameters,
                  expiresAt: m.actionConfirmation.expiresAt,
                  confirmButtonText: 'Confirm & Execute',
                  cancelButtonText: 'Cancel',
                  status: m.actionConfirmation.status,
                }
              : undefined,
          }))
        );
      }
    } catch (err) {
      console.error('Failed to load conversation messages:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Render markdown-like simple formatting (bold, tables, lists, alerts)
  const renderFormattedContent = (content: string) => {
    const lines = content.split('\n');
    const elements: React.ReactNode[] = [];
    let tableBuffer: string[] = [];

    const flushTable = () => {
      if (tableBuffer.length > 0) {
        const rows = tableBuffer.map((line) =>
          line
            .split('|')
            .map((c) => c.trim())
            .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1)
        );

        if (rows.length >= 2) {
          const headers = rows[0];
          const dataRows = rows.slice(2); // Skip separator row

          elements.push(
            <div key={`table-${elements.length}`} className="my-2.5 overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-[#F8FAFC] text-[#475569] font-bold border-b border-[#E2E8F0]">
                  <tr>
                    {headers.map((h, i) => (
                      <th key={i} className="px-2.5 py-1.5 whitespace-nowrap">
                        {h.replace(/\*\*/g, '')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {dataRows.map((r, ri) => (
                    <tr key={ri} className="hover:bg-[#F8FAFC]/70">
                      {r.map((cell, ci) => (
                        <td key={ci} className="px-2.5 py-1.5 whitespace-nowrap text-[#1E293B]">
                          {cell.replace(/\*\*/g, '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        tableBuffer = [];
      }
    };

    lines.forEach((line, idx) => {
      if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
        tableBuffer.push(line.trim());
      } else {
        flushTable();

        if (line.startsWith('### ')) {
          elements.push(
            <h4 key={idx} className="text-xs font-bold text-[#0F172A] mt-2 mb-1 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00C48C]"></span>
              {line.replace('### ', '')}
            </h4>
          );
        } else if (line.startsWith('> ⚠️ ') || line.startsWith('> ')) {
          elements.push(
            <div
              key={idx}
              className="my-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>{line.replace(/^>\s*(⚠️\s*)?/, '')}</span>
            </div>
          );
        } else if (line.startsWith('- ') || line.startsWith('• ')) {
          elements.push(
            <li key={idx} className="ml-3 list-disc text-xs text-[#334155] leading-relaxed my-0.5">
              {formatInlineText(line.replace(/^[-•]\s*/, ''))}
            </li>
          );
        } else if (line.trim()) {
          elements.push(
            <p key={idx} className="text-xs text-[#334155] leading-relaxed my-1">
              {formatInlineText(line)}
            </p>
          );
        }
      }
    });

    flushTable();
    return elements;
  };

  // Helper for **bold** and `code` inline formatting
  const formatInlineText = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold text-[#0F172A]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={i} className="px-1 py-0.5 rounded bg-[#F1F5F9] font-mono text-[11px] text-[#0F172A]">
            {part.slice(1, -1)}
          </code>
        );
      }
      return part;
    });
  };

  if (mounted && (!isModuleEnabled || !canViewAi)) {
    return null;
  }

  return (
    <>
      {/* 1. FLOATING ACTION TRIGGER WIDGET */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2">
        <button
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Toggle Deca AI"
          className={`relative group w-14 h-14 rounded-2xl shadow-xl transition-all duration-300 flex items-center justify-center ${
            isOpen
              ? 'bg-[#0F172A] text-white rotate-90 scale-95 shadow-[#0F172A]/20'
              : 'p-0.5 bg-gradient-to-tr from-[#00C48C] via-[#00A877] to-[#10B981] hover:scale-105 shadow-[#00C48C]/30 hover:shadow-2xl'
          }`}
        >
          {isOpen ? (
            <X className="w-6 h-6" />
          ) : (
            <>
              <div className="w-full h-full rounded-[14px] overflow-hidden bg-[#ECFDF5]">
                <img
                  src="/deca-ai-avatar.jpg"
                  alt="Deca AI"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              {/* Pulsing ring indicator */}
              <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-white border-2 border-[#00C48C]"></span>
              </span>
            </>
          )}
        </button>
      </div>

      {/* 2. SLIDE-OVER ASSISTANT DRAWER */}
      <div
        className={`fixed inset-y-0 right-0 z-50 w-full sm:w-[480px] lg:w-[520px] bg-white shadow-2xl border-l border-[#E2E8F0] flex flex-col transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* DRAWER HEADER */}
        <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between border-b border-[#1E293B]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#00C48C]/50 bg-[#ECFDF5] shadow-md shadow-[#00C48C]/20 shrink-0">
              <img
                src="/deca-ai-avatar.jpg"
                alt="Deca AI"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight">Deca AI</h3>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#00C48C]/20 text-[#00C48C] border border-[#00C48C]/30">
                  Live
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {property?.name || 'Grand Horizon Hotel'} • Multilingual Ops
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* New Conversation Button */}
            <button
              onClick={handleNewConversation}
              title="New Chat Session"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Conversation History Dropdown Toggle */}
            <div className="relative">
              <button
                onClick={() => setShowHistoryDropdown((prev) => !prev)}
                title="Recent Sessions"
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] transition-colors"
              >
                <History className="w-4 h-4" />
              </button>

              {showHistoryDropdown && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-[#E2E8F0] text-[#0F172A] py-2 z-50">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-[#64748B] uppercase tracking-wider border-b border-[#F1F5F9]">
                    Recent Conversations
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {conversationsList.length === 0 ? (
                      <p className="px-3 py-3 text-xs text-[#94A3B8] text-center">No past sessions</p>
                    ) : (
                      conversationsList.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => handleSelectConversation(c.id)}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-[#F8FAFC] truncate transition-colors flex items-center justify-between ${
                            c.id === activeConversationId ? 'bg-emerald-50 text-[#00A877] font-semibold' : ''
                          }`}
                        >
                          <span className="truncate">{c.title || 'Session'}</span>
                          <span className="text-[10px] text-[#94A3B8]">
                            {new Date(c.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Voice Audio Read-Aloud Toggle */}
            <button
              onClick={() => {
                if (isSpeaking) stopSpeaking();
                setTtsEnabled((prev) => !prev);
              }}
              title={ttsEnabled ? 'Mute Voice Responses' : 'Enable Voice Responses'}
              className={`p-1.5 rounded-lg transition-colors ${
                ttsEnabled ? 'text-[#00C48C] hover:bg-[#1E293B]' : 'text-[#64748B] hover:text-white hover:bg-[#1E293B]'
              }`}
            >
              {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Close Button */}
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] transition-colors ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SUBHEADER: AI Model & Language Selector */}
        {(() => {
          const activeModel = availableModels.find((m) => m.id === selectedModelId);
          const activeDisplay = getModelDisplay(activeModel);
          const previewModel =
            availableModels.find((m) => m.id === hoveredModelId) || activeModel;

          return (
            <div className="px-4 py-2 bg-white border-b border-[#F1F5F9] flex items-center justify-between gap-2 text-xs">
              {/* 1. Minimalist Light-Mode Model Selector (Antigravity-inspired) */}
              <div ref={modelDropdownRef} className="relative flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowModelDropdown((prev) => !prev);
                    setHoveredModelId(null);
                  }}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[13px] transition-colors max-w-full ${
                    showModelDropdown
                      ? 'bg-[#F1F5F9] text-[#0F172A]'
                      : 'hover:bg-[#F1F5F9]/85 text-[#0F172A]'
                  }`}
                  title={
                    canSelectModel && canSelectModelPerm
                      ? 'Switch AI Model'
                      : 'View active AI model (role restricted from switching)'
                  }
                >
                  {renderProviderIcon(activeModel?.id || selectedModelId, 'trigger')}
                  <span className="font-medium text-[#0F172A] truncate">
                    {activeDisplay.primary}
                  </span>
                  {activeDisplay.variant && (
                    <span className="font-normal text-[#94A3B8] shrink-0">
                      {activeDisplay.variant}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#94A3B8] shrink-0 transition-transform duration-150 ${
                      showModelDropdown ? 'rotate-180 text-[#475569]' : ''
                    }`}
                  />
                </button>

                {/* Light-Mode Popover Menu */}
                {showModelDropdown && (
                  <div
                    onMouseLeave={() => setHoveredModelId(null)}
                    className="absolute left-0 top-full mt-2 w-[332px] sm:w-[360px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-[0_14px_40px_-8px_rgba(15,23,42,0.16),0_0_0_1px_rgba(15,23,42,0.07)] py-1.5 z-50"
                  >
                    {/* Header */}
                    <div className="px-3.5 py-1.5 flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#64748B]">Model</span>
                      <button
                        type="button"
                        onClick={() => loadAvailableModels(true)}
                        title="Refresh available models"
                        className="p-1 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
                      >
                        <RotateCw
                          className={`w-3.5 h-3.5 ${isRefreshingModels ? 'animate-spin text-[#00A877]' : ''}`}
                        />
                      </button>
                    </div>

                    {/* Model Rows */}
                    <div className="px-1.5 space-y-0.5 max-h-72 overflow-y-auto">
                      {availableModels.map((model) => {
                        const isComingSoon = model.status === 'COMING_SOON';
                        const roleCanSwitch = canSelectModel && canSelectModelPerm;
                        const isSelectable =
                          !isComingSoon &&
                          model.isSelectable !== false &&
                          (roleCanSwitch || model.isDefault || selectedModelId === model.id);
                        const isSelected = selectedModelId === model.id;
                        const display = getModelDisplay(model);

                        return (
                          <button
                            key={model.id}
                            type="button"
                            disabled={!isSelectable}
                            onMouseEnter={() => setHoveredModelId(model.id)}
                            onClick={() => {
                              if (!isSelectable) return;
                              userPickedModelRef.current = true;
                              setSelectedModelId(model.id);
                              setShowModelDropdown(false);
                            }}
                            title={model.restrictionReason || model.description}
                            className={`group w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                              !isSelectable
                                ? 'opacity-50 cursor-not-allowed'
                                : isSelected
                                ? 'bg-[#F1F5F9]/90 text-[#0F172A]'
                                : 'hover:bg-[#F8FAFC] text-[#0F172A]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {renderProviderIcon(model.id)}
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[13px] font-medium text-[#0F172A] truncate">
                                  {display.primary}
                                </span>
                                {display.variant && (
                                  <span className="text-[12.5px] font-normal text-[#94A3B8] truncate">
                                    {display.variant}
                                  </span>
                                )}
                              </div>

                              {/* Subtle pill + info indicator */}
                              {model.isDefault && isSelectable ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] text-[10px] font-medium shrink-0">
                                  Default
                                  <Info className="w-2.5 h-2.5 text-[#10B981]" />
                                </span>
                              ) : isComingSoon ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] text-[10px] font-medium shrink-0">
                                  Soon
                                  <Info className="w-2.5 h-2.5 text-[#94A3B8]" />
                                </span>
                              ) : !isSelectable ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] text-[10px] font-medium shrink-0">
                                  Locked
                                  <Info className="w-2.5 h-2.5 text-[#94A3B8]" />
                                </span>
                              ) : (
                                <Info className="w-3 h-3 text-[#CBD5E1] group-hover:text-[#94A3B8] shrink-0 transition-colors" />
                              )}
                            </div>

                            {/* Right check or chevron */}
                            {isSelected ? (
                              <Check className="w-4 h-4 text-[#0F172A] shrink-0" />
                            ) : isSelectable ? (
                              <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] group-hover:text-[#64748B] shrink-0 transition-colors" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {/* Clean Light-Mode Footer Preview */}
                    {previewModel && (
                      <div className="mt-1.5 pt-2.5 pb-1.5 px-3.5 border-t border-[#F1F5F9] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-[#0F172A] truncate">
                            {previewModel.providerName || 'Deca AI Engine'}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {previewModel.restrictionReason || previewModel.description}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] shrink-0">
                          {previewModel.status === 'COMING_SOON'
                            ? 'Coming Soon'
                            : previewModel.id === 'internal'
                            ? 'Offline'
                            : 'Ready'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Compact Language Selector & Voice Speaking Indicator */}
              <div className="flex items-center gap-2 shrink-0">
                <div
                  className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5"
                  title="Voice & response language preference"
                >
                  {(['AUTO', 'EN', 'SI'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setPreferredLanguage(lang)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all ${
                        preferredLanguage === lang
                          ? 'bg-white text-[#0F172A] shadow-2xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {lang === 'AUTO' ? 'Auto' : lang === 'EN' ? 'EN' : 'සිං'}
                    </button>
                  ))}
                </div>

                {isSpeaking && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#00C48C] font-semibold animate-pulse shrink-0">
                    <span className="w-2 h-2 rounded-full bg-[#00C48C]"></span>
                    <button
                      onClick={stopSpeaking}
                      className="p-1 rounded bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A]"
                      title="Stop speaking"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* CHAT MESSAGES STREAM */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-gradient-to-b from-white to-[#F8FAFC]/50">
          {messages.length === 0 ? (
            /* WELCOME & QUICK SUGGESTIONS VIEW */
            <div className="h-full flex flex-col justify-center items-center text-center px-4 py-8">
              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-emerald-50 border-2 border-[#00C48C]/30 mb-4 shadow-md">
                <img
                  src="/deca-ai-avatar.jpg"
                  alt="Deca AI"
                  className="w-full h-full object-cover"
                />
              </div>
              <h4 className="text-base font-bold text-[#0F172A] mb-1">
                Deca AI
              </h4>
              <p className="text-xs text-[#64748B] max-w-sm mb-6 leading-relaxed">
                Ask questions about guests, reservations, dirty rooms, low stock, bar inventory, or channel bookings in <strong>English</strong> or <strong>සිංහල / Singlish</strong>.
              </p>

              {/* Contextual Suggestion Pills */}
              <div className="w-full space-y-2 text-left">
                <span className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-wider block px-1">
                  Contextual Suggestions for this page:
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {contextSuggestions.map((suggestion, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(suggestion, 'text')}
                      className="group w-full p-2.5 rounded-xl border border-[#E2E8F0] bg-white hover:border-[#00C48C] hover:bg-emerald-50/50 text-left transition-all flex items-center justify-between text-xs font-medium text-[#334155]"
                    >
                      <span className="truncate">{suggestion}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#00C48C] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* CONVERSATION HISTORY STREAM */
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} animate-fade-in`}
              >
                {/* ROLE BADGE / SENDER INFO */}
                <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-[#94A3B8]">
                  {msg.role === 'assistant' ? (
                    <>
                      <img
                        src="/deca-ai-avatar.jpg"
                        alt="Deca AI"
                        className="w-4 h-4 rounded-full object-cover border border-[#00C48C]/40"
                      />
                      <span className="font-semibold text-[#475569]">Deca AI</span>
                      {msg.providerUsed && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-[9px] font-semibold text-emerald-700 border border-emerald-200">
                          {msg.providerUsed}
                        </span>
                      )}
                      {msg.detectedLanguage && (
                        <span className="px-1 py-0.2 rounded bg-[#F1F5F9] font-mono text-[9px] text-[#64748B]">
                          {msg.detectedLanguage}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span>You</span>
                      {msg.inputModality === 'voice' && (
                        <Mic className="w-2.5 h-2.5 text-[#00C48C]" />
                      )}
                    </>
                  )}
                </div>

                {/* MESSAGE BUBBLE */}
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs shadow-sm ${
                    msg.role === 'user'
                      ? 'bg-[#0F172A] text-white rounded-tr-none'
                      : 'bg-white border border-[#E2E8F0] text-[#1E293B] rounded-tl-none'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <div>{renderFormattedContent(msg.content)}</div>
                  )}

                  {/* 2-STEP CONFIRMATION CARD FOR WRITE OPERATIONS */}
                  {msg.pendingAction && (
                    <div className="mt-3 p-3.5 rounded-xl border border-amber-300 bg-amber-50/70 text-[#0F172A]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-200 text-amber-900">
                          <ShieldCheck className="w-3 h-3" />
                          Confirmation Required
                        </span>
                        <span className="text-[10px] text-amber-800 flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3" />
                          5 min window
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-[#0F172A] mb-1.5">
                        {msg.pendingAction.previewSummary}
                      </p>

                      {/* Display parameters if available */}
                      {msg.pendingAction.parameters && (
                        <div className="my-2 p-2 rounded-lg bg-white/80 border border-amber-200 text-[11px] font-mono space-y-0.5">
                          {Object.entries(msg.pendingAction.parameters).map(([k, v]) => (
                            <div key={k} className="flex justify-between">
                              <span className="text-[#64748B]">{k}:</span>
                              <span className="font-semibold text-[#0F172A]">{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Action status or interactive buttons */}
                      {msg.pendingAction.status === 'EXECUTED' ? (
                        <div className="mt-2.5 py-1.5 px-3 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Action executed successfully
                        </div>
                      ) : msg.pendingAction.status === 'REJECTED' ? (
                        <div className="mt-2.5 py-1.5 px-3 rounded-lg bg-rose-100 text-rose-800 text-[11px] font-bold flex items-center gap-1.5">
                          <X className="w-3.5 h-3.5 text-rose-600" />
                          Action cancelled by user
                        </div>
                      ) : (
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            onClick={() =>
                              handleConfirmAction(msg.pendingAction!.confirmationId, 'CONFIRM')
                            }
                            disabled={actionLoadingId === msg.pendingAction.confirmationId}
                            className="flex-1 py-2 px-3 rounded-lg bg-[#00C48C] hover:bg-[#00A877] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            {actionLoadingId === msg.pendingAction.confirmationId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            {msg.pendingAction.confirmButtonText || 'Confirm & Execute'}
                          </button>

                          <button
                            onClick={() =>
                              handleConfirmAction(msg.pendingAction!.confirmationId, 'REJECT')
                            }
                            disabled={actionLoadingId === msg.pendingAction.confirmationId}
                            className="py-2 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-bold text-[#475569] transition-all disabled:opacity-50"
                          >
                            {msg.pendingAction.cancelButtonText || 'Cancel'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Play audio button for assistant responses */}
                  {msg.role === 'assistant' && (
                    <div className="mt-2 pt-1 border-t border-[#F1F5F9] flex items-center justify-between text-[10px] text-[#94A3B8]">
                      <span>
                        {msg.providerUsed
                          ? `${msg.providerUsed}${msg.modelUsed ? ` • ${msg.modelUsed}` : ''}`
                          : 'Hotel Ops Engine'}
                      </span>
                      <button
                        onClick={() => speakText(msg.content, msg.detectedLanguage)}
                        title="Replay Voice"
                        className="p-1 rounded hover:bg-[#F1F5F9] text-[#64748B] hover:text-[#00C48C] transition-colors"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Suggested follow-up prompt chips */}
                {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-w-[90%]">
                    {msg.suggestedFollowUps.map((prompt, pIdx) => (
                      <button
                        key={pIdx}
                        onClick={() => handleSendMessage(prompt, 'text')}
                        className="px-2.5 py-1 rounded-full bg-white border border-[#E2E8F0] hover:border-[#00C48C] text-[11px] font-medium text-[#475569] hover:text-[#00A877] shadow-sm transition-all"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {/* LOADING / TYPING INDICATOR */}
          {isLoading && (
            <div className="flex items-center gap-2 p-3 rounded-2xl bg-white border border-[#E2E8F0] w-32 text-[#64748B] animate-pulse">
              <img
                src="/deca-ai-avatar.jpg"
                alt="Deca AI"
                className="w-4 h-4 rounded-full object-cover"
              />
              <span className="text-[11px] font-medium">Thinking...</span>
            </div>
          )}

          {/* INTERIM RECORDING TEXT PREVIEW */}
          {isRecording && interimTranscript && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 italic animate-pulse">
              Dictating: &quot;{interimTranscript}&quot;
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* ACTIVE VOICE RECORDING BANNER */}
        {isRecording && (
          <div className="px-5 py-2 bg-gradient-to-r from-emerald-500 to-teal-600 text-white flex items-center justify-between text-xs shadow-inner animate-pulse">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping"></span>
              <span className="font-semibold">Listening to speech...</span>
            </div>
            <button
              onClick={stopRecording}
              className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold"
            >
              Finish & Send
            </button>
          </div>
        )}

        {/* CHAT INPUT AREA */}
        <div className="p-4 bg-white border-t border-[#E2E8F0]">
          <div className="relative flex items-end gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-2 focus-within:border-[#00C48C] focus-within:bg-white transition-all">
            {/* Auto-resizing textarea */}
            <textarea
              ref={inputRef}
              rows={2}
              value={inputText}
              disabled={!canChat}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (canChat) handleSendMessage();
                }
              }}
              placeholder={
                !canChat
                  ? 'Your staff role does not have permission to execute AI chat messages.'
                  : "Ask anything or dictation (e.g. 'Show today arrivals' / 'Ada bookings keeyakda?')..."
              }
              className="flex-1 bg-transparent resize-none border-0 p-1 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
            />

            <div className="flex items-center gap-1.5 pb-0.5">
              {/* Push-to-Talk / Dictation Button */}
              <button
                type="button"
                disabled={!canUseVoice || !canChat}
                onClick={isRecording ? stopRecording : startRecording}
                title={
                  !canUseVoice
                    ? 'Staff role restricted from using voice assistant'
                    : isRecording
                    ? 'Stop Recording'
                    : 'Start Voice Dictation'
                }
                className={`p-2 rounded-xl transition-all ${
                  !canUseVoice || !canChat
                    ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400'
                    : isRecording
                    ? 'bg-rose-500 text-white animate-bounce'
                    : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#00C48C] hover:border-[#00C48C]'
                }`}
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {/* Send Button */}
              <button
                type="button"
                onClick={() => handleSendMessage()}
                disabled={!inputText.trim() || isLoading || !canChat}
                className="p-2 rounded-xl bg-[#00C48C] hover:bg-[#00A877] text-white transition-all disabled:opacity-40 disabled:hover:bg-[#00C48C] shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] text-[#94A3B8] px-1">
            <span>Press <strong>Enter</strong> to send • <strong>Shift+Enter</strong> for newline</span>
            <span>Active Model: <strong className="text-[#0F172A]">{availableModels.find((m) => m.id === selectedModelId)?.name || 'AI Engine'}</strong></span>
          </div>
        </div>
      </div>
    </>
  );
}
