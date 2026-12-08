/**
 * Chatbot Widget — embeddable vanilla JS library with Shadow DOM.
 */

// Set webpack public path dynamically for chunk loading
if (typeof __webpack_public_path__ !== 'undefined') {
  const scriptTag = document.currentScript || document.querySelector('script[src*="chatbot"]');
  if (scriptTag) {
    __webpack_public_path__ = scriptTag.src.replace(/chatbot\.min\.js.*/, '');
  }
}

import widgetStyles from './styles.css';
import { createApiClient } from './api.js';
import {
  createUI,
  appendMessage,
  showTyping,
  hideTyping,
  clearMessages,
} from './ui.js';

const COOKIE_NAME = 'chatbot_session_id';
const COOKIE_MAX_AGE = 24 * 60 * 60;

function setCookie(name, value, maxAgeSeconds) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
}

function getCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

class ChatbotWidgetClass {
  constructor() {
    this.config = null;
    this.api = null;
    this.sessionId = null;
    this.shadow = null;
    this.els = null;
    this.pendingMessage = null;
    this.welcomeShown = false;
    this.feedbackShown = false;

    // Weather & Location State
    this.locationData = null;
    this.weatherData = null;
    this.weatherLoaded = false;
    this.rainInterval = null;
  }

  /**
   * Initialize widget on the host page.
   * @param {Object} config
   */
  async init(config) {
    if (!config?.apiEndpoint) {
      console.error('ChatbotWidget: apiEndpoint is required');
      return;
    }

    this.config = {
      apiEndpoint: config.apiEndpoint,
      botName: config.botName || 'SAATHI',
      welcomeMessage:
        config.welcomeMessage || "Welcome to SAATHI, the Gujarat Police assistant. How can I help you today?",
      primaryColor: config.primaryColor || '#1B3A8C',
      position: config.position || 'bottom-right',
    };

    this.api = createApiClient(this.config.apiEndpoint);

    // Store backend URL globally for fetch interceptor
    window.__chatbotBackendUrl = this.config.apiEndpoint;

    const host = document.createElement('div');
    host.id = 'chatbot-widget-host';
    document.body.appendChild(host);
    this.shadow = host.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = `${widgetStyles}\n:host { --primary: ${this.config.primaryColor}; --user-bg: ${this.config.primaryColor}; }`;
    this.shadow.appendChild(styleEl);

    this.els = createUI(this.shadow, this.config);
    this.bindEvents();

    // Fetch location and weather in background
    this.fetchLocationAndWeather();
  }

