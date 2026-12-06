'use client';

import { useState, useEffect, useRef } from 'react';
import {
  getAdminSessions,
  sendAdminMessage,
  closeSession,
  deleteSession,
  getSessionMessages,
} from '@/actions/chat';
import { ChatSender, ChatMessage } from '@prisma/client';
import { useTranslations, useLocale } from 'next-intl';

export default function AdminChatClient({ initialSessions }: { initialSessions: any[] }) {
  const t = useTranslations('AdminChat');
  const locale = useLocale();
  const [sessions, setSessions] = useState(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSessions[0]?.id ?? null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [isSending, setIsSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevScrollKeyRef = useRef<string>('');

  // Poll for sessions (left sidebar)
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const freshSessions = await getAdminSessions();
        setSessions(freshSessions);
      } catch (e) {}
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Fetch and poll messages for active session
  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }

    let isCancelled = false;
    const fetchMessages = async () => {
      try {
        const msgs = await getSessionMessages(activeSessionId);
        if (!isCancelled && msgs) {
          setMessages(msgs);
        }
      } catch (e) {}
    };

    fetchMessages();
    const interval = setInterval(fetchMessages, 1500);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [activeSessionId]);

  // Smart scroll: only scroll when active session or last message actually changes
  useEffect(() => {
    const lastId = messages[messages.length - 1]?.id ?? '';
    const scrollKey = `${activeSessionId ?? ''}:${messages.length}:${lastId}`;
    if (scrollKey !== prevScrollKeyRef.current) {
      prevScrollKeyRef.current = scrollKey;
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeSessionId, messages]);

  const openCount = sessions.filter((s) => s.status === 'OPEN').length;
  const closedCount = sessions.filter((s) => s.status === 'CLOSED').length;

  const filteredSessions = sessions.filter((s) => {
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const nameMatch = (s.guestName || '').toLowerCase().includes(q);
    const emailMatch = (s.guestEmail || '').toLowerCase().includes(q);
    const idMatch = (s.guestId || '').toLowerCase().includes(q);
    const lastMsgMatch = (s.messages?.[0]?.content || '').toLowerCase().includes(q);
    return nameMatch || emailMatch || idMatch || lastMsgMatch;
  });

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;

  const getInitial = (name?: string | null) => {
    const trimmed = name?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed.charAt(0).toUpperCase();
    }
    return t('guest')?.charAt(0)?.toUpperCase() || 'G';
  };

  const formatShortDate = (dateValue?: string | Date) => {
    if (!dateValue) return '';
    try {
      return new Date(dateValue).toLocaleDateString(locale, {
        day: '2-digit',
        month: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNewMessage(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !activeSessionId || isSending) return;

    const trimmedContent = newMessage.trim();
    const tempMsg = {
      id: 'temp-' + Date.now(),
      sessionId: activeSessionId,
      sender: ChatSender.ADMIN,
      content: trimmedContent,
      createdAt: new Date(),
    } as ChatMessage;

    setMessages((prev) => [...prev, tempMsg]);
    setNewMessage('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setIsSending(true);

    try {
      const savedMsg = await sendAdminMessage(activeSessionId, trimmedContent);
      setMessages((prev) => prev.map((m) => (m.id === tempMsg.id ? savedMsg : m)));
      const freshSessions = await getAdminSessions();
      setSessions(freshSessions);
    } catch (err) {
      console.error('Failed to send admin message:', err);
      setMessages((prev) => prev.filter((m) => m.id !== tempMsg.id));
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSend(e);
    }
  };

  const handleClose = async () => {
    if (!activeSessionId) return;
    if (confirm(t('confirm_close'))) {
      await closeSession(activeSessionId);
      const freshSessions = await getAdminSessions();
      setSessions(freshSessions);
    }
  };

  const handleDelete = async () => {
    if (!activeSessionId) return;
    if (confirm(t('confirm_delete'))) {
      const deletedId = activeSessionId;
      await deleteSession(deletedId);
      const freshSessions = await getAdminSessions();
      setSessions(freshSessions);
      const nextSession = freshSessions.find((s: any) => s.id !== deletedId) ?? null;
      setActiveSessionId(nextSession ? nextSession.id : null);
      setMessages([]);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden flex h-[calc(100vh-13rem)] min-h-[580px] max-h-[820px] w-full max-w-full">
      {/* Left Sidebar: Sessions List */}
      <div className="w-80 xl:w-96 shrink-0 border-r border-gray-200 flex flex-col bg-white min-w-0">
        {/* Sidebar Header */}
        <div className="p-4 border-b border-gray-200 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-gray-900 text-base truncate">
              {t('active_conversations')}
            </h2>
            <span className="bg-gray-100 text-gray-600 text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0">
              {sessions.length}
            </span>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <svg
              className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('search_placeholder')}
              className="w-full pl-9 pr-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white transition"
            />
          </div>

          {/* 3-Tab Filter Bar */}
          <div className="bg-gray-100 p-1 rounded-lg grid grid-cols-3 gap-1 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`py-1.5 px-2 rounded-md font-medium transition truncate ${
                statusFilter === 'ALL'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('filter_all')} ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('OPEN')}
              className={`py-1.5 px-2 rounded-md font-medium transition flex items-center justify-center gap-1.5 truncate ${
                statusFilter === 'OPEN'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
              <span className="truncate">
                {t('filter_open')} ({openCount})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('CLOSED')}
              className={`py-1.5 px-2 rounded-md font-medium transition truncate ${
                statusFilter === 'CLOSED'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('filter_closed')} ({closedCount})
            </button>
          </div>
        </div>

        {/* Scrollable Sessions List */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {filteredSessions.map((s) => {
            const isActive = activeSessionId === s.id;
            const displayName = s.guestName
              ? s.guestName
              : `${t('guest')} ${s.guestId.substring(0, 6)}`;
            const lastMessageText = s.messages?.[0]?.content
              ? s.messages[0].content.replace(/\s+/g, ' ').trim()
              : t('no_messages');
            const dateLabel = formatShortDate(s.updatedAt || s.createdAt);

            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSessionId(s.id)}
                className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition border-l-4 ${
                  isActive
                    ? 'bg-orange-50/70 border-l-orange-600'
                    : 'bg-white hover:bg-gray-50 border-l-transparent'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center font-semibold text-sm ${
                    isActive ? 'bg-orange-700 text-white' : 'bg-gray-200 text-gray-600'
                  }`}
                >
                  {getInitial(displayName)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-gray-900 truncate">
                      {displayName}
                    </span>
                    <span className="text-[11px] text-gray-400 shrink-0">{dateLabel}</span>
                  </div>

                  {s.guestEmail && (
                    <p className="text-xs text-orange-700 truncate mt-0.5">{s.guestEmail}</p>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <p className="text-xs text-gray-500 truncate">{lastMessageText}</p>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 uppercase ${
                        s.status === 'OPEN'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}

          {filteredSessions.length === 0 && (
            <div className="p-6 text-sm text-gray-500 text-center">{t('no_conversations')}</div>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col bg-white min-w-0">
        {activeSession ? (
          <>
            {/* Conversation Header */}
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between gap-4 bg-white shrink-0">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-orange-100 text-orange-800 flex items-center justify-center font-bold text-sm shrink-0">
                  {getInitial(
                    activeSession.guestName || `${t('guest')} ${activeSession.guestId.substring(0, 6)}`
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-gray-900 truncate">
                      {activeSession.guestName ||
                        `${t('guest')} ${activeSession.guestId.substring(0, 6)}`}
                    </h3>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 uppercase ${
                        activeSession.status === 'OPEN'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {activeSession.status}
                    </span>
                  </div>
                  {activeSession.guestEmail && (
                    <div className="flex items-center gap-1.5 text-xs text-orange-700 mt-0.5 truncate">
                      <svg
                        className="w-3.5 h-3.5 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                        />
                      </svg>
                      <span className="truncate">{activeSession.guestEmail}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeSession.status === 'OPEN' && (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-3.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
                  >
                    {t('close_session')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDelete}
                  title={t('delete_session')}
                  aria-label={t('delete_session')}
                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto p-6 bg-gray-50/40 flex flex-col gap-4">
              {messages.map((msg) => {
                const isAdmin = msg.sender === ChatSender.ADMIN;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm whitespace-pre-wrap break-words ${
                        isAdmin
                          ? 'bg-orange-600 text-white rounded-br-none'
                          : 'bg-white border border-gray-200 text-gray-900 rounded-bl-none'
                      }`}
                    >
                      {msg.content}
                    </div>
                    <span className="text-[11px] text-gray-400 mt-1 px-1">
                      {new Date(msg.createdAt).toLocaleString(locale)}
                    </span>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Multiline Textarea Composer */}
            <div className="p-4 bg-white border-t border-gray-200 shrink-0">
              <form onSubmit={handleSend} className="flex items-end gap-3">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={newMessage}
                  onChange={handleTextareaChange}
                  onKeyDown={handleKeyDown}
                  placeholder={t('write_reply')}
                  className="flex-1 min-h-[44px] max-h-40 resize-none px-4 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition overflow-y-auto"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || isSending}
                  className="h-[44px] px-6 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shrink-0 transition disabled:opacity-50"
                >
                  {t('send')}
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-500 flex-col p-6">
            <svg
              className="w-16 h-16 mb-4 text-gray-300"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
            <p>{t('select_conversation')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
