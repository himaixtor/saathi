import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { Layers, Send, Loader, Plus, MessageSquare, Eye, MoreVertical, Pencil, Pin, PinOff, Trash2, ArrowUpRight, Search, X, Mic, Square } from 'lucide-react';
import api from '../utils/api';
import { formatRelativeTime } from '../utils/dateFormatter';
import MarkdownText from '../components/MarkdownText';

const TITLE_MAX_LENGTH = 60;

function formatTime(date) {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function truncateTitle(text) {
  if (!text) return 'New conversation';
  const trimmed = text.trim();
  return trimmed.length > TITLE_MAX_LENGTH ? `${trimmed.slice(0, TITLE_MAX_LENGTH)}…` : trimmed;
}

function sortSessions(list) {
  return [...list].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return new Date(b.last_message_at) - new Date(a.last_message_at);
  });
}

function generateWelcomeMessage() {
  const hours = new Date().getHours();
  let timeGreeting = 'Hi';
  if (hours >= 5 && hours < 12) {
    timeGreeting = 'Good Morning';
  } else if (hours >= 12 && hours < 17) {
    timeGreeting = 'Good Afternoon';
  } else if (hours >= 17 && hours < 21) {
    timeGreeting = 'Good Evening';
  } else {
    timeGreeting = 'Good Night';
  }
  return `${timeGreeting}! I'm SAATHI, your Gujarat Police assistant. How can I help?`;
}

function BotCard({ text, time }) {
  return (
    <div className="rag-msg-group bot-message">
      <div className="rag-msg-avatar rag-msg-avatar-bot">
        <Layers size={16} color="#fff" strokeWidth={2} />
      </div>
      <div className="rag-msg-content">
        <div className="rag-msg-bubble bot-bubble">
          <MarkdownText text={text} />
        </div>
        <div className="rag-msg-meta">
          <span className="rag-msg-sender">SAATHI Assistant</span>
          <span className="rag-msg-time">{time}</span>
        </div>
      </div>
    </div>
  );
}

function UserBubble({ text, author, time }) {
  return (
    <div className="rag-msg-group user-message">
      <div className="rag-msg-content">
        <div className="rag-msg-bubble user-bubble">
          {text}
        </div>
        <div className="rag-msg-meta">
          <span className="rag-msg-sender">{author}</span>
          <span className="rag-msg-time">{time}</span>
        </div>
      </div>
    </div>
  );
}