  bindEvents() {
    const { bubble, closeBtn, sendBtn, input, retryBtn, panel } = this.els;

    // Bubble click: open chat or close if already open
    bubble.addEventListener('click', () => {
      if (panel.classList.contains('open')) {
        // Close panel if open
        panel.classList.remove('open');
      } else {
        // Open chat if closed
        this.openChat();
      }
    });

    // Close button: show feedback on first click, close on second click or if feedback shown
    closeBtn.addEventListener('click', () => {
      if (this.feedbackShown) {
        // If feedback already shown, close the chat
        this.closeChatNow();
      } else {
        // Show feedback on first close attempt
        this.showFeedback();
        this.feedbackShown = true;
      }
    });
    sendBtn.addEventListener('click', () => this.handleSend());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });
    retryBtn.addEventListener('click', () => {
      this.hideError();
      if (this.pendingMessage) {
        this.sendUserMessage(this.pendingMessage);
      }
    });

    // Watch for manual class changes (for debugging/testing)
    this.watchWeatherClassChanges(panel);
  }

  watchWeatherClassChanges(panel) {
    const observer = new MutationObserver(() => {
      const hasRainy = panel.classList.contains('weather-rainy');
      if (hasRainy) {
        this.startRainAnimation();
      } else {
        this.stopRainAnimation();
      }
    });

    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
  }

  async openChat() {
    this.els.panel.classList.add('open');
    if (!this.sessionId) {
      await this.ensureSession();
    }
    if (!this.welcomeShown) {
      const welcome = this.generateWelcomeMessage();
      appendMessage(this.els.messages, welcome, 'bot');
      this.showQuickReplies(welcome);
      this.welcomeShown = true;
      this.applyWeatherTheme();
    }
  }

  async ensureSession() {
    const existing = getCookie(COOKIE_NAME);
    if (existing) {
      try {
        const result = await this.api.validateSession(existing);
        if (result.valid) {
          this.sessionId = existing;
          setCookie(COOKIE_NAME, existing, COOKIE_MAX_AGE);
          await this.loadHistory();
          return;
        }
      } catch {
        /* expired or invalid — create new */
      }
    }
    await this.createNewSession();
  }

  async createNewSession() {
    const { session_id } = await this.api.createSession();
    this.sessionId = session_id;
    setCookie(COOKIE_NAME, session_id, COOKIE_MAX_AGE);
    clearMessages(this.els.messages);
    this.welcomeShown = false;
    this.feedbackShown = false;
  }

  async loadHistory() {
    try {
      const { messages } = await this.api.getHistory(this.sessionId);
      clearMessages(this.els.messages);
      this.els.quickReplies.innerHTML = '';
      this.els.quickReplies.style.display = 'none';

      if (messages?.length) {
        this.welcomeShown = true;

        // Ensure location/weather is loaded so we can substitute the welcome message
        if (!this.weatherLoaded) {
          let count = 0;
          while (!this.weatherLoaded && count < 15) {
            await new Promise((r) => setTimeout(r, 100));
            count++;
          }
        }

        for (let i = 0; i < messages.length; i++) {
          const m = messages[i];
          const type = m.response_type === 'user' ? 'user' : 'bot';
          const isFileUpload = Boolean(m.file_name);

          let text = m.message_text;
          // Intercept the default database welcome message and replace it with the dynamic one
          if (i === 0 && type === 'bot' && text.includes('SAATHI')) {
            text = this.generateWelcomeMessage();
          }

          appendMessage(
            this.els.messages,
            isFileUpload ? m.file_name : text,
            type,
            isFileUpload
              ? {
                  isFileUpload,
                  fileName: m.file_name,
                  mimeType: m.file_mime_type,
                  attachmentUrl: this.api.getAttachmentUrl(this.sessionId, m.id),
                }
              : {}
          );
        }

        // Show quick replies based on last bot message (if any)
        const lastMessage = messages[messages.length - 1];
        if (lastMessage && lastMessage.response_type === 'bot') {
          this.showQuickReplies(lastMessage.message_text);
        }
        this.applyWeatherTheme();
      }
    } catch (err) {
      console.warn('[loadHistory] failed, recreating session', err);
      await this.createNewSession();
    }
  }

  async handleSend() {
    const text = this.els.input.value.trim();
    if (!text || text.length > 500) return;

    this.els.input.value = '';
    this.els.sendBtn.disabled = true;

    // Hide quick replies when user sends a message
    this.els.quickReplies.style.display = 'none';

    if (!this.sessionId) {
      await this.ensureSession();
    }

    await this.sendUserMessage(text);
    this.els.sendBtn.disabled = false;
  }

  async sendUserMessage(text) {
    this.pendingMessage = text;
    appendMessage(this.els.messages, text, 'user');
    showTyping(this.els.messages);
    this.hideError();

    try {
      const result = await this.api.sendMessage(this.sessionId, text);
      hideTyping(this.els.messages);
      this.appendBotResponse(result);
      this.pendingMessage = null;
    } catch (err) {
      hideTyping(this.els.messages);
      if (err.status === 410) {
        await this.createNewSession();
        const welcome = this.generateWelcomeMessage();
        appendMessage(this.els.messages, welcome, 'bot');
        this.welcomeShown = true;
        this.applyWeatherTheme();
        return this.sendUserMessage(text);
      }
      this.showError('Failed to send message. Please try again.');
    }
  }

  appendBotResponse(result) {
    appendMessage(this.els.messages, result.response, 'bot', {
      askUpload: Boolean(result.ask_upload),
      onUpload: result.ask_upload ? (file) => this.handleFileUpload(file) : undefined,
    });

    // Show quick replies based on bot message content
    this.showQuickReplies(result.response);
  }

  async handleFileUpload(file) {
    if (!this.sessionId) {
      await this.ensureSession();
    }

    const previewUrl = URL.createObjectURL(file);
    const fileMessage = appendMessage(this.els.messages, file.name, 'user', {
      isFileUpload: true,
      fileName: file.name,
      mimeType: file.type,
      attachmentUrl: previewUrl,
      revokeAttachmentUrlOnClose: false,
    });
    showTyping(this.els.messages);
    this.hideError();

    try {
      const result = await this.api.uploadFile(this.sessionId, file);
      if (result.file_message?.id) {
        const attachment = fileMessage.querySelector('.file-attachment');
        if (attachment) {
          attachment.dataset.attachmentUrl = this.api.getAttachmentUrl(
            this.sessionId,
            result.file_message.id
          );
        }
        URL.revokeObjectURL(previewUrl);
      }
      hideTyping(this.els.messages);
      this.appendBotResponse(result);
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      hideTyping(this.els.messages);
      if (err.status === 410) {
        await this.createNewSession();
        const welcome = this.generateWelcomeMessage();
        appendMessage(this.els.messages, welcome, 'bot');
        this.welcomeShown = true;
        this.applyWeatherTheme();
        throw new Error('Session expired. Please try again.');
      }
      throw err;
    }
  }

  showError(msg) {
    this.els.errorText.textContent = msg;
    this.els.errorBanner.style.display = 'flex';
  }

  hideError() {
    this.els.errorBanner.style.display = 'none';
  }

  async fetchLocationAndWeather() {
    // SAATHI: no location lookup or weather calls. Officers' IP/location must not be sent
    // to outside services, and the panel keeps one plain official theme.
    this.weatherLoaded = true;
    this.applyWeatherTheme();
  }

  getWeatherTheme() {
    if (!this.weatherData) {
      const month = new Date().getMonth();
      if (month === 11 || month === 0 || month === 1) return 'snowy';
      if (month >= 2 && month <= 4) return 'spring';
      if (month >= 6 && month <= 8) return 'rainy';
      return 'sunny';
    }

    const condition = this.weatherData.condition?.toLowerCase() || '';
    const temp = this.weatherData.temp;
    const month = new Date().getMonth();

    if (condition.includes('rain') || condition.includes('drizzle') || condition.includes('shower')) {
      return 'rainy';
    }
    if (condition.includes('snow') || condition.includes('sleet') || condition.includes('blizzard')) {
      return 'snowy';
    }
    if (condition.includes('thunderstorm') || condition.includes('thunder')) {
      return 'thunderstorm';
    }
    if (condition.includes('cloud') || condition.includes('overcast') || condition.includes('mist') || condition.includes('fog') || condition.includes('haze')) {
      return 'cloudy';
    }
    if (temp < 15) {
      return 'snowy';
    }
    if (month >= 1 && month <= 3) {
      return 'spring';
    }
    return 'sunny';
  }

  generateWelcomeMessage() {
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

  applyWeatherTheme() {
    if (!this.els?.panel) return;

    // Remove existing weather classes from panel
    this.els.panel.classList.remove(
      'weather-sunny',
      'weather-cloudy',
      'weather-rainy',
      'weather-snowy',
      'weather-thunderstorm',
      'weather-spring'
    );

    // SAATHI uses a single plain theme (no seasonal/weather effects).
    this.stopRainAnimation();
  }

  // Test method: force rainy theme for debugging
  forceRainyTheme() {
    if (!this.els?.panel) return;
    this.els.panel.classList.remove('weather-sunny', 'weather-cloudy', 'weather-snowy', 'weather-thunderstorm', 'weather-spring');
    this.els.panel.classList.add('weather-rainy');
    this.startRainAnimation();
  }

  startRainAnimation() {
    if (this.rainInterval) return; // Already running

    if (!this.els?.weatherParticles) return;

    this.els.weatherParticles.innerHTML = '';

    const createRaindrop = () => {
      const raindrop = document.createElement('div');
      raindrop.className = 'raindrop';
      raindrop.style.left = Math.random() * 100 + '%';
      const duration = Math.random() * 1 + 0.8; // 0.8-1.8 seconds - faster
      raindrop.style.animationDuration = duration + 's';
      this.els.weatherParticles.appendChild(raindrop);

      setTimeout(() => {
        raindrop.remove();
      }, duration * 1000);
    };

    // Create initial raindrops
    for (let i = 0; i < 6; i++) {
      setTimeout(() => createRaindrop(), i * 50);
    }

    // Keep creating new raindrops - more frequently
    this.rainInterval = setInterval(createRaindrop, 80);
  }

  stopRainAnimation() {
    if (this.rainInterval) {
      clearInterval(this.rainInterval);
      this.rainInterval = null;
    }

    if (this.els?.weatherParticles) {
      this.els.weatherParticles.innerHTML = '';
    }
  }

  getQuickReplies(botMessage) {
    if (!botMessage) return null;

    const msg = botMessage.toLowerCase();

    // CHECK SPECIFIC INPUT REQUESTS FIRST (highest priority)
    if (msg.includes('your name') ||
        msg.includes('email address')) {
      return null; // No quick replies for direct input
    }

    // Welcome/Initial greeting - show sample officer questions (lowest priority)
    if (msg.includes('how can i') || msg.includes('welcome') || msg.includes('saathi')) {
      return [
        'What is the procedure to register a zero FIR?',
        'How many FIRs were registered in Ahmedabad last month?',
        'Show the latest circular on cyber crime complaints'
      ];
    }

    return null; // No quick replies for other messages
  }

  showQuickReplies(botMessage) {
    const container = this.els.quickReplies;
    const quickReplies = this.getQuickReplies(botMessage);

    // Hide if no quick replies applicable
    if (!quickReplies || quickReplies.length === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    container.innerHTML = '';
    quickReplies.forEach((reply) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-reply-btn';
      btn.textContent = reply;
      btn.addEventListener('click', () => {
        this.els.input.value = reply;
        this.handleSend();
      });
      container.appendChild(btn);
    });

    container.style.display = 'flex';
  }

  showFeedback() {
    const container = this.els.messages;
    const feedbackDiv = document.createElement('div');
    feedbackDiv.className = 'feedback-widget';

    const label = document.createElement('div');
    label.className = 'feedback-label';
    label.textContent = 'How was your experience?';

    const emojisDiv = document.createElement('div');
    emojisDiv.className = 'feedback-emojis';

    const emojis = [
      { emoji: '😞', rating: 1, label: 'Bad' },
      { emoji: '😕', rating: 2, label: 'Poor' },
      { emoji: '😐', rating: 3, label: 'Ok' },
      { emoji: '😊', rating: 4, label: 'Good' },
      { emoji: '😍', rating: 5, label: 'Excellent' }
    ];

    emojis.forEach(({ emoji, rating, label: emojiLabel }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emoji-btn';
      btn.title = emojiLabel;
      btn.innerHTML = emoji;
      btn.dataset.rating = rating;
      btn.addEventListener('click', () => this.submitFeedback(rating));
      emojisDiv.appendChild(btn);
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'feedback-skip-btn';
    skipBtn.textContent = 'Skip';
    skipBtn.addEventListener('click', () => this.closeChatNow());

    feedbackDiv.appendChild(label);
    feedbackDiv.appendChild(emojisDiv);
    feedbackDiv.appendChild(skipBtn);
    container.appendChild(feedbackDiv);
    container.scrollTop = container.scrollHeight;
  }

  closeChatNow() {
    this.els.panel.classList.remove('open');
  }

  async submitFeedback(rating) {
    try {
      await this.api.submitFeedback(this.sessionId, rating);
      const feedbackWidget = this.els.messages.querySelector('.feedback-widget');
      if (feedbackWidget) {
        feedbackWidget.innerHTML = '<div class="feedback-thanks">Thank you for your feedback! 🙏</div>';
      }
      setTimeout(() => {
        this.els.panel.classList.remove('open');
      }, 1500);
    } catch (err) {
      console.error('Failed to submit feedback:', err);
    }
  }
}

const ChatbotWidget = new ChatbotWidgetClass();

export default {
  init: (config) => ChatbotWidget.init(config),
  forceRainyTheme: () => ChatbotWidget.forceRainyTheme(),
};

if (typeof window !== 'undefined') {
  window.ChatbotWidget = {
    init: (config) => ChatbotWidget.init(config),
    forceRainyTheme: () => ChatbotWidget.forceRainyTheme(),
  };
}
