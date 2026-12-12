import React, { useState, useRef, useEffect } from 'react';
import Markdown from 'markdown-to-jsx';
import { X, Send, Sparkles, Loader2, Bot } from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import { apiRequest } from '../lib/api';

// Keep model output text-only apart from formatting, including external media.
const replyOptions = {
  forceBlock: true,
  disableParsingRawHTML: true,
  disableAutoLink: true,
  overrides: {
    img: ({ alt }: { alt?: string }) => <span>{alt}</span>,
    a: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  },
};

interface AiAssistantProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Message {
  role: 'user' | 'model';
  text: string;
}

const AiAssistant: React.FC<AiAssistantProps> = ({ isOpen, onClose }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      text: 'Hello! I am your PG Assistant. I have access to your live dashboard data. Ask me about occupancy, revenue, or specific tenants.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMessage = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userMessage }]);
    setIsLoading(true);
    trackEvent('ai_assistant_query');

    try {
      const res = await apiRequest<{ text: string }>('/admin/ai', {
        method: 'POST',
        body: JSON.stringify({ query: userMessage }),
      });

      const text =
        res?.text || "I'm sorry, I couldn't generate a response based on the current data.";
      setMessages((prev) => [...prev, { role: 'model', text }]);
    } catch (error: any) {
      console.error(error);
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: error?.message || 'Sorry, I encountered an error connecting to the AI service.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-background w-full max-w-lg h-[80vh] sm:h-[600px] rounded-xl shadow-2xl flex flex-col overflow-hidden border border-border">
        <div className="bg-primary p-4 flex justify-between items-center text-primary-foreground">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-yellow-300" />
            <h3 className="font-semibold text-sm">AshirwadPG Assistant</h3>
          </div>
          <button
            onClick={onClose}
            className="hover:bg-primary-foreground/10 p-1 rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/20">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] min-w-0 [overflow-wrap:anywhere] p-3 rounded-2xl text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-br-sm'
                    : 'bg-card border border-border text-card-foreground rounded-bl-sm shadow-sm'
                }`}
              >
                {msg.role === 'model' ? (
                  <>
                    <Bot className="w-4 h-4 mb-2 text-primary" />
                    <Markdown className="assistant-reply" options={replyOptions}>
                      {msg.text}
                    </Markdown>
                  </>
                ) : (
                  <div className="whitespace-pre-wrap">{msg.text}</div>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-card border border-border p-3 rounded-2xl rounded-bl-sm shadow-sm flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin text-primary" />
                <span className="text-xs text-muted-foreground font-mono">
                  Analyzing Database...
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 bg-background border-t border-border">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ask about occupancy, rent, or tenants..."
              className="flex-1 px-4 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
            />
            <button
              onClick={handleSend}
              disabled={isLoading || !input.trim()}
              className="bg-primary text-primary-foreground p-2.5 rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AiAssistant;