export default function Chat() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessions, setSessions] = useState([]);
  const [filteredSessions, setFilteredSessions] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [viewInfo, setViewInfo] = useState({ isOwn: true, ownerName: null });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [openMenu, setOpenMenu] = useState(null); // { sessionId, top, left } | null
  const [isListening, setIsListening] = useState(false);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  const canvasRef = useRef(null);
  const dataArrayRef = useRef(null);
  const isListeningRef = useRef(false);
  const textareaRef = useRef(null);
  const prevHeightRef = useRef(0);

  useEffect(() => {
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, loading]);

  useEffect(() => {
    filterSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, searchQuery]);

  useEffect(() => {
    adjustTextareaHeight();
  }, [input]);

  function adjustTextareaHeight() {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Single line default
    const singleLineHeight = 20;
    const maxHeight = singleLineHeight * 4; // 4 lines = 80px

    // Reset to get accurate measurement
    textarea.style.height = `${singleLineHeight}px`;

    // Get the actual content height needed
    const scrollHeight = textarea.scrollHeight;

    // If content fits in single line, keep it at 20px
    if (scrollHeight <= singleLineHeight) {
      textarea.style.height = `${singleLineHeight}px`;
      textarea.style.overflowY = 'hidden';
      return;
    }

    // Content needs multiple lines
    let newHeight = scrollHeight;

    // Cap at max height
    if (newHeight > maxHeight) {
      newHeight = maxHeight;
      textarea.style.overflowY = 'auto';
    } else {
      textarea.style.overflowY = 'hidden';
    }

    textarea.style.height = `${newHeight}px`;
  }

  function filterSessions() {
    if (!searchQuery.trim()) {
      setFilteredSessions(sessions);
      return;
    }

    const lowerQuery = searchQuery.toLowerCase();
    const filtered = sessions.filter((session) => {
      return session.title.toLowerCase().includes(lowerQuery);
    });
    setFilteredSessions(filtered);
  }

  function initializeSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech Recognition not supported in this browser');
      return null;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setIsListening(true);
      isListeningRef.current = true;
      startAudioVisualization();
    };

    recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript + ' ';
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript) {
        setInput((prev) => prev + finalTranscript);
      }
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      stopVoiceRecording();
    };

    recognition.onend = () => {
      isListeningRef.current = false;
      setIsListening(false);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };

    return recognition;
  }

  function startAudioVisualization() {
    if (audioContextRef.current) return;

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const audioContext = new AudioContext();
    audioContextRef.current = audioContext;

    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      streamRef.current = stream;
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      const microphone = audioContext.createMediaStreamSource(stream);
      microphone.connect(analyser);

      analyserRef.current = analyser;
      dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount);

      // Set canvas size
      if (canvasRef.current) {
        const rect = canvasRef.current.parentElement.getBoundingClientRect();
        canvasRef.current.width = Math.max(100, Math.min(150, rect.width - 40));
        canvasRef.current.height = 40;
      }

      visualizeAudio();
    }).catch((err) => {
      console.error('Microphone access denied:', err);
      stopVoiceRecording();
    });
  }

  function visualizeAudio() {
    const canvas = canvasRef.current;
    if (!canvas || !analyserRef.current) return;

    const ctx = canvas.getContext('2d');
    const analyser = analyserRef.current;
    const dataArray = dataArrayRef.current;

    const drawWave = () => {
      if (!isListeningRef.current) return;

      analyser.getByteFrequencyData(dataArray);

      // Clear canvas with very light background
      ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw the bars based on live audio frequencies
      const barWidth = (canvas.width / analyser.frequencyBinCount) * 1.5;
      let x = 0;

      for (let i = 0; i < analyser.frequencyBinCount; i++) {
        const percent = dataArray[i] / 255;
        const barHeight = percent * canvas.height * 0.9;

        // SAATHI theme - Gujarat Police navy/blue
        const hue = 222 + (percent * 6);
        const saturation = 80 + (percent * 20);
        const lightness = 25 + (percent * 15);
        ctx.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;

        // Center the bars vertically
        const y = (canvas.height - barHeight) / 2;

        ctx.fillRect(x, y, barWidth - 2, barHeight);
        x += barWidth;
      }

      animationFrameRef.current = requestAnimationFrame(drawWave);
    };

    drawWave();
  }

  function startVoiceRecording() {
    if (!recognitionRef.current) {
      recognitionRef.current = initializeSpeechRecognition();
    }
    if (recognitionRef.current && !isListening) {
      recognitionRef.current.start();
    }
  }

  function stopVoiceRecording() {
    try {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    } catch (err) {
      console.error('Error stopping recognition:', err);
    }

    isListeningRef.current = false;
    setIsListening(false);

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    // Clear canvas
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (err) {
          console.error('Error stopping track:', err);
        }
      });
      streamRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        audioContextRef.current.close();
      } catch (err) {
        console.error('Error closing audio context:', err);
      }
      audioContextRef.current = null;
    }

    analyserRef.current = null;
  }

  function toggleMenu(e, sessionId) {
    e.stopPropagation();
    if (openMenu?.sessionId === sessionId) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const MENU_WIDTH = 150;
    setOpenMenu({
      sessionId,
      top: rect.bottom + 4,
      left: Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8),
    });
  }

  async function init() {
    setLoading(true);
    try {
      const { data } = await api.get('/api/admin/chat/sessions');
      const ownSessions = data.sessions || [];
      setSessions(ownSessions);
      setFilteredSessions(ownSessions);

      const requestedId = searchParams.get('session');
      if (requestedId) {
        await openSession(requestedId);
      } else if (ownSessions.length > 0) {
        await openSession(ownSessions[0].session_id);
      } else {
        await createNewChat();
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
      setError('Failed to load conversations.');
    } finally {
      setLoading(false);
    }
  }

  async function openSession(sessionId) {
    setError('');
    try {
      const { data } = await api.get(`/api/admin/chat/sessions/${sessionId}/messages`);
      const mapped = (data.messages || []).map((m, i) => {
        const type = m.response_type === 'user' ? 'user' : 'bot';
        let text = m.message_text;
        if (i === 0 && type === 'bot' && text.includes('SAATHI')) {
          text = generateWelcomeMessage();
        }
        return { type, text, time: formatTime(new Date(m.timestamp)) };
      });
      setMessages(mapped);
      setActiveSessionId(sessionId);
      setViewInfo({ isOwn: data.is_own, ownerName: data.owner_name || data.owner_email });
      setSearchParams({ session: sessionId }, { replace: true });
    } catch (err) {
      console.error('Failed to open conversation:', err);
      setError(
        err.response?.status === 403
          ? 'You do not have access to this conversation.'
          : 'This conversation could not be found.'
      );
      setMessages([]);
      setActiveSessionId(sessionId);
    }
  }

  async function createNewChat() {
    setError('');
    try {
      const { data } = await api.post('/api/admin/chat/sessions');
      const newSession = {
        session_id: data.session_id,
        title: 'New conversation',
        is_own: true,
        is_pinned: false,
        deleted: false,
        created_at: data.created_at,
        last_message_at: data.created_at,
        message_count: 1,
      };
      setSessions((prev) => sortSessions([newSession, ...prev]));
      setOpenMenu(null);
      await openSession(data.session_id);
    } catch (err) {
      console.error('Failed to start a new conversation:', err);
      setError('Failed to start a new conversation.');
    }
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || sending || !activeSessionId || !viewInfo.isOwn) return;

    setInput('');
    setSending(true);

    // Reset to single line
    if (textareaRef.current) {
      textareaRef.current.style.height = '20px';
      textareaRef.current.style.overflowY = 'hidden';
    }

    setMessages((prev) => [...prev, { type: 'user', text, time: formatTime(new Date()) }]);

    try {
      const { data } = await api.post(`/api/admin/chat/sessions/${activeSessionId}/messages`, {
        message: text,
      });
      setMessages((prev) => [...prev, { type: 'bot', text: data.response, time: formatTime(new Date()) }]);

      setSessions((prev) => {
        const updated = prev.map((s) =>
          s.session_id === activeSessionId
            ? {
                ...s,
                title: s.title === 'New conversation' ? truncateTitle(text) : s.title,
                last_message_at: new Date().toISOString(),
                message_count: (s.message_count || 0) + 2,
              }
            : s
        );
        return sortSessions(updated);
      });
    } catch (err) {
      console.error('Failed to send message:', err);
      setError('Failed to send message. Please try again.');
    } finally {
      setSending(false);
    }
  }

  async function handleRename(session) {
    setOpenMenu(null);
    const newTitle = window.prompt('Rename conversation', session.title);
    if (newTitle === null) return;
    const trimmed = newTitle.trim();
    if (!trimmed || trimmed === session.title) return;

    try {
      await api.patch(`/api/admin/chat/sessions/${session.session_id}`, { title: trimmed });
      setSessions((prev) =>
        sortSessions(prev.map((s) => (s.session_id === session.session_id ? { ...s, title: trimmed } : s)))
      );
    } catch (err) {
      console.error('Failed to rename conversation:', err);
      window.alert('Failed to rename conversation.');
    }
  }

  async function handleTogglePin(session) {
    setOpenMenu(null);
    const nextPinned = !session.is_pinned;
    try {
      await api.patch(`/api/admin/chat/sessions/${session.session_id}`, { is_pinned: nextPinned });
      setSessions((prev) =>
        sortSessions(prev.map((s) => (s.session_id === session.session_id ? { ...s, is_pinned: nextPinned } : s)))
      );
    } catch (err) {
      console.error('Failed to update pin:', err);
      window.alert('Failed to update pin.');
    }
  }

  async function handleDeleteChat(session) {
    setOpenMenu(null);
    if (!window.confirm(`Delete "${session.title}"? It will be removed from your list.`)) return;

    try {
      await api.patch(`/api/admin/chat/sessions/${session.session_id}`, { deleted_by_owner: true });
      const remaining = sessions.filter((s) => s.session_id !== session.session_id);
      setSessions(remaining);

      if (session.session_id === activeSessionId) {
        if (remaining.length > 0) {
          await openSession(remaining[0].session_id);
        } else {
          await createNewChat();
        }
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
      window.alert('Failed to delete conversation.');
    }
  }


  return (
    <div className="rag-chat-page rag-chat-page-with-rail">
      <aside className="rag-rail">
        <button type="button" className="rag-rail-new-btn" onClick={createNewChat}>
          <Plus size={15} strokeWidth={2.2} />
          New Chat
        </button>

        <div className="rag-rail-search">
          <div className="rag-rail-search-box">
            <Search size={14} className="rag-rail-search-icon" />
            <input
              type="text"
              className="rag-rail-search-input"
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="rag-rail-search-clear"
                onClick={() => setSearchQuery('')}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="rag-rail-list">
          {filteredSessions.map((s) => (
            <div
              key={s.session_id}
              className={`rag-rail-item ${s.session_id === activeSessionId ? 'active' : ''}`}
            >
              <button type="button" className="rag-rail-item-main" onClick={() => openSession(s.session_id)}>
                {s.is_pinned ? (
                  <Pin size={14} className="rag-rail-item-icon" />
                ) : (
                  <MessageSquare size={14} className="rag-rail-item-icon" />
                )}
                <div className="rag-rail-item-text">
                  <div className="rag-rail-item-title">{s.title}</div>
                  <div className="rag-rail-item-time">{formatRelativeTime(s.last_message_at)}</div>
                </div>
              </button>
              <button
                type="button"
                className="rag-rail-item-menu-btn"
                title="Conversation options"
                onClick={(e) => toggleMenu(e, s.session_id)}
              >
                <MoreVertical size={15} />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {openMenu &&
        createPortal(
          <>
            <div className="rag-rail-menu-overlay" onClick={() => setOpenMenu(null)} />
            <div className="rag-rail-menu" style={{ top: openMenu.top, left: openMenu.left }}>
              {(() => {
                const s = sessions.find((x) => x.session_id === openMenu.sessionId);
                if (!s) return null;
                return (
                  <>
                    <button type="button" onClick={() => { setOpenMenu(null); openSession(s.session_id); }}>
                      <ArrowUpRight size={14} />
                      Continue
                    </button>
                    <button type="button" onClick={() => handleRename(s)}>
                      <Pencil size={14} />
                      Rename
                    </button>
                    <button type="button" onClick={() => handleTogglePin(s)}>
                      {s.is_pinned ? <PinOff size={14} /> : <Pin size={14} />}
                      {s.is_pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button type="button" className="danger" onClick={() => handleDeleteChat(s)}>
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </>
                );
              })()}
            </div>
          </>,
          document.body
        )}

      <div className="rag-chat-main">
        <div className="rag-scope-bar">
          <div className="rag-scope-pill">
            <span className="rag-status-dot" />
            SAATHI Assistant
          </div>
          <div className="rag-scope-spacer" />
          {!viewInfo.isOwn && viewInfo.ownerName && (
            <div className="rag-status-viewonly">
              <Eye size={13} />
              Viewing {viewInfo.ownerName}'s conversation — read only
            </div>
          )}
          <div className="rag-status-ok">
            <span className="rag-status-dot" />
            Online
          </div>
        </div>

        <div className="rag-messages">
          {loading && (
            <div className="rag-msg-bot-wrap">
              <div className="rag-card">
                <div className="rag-card-body" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)' }}>
                  <Loader size={14} className="spin" />
                  Starting conversation...
                </div>
              </div>
            </div>
          )}
          {!loading && error && (
            <div className="rag-msg-bot-wrap">
              <div className="rag-card warn">
                <div className="rag-card-body">{error}</div>
              </div>
            </div>
          )}
          {!loading &&
            !error &&
            messages.map((msg, idx) =>
              msg.type === 'user' ? (
                <UserBubble text={msg.text} author={viewInfo.isOwn ? 'You' : viewInfo.ownerName} time={msg.time} key={idx} />
              ) : (
                <BotCard text={msg.text} time={msg.time} key={idx} />
              )
            )}
          {sending && (
            <div className="rag-msg-group bot-message" style={{ opacity: 0.7 }}>
              <div className="rag-msg-avatar rag-msg-avatar-bot">
                <Layers size={16} color="#fff" strokeWidth={2} />
              </div>
              <div className="rag-msg-content">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                  <Loader size={14} className="spin" />
                  <span style={{ fontSize: '14px', color: 'var(--muted)' }}>Thinking...</span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {viewInfo.isOwn ? (
          <div className="rag-input-bar">
            <div className="rag-input-pill">
              <textarea
                ref={textareaRef}
                className="rag-input-field"
                placeholder="Ask SAATHI about SOPs, circulars, legal references or FIR records…"
                value={input}
                disabled={loading || isListening}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              {isListening && (
                <canvas
                  ref={canvasRef}
                  className="rag-voice-canvas"
                />
              )}
              {isListening ? (
                <button
                  type="button"
                  className="rag-voice-btn rag-voice-btn-stop"
                  onClick={stopVoiceRecording}
                  title="Stop recording"
                >
                  <Square size={13} strokeWidth={2} />
                </button>
              ) : (
                <button
                  type="button"
                  className="rag-voice-btn"
                  onClick={startVoiceRecording}
                  disabled={loading}
                  title="Start voice recording"
                >
                  <Mic size={13} strokeWidth={2} />
                </button>
              )}
              <button type="button" className="rag-send-btn" onClick={handleSend} disabled={!input.trim() || sending}>
                <Send size={13} strokeWidth={2} />
                Send
              </button>
            </div>
            <div className="rag-input-footer">
              Live SAATHI session: answers come from official documents and FIR records, and every question is logged.
            </div>
          </div>
        ) : (
          <div className="rag-input-bar">
            <div className="rag-input-footer">This conversation belongs to another user and is read-only.</div>
          </div>
        )}
      </div>
    </div>
  );
}
