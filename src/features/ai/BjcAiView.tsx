import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Key,
  Copy,
  Check,
  Info,
  Trash2,
  BookOpen,
  Heart,
  Shield,
  X,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Mic,
  MicOff,
  Paperclip,
} from 'lucide-react';
import { BjcAiService, BjcAiMessage } from '../../services/bjcAiService';
import { UserProfile } from '../../types';

interface BjcAiViewProps {
  onNavigate?: (tab: string) => void;
  currentUser?: UserProfile;
}

const QUICK_PROMPTS = [
  {
    icon: BookOpen,
    label: 'Explain 2 Corinthians 3:18',
    prompt:
      'Explain the deeper biblical meaning of 2 Corinthians 3:18 and what it means to behold the glory of the Lord with an unveiled face.',
  },
  {
    icon: Heart,
    label: 'Prayer for Peace & Trust',
    prompt:
      "Can you pray with me? I am experiencing worry and uncertainty, and I need God's peace and strength to trust Jesus completely.",
  },
  {
    icon: Shield,
    label: 'Church Ministries & Vision',
    prompt:
      'What are the 3 official ministries of Beholding Jesus Church, and what is our church vision and Sunday schedule?',
  },
  {
    icon: Sparkles,
    label: 'Devotion on Grace & Faith',
    prompt:
      "Share an encouraging 2-minute daily devotional reflection on God's unmerited grace through faith in Jesus Christ (Ephesians 2:8-10).",
  },
];

export const BjcAiView: React.FC<BjcAiViewProps> = ({ onNavigate }) => {
  const [messages, setMessages] = useState<BjcAiMessage[]>(() => BjcAiService.getHistory());
  const [inputText, setInputText] = useState('');
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [attachedFileContext, setAttachedFileContext] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [lastInteractionId, setLastInteractionId] = useState<string | undefined>(undefined);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micHint, setMicHint] = useState<string | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  // API Key Settings Modal
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => BjcAiService.getApiKey());
  const [hasApiKey, setHasApiKey] = useState(() => BjcAiService.hasApiKey());
  const [keySavedFeedback, setKeySavedFeedback] = useState(false);

  // Mobile Visual Viewport binding so fixed header & bottom composer respond cleanly to soft keyboard
  const [mobileViewportStyle, setMobileViewportStyle] = useState<React.CSSProperties>({});

  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const speechRecRef = useRef<any>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const justSentRef = useRef<boolean>(false);

  // Sync mobile visualViewport height + offsetTop when virtual keyboard opens/closes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateViewport = () => {
      const isMobile = window.innerWidth < 768;
      if (!isMobile) {
        setMobileViewportStyle({});
        return;
      }
      const vv = window.visualViewport;
      if (vv) {
        setMobileViewportStyle({
          position: 'fixed',
          top: `${vv.offsetTop}px`,
          left: `${vv.offsetLeft}px`,
          width: `${vv.width}px`,
          height: `${vv.height}px`,
        });
      } else {
        setMobileViewportStyle({
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100dvh',
        });
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);

    return () => {
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Scroll tracking: only auto-scroll if user is near bottom or just submitted a message
  const handleMessagesScroll = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollToBottom(!nearBottom && el.scrollHeight > el.clientHeight + 80);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setShowScrollToBottom(false);
  }, []);

  useEffect(() => {
    if (justSentRef.current || isNearBottomRef.current) {
      justSentRef.current = false;
      requestAnimationFrame(() => scrollToBottom('smooth'));
    }
  }, [messages, isLoading, scrollToBottom]);

  // Keep API key and cross-widget history synchronized
  useEffect(() => {
    const handleKeyChange = () => {
      setHasApiKey(BjcAiService.hasApiKey());
      setApiKeyInput(BjcAiService.getApiKey());
    };
    const handleHistorySync = () => {
      setMessages(BjcAiService.getHistory());
    };
    window.addEventListener('bjc_gemini_key_change', handleKeyChange);
    window.addEventListener('storage', handleHistorySync);
    return () => {
      window.removeEventListener('bjc_gemini_key_change', handleKeyChange);
      window.removeEventListener('storage', handleHistorySync);
    };
  }, []);

  // Auto-resize composer textarea cleanly up to max height
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(128, Math.max(26, ta.scrollHeight))}px`;
  }, [inputText]);

  const handleSendMessage = async (textToSend?: string) => {
    const rawText = (textToSend !== undefined ? textToSend : inputText).trim();
    const combinedPrompt = attachedFileContext
      ? (rawText ? `${rawText}\n\n[Attached File: ${attachedFileName}]\n${attachedFileContext}` : `[Attached File: ${attachedFileName}]\n${attachedFileContext}`)
      : rawText;

    if (!combinedPrompt || isLoading) return;

    const displayContent = attachedFileName
      ? (rawText ? `${rawText}\n📎 ${attachedFileName}` : `📎 ${attachedFileName}`)
      : rawText;

    const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsgId = `usr-${Date.now()}`;

    const newMsg: BjcAiMessage = {
      id: userMsgId,
      sender: 'user',
      content: displayContent,
      timestamp: timeString,
    };

    const updated = [...messages, newMsg];
    justSentRef.current = true;
    setMessages(updated);
    BjcAiService.saveHistory(updated);
    setInputText('');
    setAttachedFileName(null);
    setAttachedFileContext(null);
    setIsAttachMenuOpen(false);
    setIsLoading(true);

    try {
      const response = await BjcAiService.sendMessage(combinedPrompt, lastInteractionId);

      const assistantMsg: BjcAiMessage = {
        id: `ai-${Date.now()}`,
        sender: 'assistant',
        content: response.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        interactionId: response.interactionId,
      };

      if (response.interactionId) {
        setLastInteractionId(response.interactionId);
      }

      const finalMessages = [...updated, assistantMsg];
      setMessages(finalMessages);
      BjcAiService.saveHistory(finalMessages);
    } catch (e: any) {
      console.error('BJC AI error:', e);
      const errorMsg: BjcAiMessage = {
        id: `ai-err-${Date.now()}`,
        sender: 'assistant',
        content:
          'I encountered an unexpected issue while generating a response. Please check your API key or try again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearHistory = () => {
    if (confirm('Start a fresh BJC AI conversation? Your current chat history will be cleared.')) {
      BjcAiService.clearHistory();
      setMessages(BjcAiService.getHistory());
      setLastInteractionId(undefined);
      isNearBottomRef.current = true;
    }
  };

  const handleCopyMessage = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    BjcAiService.setApiKey(apiKeyInput.trim());
    setKeySavedFeedback(true);
    setTimeout(() => {
      setKeySavedFeedback(false);
      setIsKeyModalOpen(false);
    }, 1200);
  };

  const handleFileAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachedFileName(file.name);
    if (file.type.startsWith('text/') || /\.(txt|md|csv|json)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result.slice(0, 4000) : '';
        setAttachedFileContext(text);
      };
      reader.readAsText(file);
    } else {
      setAttachedFileContext(`User attached file "${file.name}" (${Math.max(1, Math.round(file.size / 1024))} KB).`);
    }
    e.target.value = '';
    setIsAttachMenuOpen(false);
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    if (isListening && speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicHint('Voice dictation is not supported on this browser.');
      setTimeout(() => setMicHint(null), 3000);
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (evt: any) => {
        const transcript = evt?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      speechRecRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  // Inline markdown parser: bold, italic, inline code, links
  const renderInlineMarkdown = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-slate-950 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return (
          <em key={idx} className="italic text-slate-700 dark:text-stone-300">
            {part.slice(1, -1)}
          </em>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded-md bg-stone-200/80 dark:bg-[#1E1E24] text-slate-900 dark:text-stone-100 font-mono text-[15px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return part;
    });
  };

  // Clean ChatGPT-style sans-serif markdown renderer (paragraphs, headings, bullets, numbers, tables, code, blockquotes)
  const formatMarkdown = (content: string) => {
    const blocks: string[] = [];
    const lines = content.split('\n');
    let buffer: string[] = [];
    let inCodeFence = false;

    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        if (inCodeFence) {
          buffer.push(line);
          blocks.push(buffer.join('\n'));
          buffer = [];
          inCodeFence = false;
        } else {
          if (buffer.length > 0) {
            blocks.push(buffer.join('\n'));
            buffer = [];
          }
          buffer.push(line);
          inCodeFence = true;
        }
        continue;
      }

      if (inCodeFence) {
        buffer.push(line);
        continue;
      }

      if (line.trim() === '') {
        if (buffer.length > 0) {
          blocks.push(buffer.join('\n'));
          buffer = [];
        }
      } else {
        buffer.push(line);
      }
    }
    if (buffer.length > 0) blocks.push(buffer.join('\n'));

    return blocks.map((block, bIdx) => {
      const trimmed = block.trim();

      // Code block
      if (trimmed.startsWith('```')) {
        const fenceLines = trimmed.split('\n');
        const lang = fenceLines[0].replace(/^```/, '').trim();
        const codeBody = fenceLines.slice(1, fenceLines[fenceLines.length - 1].startsWith('```') ? -1 : undefined).join('\n');
        return (
          <div key={bIdx} className="my-3.5 rounded-2xl overflow-hidden border border-stone-200 dark:border-white/10 bg-stone-900 text-stone-100">
            {lang && (
              <div className="px-4 py-1.5 text-[12px] font-mono uppercase tracking-wider text-stone-400 bg-black/40 border-b border-white/10">
                {lang}
              </div>
            )}
            <pre className="p-4 overflow-x-auto text-[14px] leading-[1.55] font-mono">
              <code>{codeBody}</code>
            </pre>
          </div>
        );
      }

      // Markdown table
      const tableLines = trimmed.split('\n');
      if (
        tableLines.length >= 2 &&
        tableLines[0].includes('|') &&
        /^\|?\s*:?-{2,}/.test(tableLines[1].trim())
      ) {
        const parseRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(tableLines[0]);
        const rows = tableLines.slice(2).map(parseRow);
        return (
          <div key={bIdx} className="my-4 overflow-x-auto rounded-xl border border-stone-200 dark:border-white/10">
            <table className="w-full text-left border-collapse text-[16px] leading-[1.45]">
              <thead>
                <tr className="border-b border-stone-200 dark:border-white/12 bg-stone-100/70 dark:bg-white/[0.04]">
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-3.5 py-2.5 font-semibold text-slate-900 dark:text-stone-300">
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/80 dark:divide-white/[0.08]">
                {rows.map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2.5 text-slate-800 dark:text-stone-100 align-top">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        const quoteText = trimmed.replace(/^>\s*/gm, '');
        return (
          <blockquote
            key={bIdx}
            className="my-3.5 pl-4 border-l-3 border-[#C5A46D] text-slate-800 dark:text-stone-200 bg-stone-100/70 dark:bg-white/[0.04] py-2.5 pr-3.5 rounded-r-xl text-[17px] sm:text-[16px] leading-[1.55]"
          >
            {renderInlineMarkdown(quoteText)}
          </blockquote>
        );
      }

      // Headings (clean sans-serif)
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const sizeClass =
          level === 1
            ? 'text-[22px] sm:text-[21px]'
            : level === 2
            ? 'text-[20px] sm:text-[19px]'
            : 'text-[19px] sm:text-[18px]';
        return (
          <h4
            key={bIdx}
            className={`font-sans font-bold ${sizeClass} leading-[1.35] text-slate-950 dark:text-white mt-5 mb-2`}
          >
            {renderInlineMarkdown(headingMatch[2])}
          </h4>
        );
      }

      // Bullet list
      const blockLines = trimmed.split('\n').filter(Boolean);
      if (blockLines.every((l) => /^[-*•]\s+/.test(l.trim()))) {
        return (
          <ul
            key={bIdx}
            className="my-3 space-y-2.5 pl-5 list-disc marker:text-slate-500 dark:marker:text-stone-400 text-[18px] sm:text-[17px] leading-[1.5]"
          >
            {blockLines.map((it, iIdx) => (
              <li key={iIdx} className="pl-1">
                {renderInlineMarkdown(it.trim().replace(/^[-*•]\s+/, ''))}
              </li>
            ))}
          </ul>
        );
      }

      // Numbered list
      if (blockLines.every((l) => /^\d+\.\s+/.test(l.trim()))) {
        return (
          <ol
            key={bIdx}
            className="my-3 space-y-2.5 pl-5 list-decimal marker:font-semibold marker:text-slate-600 dark:marker:text-stone-300 text-[18px] sm:text-[17px] leading-[1.5]"
          >
            {blockLines.map((it, iIdx) => (
              <li key={iIdx} className="pl-1">
                {renderInlineMarkdown(it.trim().replace(/^\d+\.\s+/, ''))}
              </li>
            ))}
          </ol>
        );
      }

      // Standard paragraph (18px mobile, ~1.5 line height, clean ChatGPT spacing)
      return (
        <p key={bIdx} className="my-3 text-[18px] sm:text-[17px] leading-[1.5] text-slate-800 dark:text-stone-100 whitespace-pre-wrap">
          {renderInlineMarkdown(trimmed)}
        </p>
      );
    });
  };

  return (
    <div
      id="bjc-ai-fullscreen"
      style={mobileViewportStyle}
      className="fixed inset-0 md:left-64 lg:left-68 z-50 flex flex-col overflow-hidden bg-[#FAF8F5] dark:bg-[#000000] text-slate-900 dark:text-stone-100 font-sans select-text"
    >
      {/* ============================================================== */}
      {/* 1. FIXED TOP HEADER (Non-draggable, respects safe area top)     */}
      {/* ============================================================== */}
      <header
        id="bjc-ai-header"
        className="shrink-0 z-20 w-full bg-[#FAF8F5]/95 dark:bg-[#000000]/95 backdrop-blur-xl border-b border-stone-200/80 dark:border-white/[0.08] pt-[max(env(safe-area-inset-top),4px)] px-3 sm:px-5 select-none"
      >
        <div className="h-14 max-w-4xl mx-auto flex items-center justify-between gap-2">
          {/* Left: Back navigation + BJC AI Branding */}
          <div className="flex items-center gap-2 min-w-0">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('feed')}
                className="w-9 h-9 rounded-full bg-stone-200/70 dark:bg-[#1C1C1F] hover:bg-stone-300/70 dark:hover:bg-[#27272B] text-slate-800 dark:text-white flex items-center justify-center transition shrink-0 cursor-pointer"
                aria-label="Back to App"
                title="Back"
              >
                <ArrowLeft className="w-4 h-4 stroke-[2.2]" />
              </button>
            )}

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white text-slate-950 flex items-center justify-center shrink-0 border border-gold/40 p-0.5 overflow-hidden shadow-2xs">
                <img src="/icons/bjc-ai-logo.png" alt="BJC AI" className="w-full h-full object-contain" />
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-sans font-semibold text-[16px] sm:text-[17px] text-slate-900 dark:text-white tracking-tight truncate">
                  BJC AI
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold tracking-wide shrink-0">
                  Spiritual Guide
                </span>
              </div>
            </div>
          </div>

          {/* Right Controls: API Key Status + New Chat / Clear */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsKeyModalOpen(true)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition border cursor-pointer ${
                hasApiKey
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
              }`}
              title="Configure AI API Key"
            >
              <Key className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{hasApiKey ? 'AI Active' : 'API Key'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearHistory}
              className="w-9 h-9 rounded-full bg-stone-200/70 dark:bg-[#1C1C1F] hover:bg-stone-300/70 dark:hover:bg-[#27272B] text-slate-600 dark:text-stone-300 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
              title="Clear Chat History"
              aria-label="Clear Chat History"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================== */}
      {/* 2. INDEPENDENT SCROLLABLE CONVERSATION AREA                    */}
      {/* ============================================================== */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          id="bjc-ai-messages"
          ref={messagesScrollRef}
          onScroll={handleMessagesScroll}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 pb-6 space-y-6">
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[75%] flex flex-col items-end">
                      <div className="rounded-[22px] rounded-tr-md bg-[#2563EB] text-white px-4 py-2.5 shadow-sm">
                        <p className="text-[18px] sm:text-[17px] leading-[1.5] whitespace-pre-wrap break-words font-normal text-white">
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // Assistant message inside clean responsive bubble/container (Light & Dark Mode)
              return (
                <div key={msg.id} className="flex justify-start items-start gap-2.5">
                  <div className="flex flex-col items-start max-w-[92%] sm:max-w-[84%] min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 px-1">
                      <div className="w-6 h-6 rounded-full bg-white text-slate-950 flex items-center justify-center shrink-0 border border-gold/40 p-0.5 overflow-hidden shadow-2xs">
                        <img src="/icons/bjc-ai-logo.png" alt="BJC AI" className="w-full h-full object-contain" />
                      </div>
                      <span className="text-[13px] font-semibold text-slate-700 dark:text-stone-300">
                        BJC AI
                      </span>
                      <span className="text-[12px] text-slate-400 dark:text-stone-500">• {msg.timestamp}</span>
                    </div>

                    <div
                      data-testid="bjc-ai-response-bubble"
                      className="w-full rounded-[22px] rounded-tl-md bg-white dark:bg-[#14161D] border border-stone-200/90 dark:border-white/[0.1] text-slate-900 dark:text-stone-100 px-4 py-3.5 sm:px-5 sm:py-4 shadow-sm overflow-hidden"
                    >
                      <div className="min-w-0 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                        {formatMarkdown(msg.content)}
                      </div>

                      {/* Subtle footer row inside AI response container */}
                      <div className="mt-3 pt-2 border-t border-stone-100 dark:border-white/[0.08] flex items-center justify-between text-slate-400 dark:text-stone-500">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.content, msg.id)}
                          className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg hover:bg-stone-100 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-stone-200 transition text-xs cursor-pointer"
                          title="Copy response"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span className="text-emerald-500 font-medium">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Prompt starters visible cleanly at start of chat */}
            {messages.length <= 1 && !isLoading && (
              <div className="pt-2 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-stone-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#C5A46D]" />
                  <span>Suggested Questions</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {QUICK_PROMPTS.map((qp, idx) => {
                    const Icon = qp.icon;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSendMessage(qp.prompt)}
                        className="text-left p-3 rounded-2xl bg-white dark:bg-[#141417] border border-stone-200 dark:border-white/[0.08] hover:border-[#C5A46D]/60 text-[15px] text-slate-700 dark:text-stone-200 font-medium flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <Icon className="w-4 h-4 text-[#C5A46D] shrink-0" />
                        <span className="truncate">{qp.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Thinking / Loading State */}
            {isLoading && (
              <div className="flex items-center gap-3 py-2">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#E6CA92] to-[#C5A46D] text-slate-950 flex items-center justify-center shrink-0 animate-pulse">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="text-[16px] text-slate-500 dark:text-stone-400 font-medium">
                  BJC AI is seeking the Scriptures...
                </span>
              </div>
            )}

            <div ref={messagesEndRef} className="h-1" />
          </div>
        </div>

        {/* Floating Scroll-to-Bottom Button (Visible only when reading older messages) */}
        {showScrollToBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-9 h-9 rounded-full bg-white dark:bg-[#242428] border border-stone-300 dark:border-white/15 text-slate-800 dark:text-white shadow-lg flex items-center justify-center hover:scale-105 transition cursor-pointer"
            aria-label="Scroll to latest message"
            title="Jump to latest"
          >
            <ArrowDown className="w-4 h-4 stroke-[2.3]" />
          </button>
        )}
      </div>

      {/* ============================================================== */}
      {/* 3. FIXED BOTTOM CHATGPT COMPOSER (Non-draggable, keyboard-safe) */}
      {/* ============================================================== */}
      <div
        id="bjc-ai-composer"
        className="shrink-0 z-20 w-full bg-[#FAF8F5] dark:bg-[#000000] px-3 sm:px-4 pt-2 pb-[max(env(safe-area-inset-bottom),10px)] select-none"
      >
        <div className="max-w-3xl mx-auto relative">
          {/* Attachment & Quick Prompts Popover */}
          {isAttachMenuOpen && (
            <div className="absolute bottom-full left-0 mb-2 w-72 bg-white dark:bg-[#1B1B1F] border border-stone-200 dark:border-white/12 rounded-2xl shadow-2xl p-2 space-y-1 z-30">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <Paperclip className="w-4 h-4 text-[#3B82F6]" />
                <span>Attach file or notes</span>
              </button>
              <div className="border-t border-stone-200 dark:border-white/10 my-1" />
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Quick Prompts
              </div>
              {QUICK_PROMPTS.map((qp, idx) => {
                const Icon = qp.icon;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(qp.prompt)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 transition text-left cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#C5A46D] shrink-0" />
                    <span className="truncate">{qp.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.json,image/*,.pdf"
            onChange={handleFileAttachment}
            className="hidden"
          />

          {/* Attached File Chip */}
          {attachedFileName && (
            <div className="mb-1.5 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-stone-200 dark:bg-[#1E1E22] text-xs font-medium text-slate-800 dark:text-stone-200">
              <Paperclip className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span className="max-w-[200px] truncate">{attachedFileName}</span>
              <button
                type="button"
                onClick={() => {
                  setAttachedFileName(null);
                  setAttachedFileContext(null);
                }}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {micHint && (
            <div className="mb-1.5 text-center text-xs text-amber-600 dark:text-amber-400 font-medium">
              {micHint}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-end gap-1.5 rounded-[28px] bg-stone-100 dark:bg-[#1C1C20] border border-stone-200/90 dark:border-white/[0.1] px-2 py-1.5 shadow-sm focus-within:border-stone-300 dark:focus-within:border-white/25 transition-colors"
          >
            {/* + Attachment Button */}
            <button
              type="button"
              onClick={() => setIsAttachMenuOpen((prev) => !prev)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-stone-300 hover:bg-stone-200/80 dark:hover:bg-white/10 transition shrink-0 cursor-pointer"
              title="Attach or quick prompts"
              aria-label="Add attachment or prompt"
            >
              <Plus className="w-5 h-5 stroke-[2]" />
            </button>

            {/* Textarea (>=16px font prevents mobile iOS Safari zoom on focus) */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onFocus={() => {
                if (isNearBottomRef.current) {
                  setTimeout(() => scrollToBottom('auto'), 120);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="Ask BJC AI..."
              disabled={isLoading}
              className="flex-1 bg-transparent py-2 px-1.5 text-[16px] sm:text-[16px] leading-[1.4] text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-stone-400 outline-none resize-none max-h-32 overflow-y-auto"
            />

            {/* Microphone Button */}
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer ${
                isListening
                  ? 'bg-rose-500/20 text-rose-500 animate-pulse'
                  : 'text-slate-600 dark:text-stone-300 hover:bg-stone-200/80 dark:hover:bg-white/10'
              }`}
              title={isListening ? 'Stop voice dictation' : 'Voice input'}
              aria-label={isListening ? 'Stop voice dictation' : 'Voice input'}
            >
              {isListening ? <MicOff className="w-4 h-4 stroke-[2]" /> : <Mic className="w-4 h-4 stroke-[2]" />}
            </button>

            {/* Send Button */}
            <button
              type="submit"
              disabled={(!inputText.trim() && !attachedFileContext) || isLoading}
              className="w-9 h-9 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center transition disabled:opacity-35 disabled:hover:bg-[#2563EB] shrink-0 cursor-pointer shadow-xs"
              title="Send to BJC AI"
              aria-label="Send message"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.4]" />
            </button>
          </form>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 4. GEMINI API KEY CONFIGURATION MODAL                          */}
      {/* ============================================================== */}
      {isKeyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#16181F] rounded-3xl shadow-elevated border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gold/20 text-[#C5A46D] flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-sans font-bold text-base text-slate-900 dark:text-white">
                    BJC AI API Key
                  </h3>
                  <p className="text-xs text-slate-400">
                    Powers live biblical exegesis and discipleship guidance
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsKeyModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveApiKey} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  API Key
                </label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 text-sm font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-gold/40"
                />
                <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 text-gold shrink-0" />
                  <span>Stored securely in your local browser storage.</span>
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-100 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#C5A46D]" />
                  <span>How to get a Free API Key:</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <li>
                    Visit Google AI Studio at{' '}
                    <a
                      href="https://aistudio.google.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-gold font-bold underline"
                    >
                      aistudio.google.com
                    </a>
                    .
                  </li>
                  <li>Sign in with your Google Account.</li>
                  <li>
                    Click <strong>Create API Key</strong> and copy your key.
                  </li>
                  <li>Paste your key above to activate live BJC AI intelligence!</li>
                </ol>
              </div>

              {keySavedFeedback && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 border border-emerald-200 dark:border-emerald-800">
                  <Check className="w-4 h-4 text-emerald-500" />
                  <span>API Key saved successfully! BJC AI is ready.</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsKeyModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#2563EB] text-white hover:bg-[#1D4ED8] shadow-soft"
                >
                  Save API Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
