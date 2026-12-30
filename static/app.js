(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = {
    data: null,
    page: 'chat',
    currentMode: 'roleplay',
    chatLoadRequest: 0,
    modeSwitchRequest: 0,
    memory: null,
    chatUsage: null,
    gameState: null,
    gameStateLoadRequest: 0,
    chatId: null,
    chat: null,
    messages: [],
    messageHistory: { hasMore: false, loading: false },
    restoreMessageScroll: null,
    providerId: '',
    apiEditId: null,
    apiDraft: null,
    sending: false,
    activeSend: null,
    inspectorVisible: true,
    inspectorPreferenceRequest: 0,
    pageRenderSequence: 0,
  };

  const templates = {
    openai: {
      name: 'OpenAI', protocol: 'openai', base_url: 'https://api.openai.com/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: true,
    },
    openrouter: {
      name: 'OpenRouter', protocol: 'openai', base_url: 'https://openrouter.ai/api/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: { 'HTTP-Referer': 'http://127.0.0.1:8765', 'X-OpenRouter-Title': 'Ember RPG' }, params: {}, enabled: true, stream_usage: false,
    },
    deepseek: {
      name: 'DeepSeek', protocol: 'openai', base_url: 'https://api.deepseek.com',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: true,
    },
    anthropic: {
      name: 'Anthropic', protocol: 'anthropic', base_url: 'https://api.anthropic.com/v1',
      request_path: '/messages', models_path: '/models', auth_mode: 'x-api-key', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    gemini: {
      name: 'Google Gemini', protocol: 'gemini', base_url: 'https://generativelanguage.googleapis.com/v1beta',
      request_path: '/models/{model}:generateContent', models_path: '/models', auth_mode: 'google-api-key', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    groq: {
      name: 'Groq', protocol: 'openai', base_url: 'https://api.groq.com/openai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    mistral: {
      name: 'Mistral', protocol: 'openai', base_url: 'https://api.mistral.ai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    together: {
      name: 'Together AI', protocol: 'openai', base_url: 'https://api.together.ai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    fireworks: {
      name: 'Fireworks AI', protocol: 'openai', base_url: 'https://api.fireworks.ai/inference/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    sambanova: {
      name: 'SambaNova', protocol: 'openai', base_url: 'https://api.sambanova.ai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    siliconflow: {
      name: 'SiliconFlow', protocol: 'openai', base_url: 'https://api.siliconflow.com/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    cerebras: {
      name: 'Cerebras', protocol: 'openai', base_url: 'https://api.cerebras.ai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    xai: {
      name: 'xAI / Grok', protocol: 'openai', base_url: 'https://api.x.ai/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'bearer', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    lmstudio: {
      name: 'LM Studio (local)', protocol: 'openai', base_url: 'http://127.0.0.1:1234/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'none', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    vllm: {
      name: 'vLLM (local)', protocol: 'openai', base_url: 'http://127.0.0.1:8000/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'none', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    ollama: {
      name: 'Ollama (local)', protocol: 'openai', base_url: 'http://127.0.0.1:11434/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'none', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
    custom: {
      name: 'Custom endpoint', protocol: 'openai', base_url: 'http://127.0.0.1:1234/v1',
      request_path: '/chat/completions', models_path: '/models', auth_mode: 'none', model: '',
      headers: {}, params: {}, enabled: true, stream_usage: false,
    },
  };

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const type = response.headers.get('content-type') || '';
    const body = type.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) {
      const message = typeof body === 'string' ? body : (body.detail || body.message || `HTTP ${response.status}`);
      throw new Error(message);
    }
    return body;
  }

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);

  function markdown(value) {
    const source = esc(value);
    const blocks = source.split(/\n{2,}/).map((part) => {
      let html = part
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/^&gt;\s?(.+)$/gm, '<blockquote>$1</blockquote>')
        .replace(/\n/g, '<br>');
      return `<p>${html}</p>`;
    });
    return blocks.join('');
  }

  const STREAM_REVEAL_CHARS_PER_SECOND = 58;
  const STREAM_REVEAL_FRAME_MS = 50;

  function createMessageRevealer(message) {
    let pending = [];
    let timer = null;
    let lastTick = 0;
    let budget = 0;
    let lastPauseAtLength = -1;
    let cancelled = false;
    let finishRequested = false;
    let resolveFinish = null;

    const schedule = (delay = STREAM_REVEAL_FRAME_MS, resetClock = false) => {
      if (timer !== null || cancelled) return;
      timer = setTimeout(() => {
        if (resetClock) lastTick = performance.now();
        tick();
      }, delay);
    };

    const tick = () => {
      timer = null;
      if (cancelled) return;
      const now = performance.now();
      const elapsed = lastTick ? Math.min(120, now - lastTick) : 20;
      lastTick = now;
      budget += elapsed * STREAM_REVEAL_CHARS_PER_SECOND / 1000;
      const count = Math.min(pending.length, Math.floor(budget));
      if (count > 0) {
        const part = pending.splice(0, count).join('');
        message.revealedContent = (message.revealedContent || '') + part;
        budget -= count;
        updateLastAssistant(message);
      }

      if (pending.length) {
        const last = message.revealedContent.slice(-1);
        const pause = '.!?…'.includes(last) ? 92 : ',;:'.includes(last) ? 48 : last === '\n' ? 32 : 20;
        if (pause > 20 && message.revealedContent.length !== lastPauseAtLength) {
          lastPauseAtLength = message.revealedContent.length;
          budget = 0;
          schedule(pause, true);
        } else {
          schedule(STREAM_REVEAL_FRAME_MS);
        }
      } else if (finishRequested) {
        message.revealedContent = message.content || message.revealedContent || '';
        updateLastAssistant(message);
        const resolve = resolveFinish;
        resolveFinish = null;
        resolve?.();
      }
    };

    return {
      append(text) {
        if (!text || cancelled) return;
        pending.push(...Array.from(String(text)));
        schedule();
      },
      replace(text) {
        if (cancelled) return;
        pending = Array.from(String(text || ''));
        message.revealedContent = '';
        budget = 0;
        lastTick = 0;
        lastPauseAtLength = -1;
        updateLastAssistant(message);
        schedule(16);
      },
      finish() {
        finishRequested = true;
        if (cancelled) return Promise.resolve();
        if (!pending.length) {
          message.revealedContent = message.content || message.revealedContent || '';
          updateLastAssistant(message);
          return Promise.resolve();
        }
        schedule();
        return new Promise((resolve) => { resolveFinish = resolve; });
      },
      cancel() {
        cancelled = true;
        pending = [];
        if (timer !== null) clearTimeout(timer);
        timer = null;
        const resolve = resolveFinish;
        resolveFinish = null;
        resolve?.();
      },
    };
  }

  async function writeClipboard(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // Fall back to the selection-based API for restricted browser contexts.
      }
    }
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    field.style.top = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (!copied) throw new Error('Буфер обмена недоступен в этом окне браузера.');
  }

  function toast(message, kind = 'success') {
    const node = document.createElement('div');
    node.className = `toast${kind === 'error' ? ' error' : ''}`;
    node.textContent = message;
    $('#toast-root').append(node);
    setTimeout(() => node.remove(), 3900);
  }

  function applyAppPreferences() {
    const settings = state.data?.settings || {};
    const root = document.documentElement;
    root.dataset.animations = settings.ui_animations === 'false' ? 'off' : 'on';
    root.dataset.density = settings.ui_density === 'compact' ? 'compact' : 'comfortable';
    root.dataset.chatSize = ['small', 'normal', 'large'].includes(settings.chat_text_size)
      ? settings.chat_text_size : 'normal';
  }

  function syncInspectorPanel() {
    const shell = $('#app-shell');
    const inspector = $('#inspector');
    const globalToggle = $('#toggle-inspector');
    const chatToggle = $('#chat-context-button');
    const reopenToggle = $('#inspector-reopen');
    const activePage = state.page === 'chat';
    const visible = activePage && state.inspectorVisible;
    shell?.classList.toggle('inspector-open', visible);
    shell?.classList.toggle('inspector-collapsed', !visible);
    if (inspector) {
      inspector.setAttribute('aria-hidden', String(!visible));
      if (visible) inspector.removeAttribute('inert');
      else inspector.setAttribute('inert', '');
    }
    if (globalToggle) {
      globalToggle.hidden = !activePage;
      globalToggle.classList.toggle('is-collapsed', !visible);
      globalToggle.setAttribute('aria-controls', 'inspector');
      globalToggle.setAttribute('aria-expanded', String(visible));
      globalToggle.title = visible ? 'Скрыть контекст сцены' : 'Показать контекст сцены';
      globalToggle.setAttribute('aria-label', globalToggle.title);
    }
    if (chatToggle) {
      chatToggle.textContent = visible ? 'Скрыть контекст' : 'Показать контекст';
      chatToggle.classList.toggle('is-collapsed', !visible);
      chatToggle.setAttribute('aria-expanded', String(visible));
      chatToggle.setAttribute('aria-controls', 'inspector');
    }
    if (reopenToggle) {
      reopenToggle.hidden = !activePage || visible;
      reopenToggle.setAttribute('aria-expanded', String(visible));
      reopenToggle.title = 'Показать контекст сцены';
    }
  }

  async function setInspectorVisible(visible) {
    const next = !!visible;
    if (state.inspectorVisible === next) return;
    state.inspectorVisible = next;
    syncInspectorPanel();
    if (!state.data) return;
    const requestId = ++state.inspectorPreferenceRequest;
    const previous = state.data.settings.context_panel_default;
    state.data.settings.context_panel_default = String(next);
    try {
      const settings = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ values: { context_panel_default: next } }),
      });
      if (requestId === state.inspectorPreferenceRequest) state.data.settings = settings;
    } catch (error) {
      if (requestId === state.inspectorPreferenceRequest) {
        state.inspectorVisible = previous !== 'false';
        state.data.settings.context_panel_default = previous ?? 'true';
        syncInspectorPanel();
        toast('Не удалось сохранить видимость контекстной панели: ' + error.message, 'error');
      }
    }
  }

  function animatePageTransition() {
    const content = $('#page-content');
    if (!content || document.documentElement.dataset.animations === 'off') return;
    content.classList.remove('page-enter');
    void content.offsetWidth;
    content.classList.add('page-enter');
  }

  function setPage(page) {
    state.page = page;
$$('.nav-item[data-page]').forEach((item) => item.classList.toggle('active', item.dataset.page === page));
    renderTopbar();
    renderPage();
    syncInspectorPanel();
  }

  function setModeMenu(open) {
    const root = $('#mode-switcher');
    const trigger = $('#active-mode-trigger');
    const menu = $('#active-mode-menu');
    if (!root || !trigger || !menu) return;
    root.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
    if (open) {
      requestAnimationFrame(() => menu.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true }));
    }
  }

  function renderTopbar() {
    const titles = {
      chat: state.currentMode === 'dnd' ? 'D&D · Сессии' : 'Roleplay · Сцены', characters: 'Персонажи', campaigns: 'Кампании', lore: 'База знаний',
      state: 'Игровое состояние', prompts: 'Промты', api: 'Подключения API', settings: 'Настройки',
    };
    $('#topbar-title').textContent = titles[state.page] || 'Рабочее пространство';
    const modeLabel = $('#active-mode-label');
    if (modeLabel) modeLabel.textContent = state.currentMode === 'dnd' ? 'D&D / Dungeon Master' : 'Обычная ролевая игра';
    $$('#active-mode-menu [data-mode-option]').forEach((option) => {
      const active = option.dataset.modeOption === state.currentMode;
      option.setAttribute('aria-selected', String(active));
      option.classList.toggle('active', active);
    });
    const select = $('#active-provider');
    const providers = state.data?.providers || [];
    select.innerHTML = `<option value="">${providers.length ? 'Выбрать API' : 'Нет подключения'}</option>` + providers
      .filter((p) => p.enabled)
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.model ? ` · ${esc(p.model)}` : ''}</option>`).join('');
    const modeDefault = state.data?.mode_settings?.[state.currentMode]?.provider_id || '';
    const requested = state.chat?.provider_id || state.providerId || modeDefault;
    if (requested && providers.some((p) => p.id === requested && p.enabled)) { state.providerId = requested; select.value = requested; }
    else { const preferred = providers.find((p) => p.enabled && p.id === modeDefault) || providers.find((p) => p.enabled); if (preferred) { state.providerId = preferred.id; select.value = preferred.id; } else { state.providerId = ''; select.value = ''; } }
    const active = providers.find((p) => p.id === state.providerId);
    $('#connection-led').classList.toggle('connected', !!(active && active.enabled));
    $('#api-status-dot').classList.toggle('connected', providers.some((p) => p.enabled));
  }

  function renderSidebar() {
    if (!state.data) return;
    $('#characters-count').textContent = state.data.characters.length;
    $('#campaigns-count').textContent = state.data.campaigns.length;
    const search = ($('#scene-search').value || '').trim().toLowerCase();
    const chats = state.data.chats.filter((chat) => (chat.mode || 'roleplay') === state.currentMode && `${chat.title} ${chat.character_name || ''} ${chat.campaign_name || ''}`.toLowerCase().includes(search));
    const railTitle = $('#rail-heading-title');
    if (railTitle) railTitle.textContent = state.currentMode === 'dnd' ? 'Кампании' : 'Сцены';
    $('#chat-list').innerHTML = chats.length ? chats.map((chat) => `
      <button class="chat-list-item${chat.id === state.chatId ? ' active' : ''}" data-chat-id="${esc(chat.id)}">
        <div class="chat-item-title">${esc(chat.title)}</div>
        <div class="chat-item-sub"><span>${esc(chat.character_name || chat.campaign_name || 'Свободная сцена')}</span></div>
      </button>`).join('') : `<div class="inspector-empty">${search ? 'Ничего не найдено.' : 'Пока нет сохранённых сцен.'}</div>`;
  }

  function renderPage() {
    if (!state.data) return;
    const renderSequence = ++state.pageRenderSequence;
    const pageName = state.page;
    renderSidebar();
    const pages = {
      chat: renderChatPage,
      state: renderStatePage,
      characters: renderCharactersPage,
      campaigns: renderCampaignsPage,
      lore: renderLorePage,
      prompts: renderPromptsPage,
      api: renderApiPage,
      settings: renderSettingsPage,
    };
    let result;
    try {
      result = (pages[pageName] || renderChatPage)();
    } catch (error) {
      toast('Не удалось открыть раздел: ' + error.message, 'error');
      return;
    }
    syncInspectorPanel();
    const finishTransition = () => {
      if (renderSequence === state.pageRenderSequence && pageName === state.page) {
        animatePageTransition();
      }
    };
    if (result && typeof result.then === 'function') {
      Promise.resolve(result).then(finishTransition).catch((error) => {
        if (renderSequence === state.pageRenderSequence && pageName === state.page) {
          toast('Не удалось загрузить раздел: ' + error.message, 'error');
        }
      });
    } else {
      finishTransition();
    }
  }

  function currentCharacter() {
    return state.data.characters.find((item) => item.id === state.chat?.character_id) || null;
  }

  function currentCampaign() {
    return state.data.campaigns.find((item) => item.id === state.chat?.campaign_id) || null;
  }

  function renderChatPage() {
    const chat = state.chat;
    const character = currentCharacter();
    const campaign = currentCampaign();
    const provider = state.data.providers.find((p) => p.id === state.providerId);
    $('#page-content').innerHTML = `
      <section class="chat-page">
        <div class="chat-heading">
          <div><h1>${esc(chat?.title || (state.currentMode === 'dnd' ? 'Новая D&D сессия' : 'Новая сцена'))}</h1><p>${esc([character?.subtitle || character?.name, campaign?.name].filter(Boolean).join(' · ') || (state.currentMode === 'dnd' ? 'Dungeon Master · игровая сессия' : 'Свободная ролевая сцена'))}</p></div>
          <div class="chat-heading-actions">
            <button class="subtle-button" id="chat-context-button" aria-expanded="${state.inspectorVisible}">${state.inspectorVisible ? 'Скрыть контекст' : 'Показать контекст'}</button>
            <button class="subtle-button" id="chat-export-button" title="Скачать всю переписку в Markdown" aria-label="Экспорт сцены в Markdown">Экспорт .md</button>
            <button class="danger-quiet-button" id="chat-delete-button" title="Удалить эту сцену" aria-label="Удалить эту сцену"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6h11M8 6V4.5h4V6m2.5 0-.7 10H6.2L5.5 6m3 2.5v5m3-5v5"/></svg></button>
          </div>
        </div>
        <div class="message-stream" id="message-stream">
          ${state.messageHistory.hasMore ? `<div class="history-load-wrap"><button type="button" class="history-load-button" id="load-older-messages" ${state.messageHistory.loading ? 'disabled' : ''}>${state.messageHistory.loading ? 'Загружаем…' : 'Показать предыдущие сообщения'}</button></div>` : ''}
          ${state.messages.length ? state.messages.map(renderMessage).join('') : `
            <div class="empty-chat"><h2>Сцена пока пуста</h2>
              <p>Напиши первое сообщение, чтобы начать. Персонажа и мир можно добавить сейчас или позже.</p>
              <div class="empty-actions"><button class="secondary-button" id="empty-api">Настроить API</button><button class="secondary-button" id="empty-character">Создать персонажа</button></div>
            </div>`}
        </div>
        <div class="composer-wrap">
          <form class="composer-inner" id="composer-form">
            <textarea id="message-input" rows="2" placeholder="${state.currentMode === 'dnd' ? 'Опиши попытку персонажа, задай вопрос мастеру или продолжи приключение…' : 'Опиши действие, задай вопрос или продолжи сцену…'} (${state.data.settings.send_on_enter === 'false' ? 'Ctrl+Enter — отправить' : 'Enter — отправить'}, Shift+Enter — новая строка)"></textarea>
            <div class="composer-tools">
              <button type="button" class="tool-button" id="roll-button" ${state.currentMode === 'dnd' && state.data.mode_settings?.dnd?.auto_dice_checks !== false ? 'hidden' : ''}>⚄ Бросок кубика</button>
              <button type="button" class="tool-button" id="prompt-preview-button">Промты активны: ${state.data.prompts.filter((p) => p.enabled).length}</button>
              <span class="composer-hint">${provider ? esc(provider.name) + (provider.model ? ` / ${esc(provider.model)}` : '') : 'API не выбран'}</span>
              <button type="button" class="stop-button" id="stop-generation" ${state.sending ? '' : 'hidden'}>Остановить</button>
              <button class="send-button" type="submit" id="send-button" aria-label="Отправить" ${state.sending ? 'hidden' : ''}>↑</button>
            </div>
          </form>
        </div>
      </section>`;
    syncInspectorPanel();
    renderInspector();
    bindChatEvents();
    $$('[data-original-toggle]').forEach((button) => button.addEventListener('click', () => {
      const message = state.messages.find((item) => item.id === button.dataset.originalToggle);
      const textNode = button.closest('.message')?.querySelector('.message-text');
      if (!message?.original_content || !textNode) return;
      const showingOriginal = button.dataset.showOriginal !== 'true';
      textNode.innerHTML = markdown(showingOriginal ? message.original_content : message.content);
      button.dataset.showOriginal = String(showingOriginal);
      button.textContent = showingOriginal ? 'Показать перевод' : 'Показать оригинал';
    }));
    const stream = $('#message-stream');
    if (stream && state.restoreMessageScroll) {
      const restore = state.restoreMessageScroll;
      state.restoreMessageScroll = null;
      requestAnimationFrame(() => {
        if (stream.isConnected) stream.scrollTop = restore.top + stream.scrollHeight - restore.height;
      });
    } else if (stream) {
      stream.scrollTop = stream.scrollHeight;
    }
  }

  function messageAvatar(message) {
    if (message.role === 'user') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.3"/><path d="M5.5 19c.8-3.1 3.1-4.8 6.5-4.8s5.7 1.7 6.5 4.8"/></svg>';
    }
    if (message.model === 'Dice roller') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3.8 10.1 2.7a2 2 0 0 1 1.4 2.4l-2.7 10.2a2 2 0 0 1-2.4 1.4L4.3 17.8a2 2 0 0 1-1.4-2.4L5.6 5.2A2 2 0 0 1 8 3.8Z"/><path d="m8 8 .1.1M15.7 9.9v.1M8.2 14.7v.1m5.4 1.4v.1"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.1 2.8c.5 3.1 4.5 4.4 5.8 7.7 1.5 3.8-.8 8.2-5.8 9.1-4.1.7-7.5-2-7.5-6 0-2.6 1.4-4.7 3.7-6.7-.1 2.5.8 3.5 1.9 3.9.4-3.1 2.2-5.6 1.9-8Z"/><path d="M12.1 13.2c-1.7 1.1-2.1 2.3-1.8 3.4.3 1 1.1 1.5 2 1.4 1.1-.1 1.8-1 1.8-2 0-1.1-.7-2-2-2.8Z"/></svg>';
  }

  function renderMessage(message) {
    const isUser = message.role === 'user';
    const name = isUser ? (state.data.settings.user_name || 'Вы') : (message.model === 'Dice roller' ? 'Бросок кубика' : (currentCharacter()?.name || 'Рассказчик'));
    const isFailed = message.status === 'failed';
    const isInterrupted = message.status === 'interrupted';
    const isStreaming = message.status === 'streaming';
    const content = isStreaming ? (message.revealedContent || '') : (message.content || '');
    const contentMarkup = isStreaming
      ? (content ? markdown(content) + '<span class="typing-caret"></span>' : '<span class="typing-indicator" aria-label="Генерация ответа"><i></i><i></i><i></i></span>')
      : markdown(content);
    const canCopy = !!String(message.content || '').trim() && !isStreaming;
    const timestamp = state.data.settings.show_message_timestamps === 'true' && message.created_at
      ? (() => {
          const date = new Date(message.created_at);
          return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ru-RU', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
          }).format(date);
        })()
      : '';
    const timestampMarkup = timestamp
      ? `<time class="message-timestamp" datetime="${esc(message.created_at)}">${esc(timestamp)}</time>`
      : '';
    const copyButton = canCopy ? `<button class="message-copy" type="button" data-copy-id="${esc(message.id)}" title="Копировать сообщение" aria-label="Копировать сообщение"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="6" width="9" height="11" rx="1.5"/><path d="M12 6V4.5A1.5 1.5 0 0 0 10.5 3h-6A1.5 1.5 0 0 0 3 4.5v8A1.5 1.5 0 0 0 4.5 14H7"/></svg><span>Копировать</span></button>` : '';
    return `<article class="message ${isUser ? 'user' : 'assistant'}" data-message-id="${esc(message.id)}">
      <div class="message-avatar ${isUser ? 'message-avatar--user' : 'message-avatar--assistant'}">${messageAvatar(message)}</div>
      <div class="message-body"><div class="message-meta"><strong>${esc(name)}</strong><span>${isUser ? 'Игрок' : (isInterrupted ? 'Прервано' : (isFailed ? 'Ошибка' : (isStreaming ? 'Печатает…' : 'Сцена')))}</span>${!isUser && message.original_content ? `<button class="message-original-toggle" data-original-toggle="${esc(message.id)}">Показать оригинал</button>` : ''}${timestampMarkup}${copyButton}</div>
      <div class="message-text">${contentMarkup}</div>
      ${message.role === 'assistant' && (message.total_tokens || message.estimated_input_tokens) ? `<div class="message-usage">${message.total_tokens ? `${Number(message.input_tokens || 0).toLocaleString('ru-RU')} in · ${Number(message.output_tokens || 0).toLocaleString('ru-RU')} out · ${Number(message.total_tokens).toLocaleString('ru-RU')} tokens${Number(message.cached_tokens || 0) ? ` · cache read ${Number(message.cached_tokens).toLocaleString('ru-RU')}` : ''}${Number(message.cache_creation_tokens || 0) ? ` · cache write ${Number(message.cache_creation_tokens).toLocaleString('ru-RU')}` : ''} · API` : `≈${Number(message.estimated_input_tokens || 0).toLocaleString('ru-RU')} in · ≈${Number(message.estimated_output_tokens || 0).toLocaleString('ru-RU')} out · оценка`}</div>` : ''}
      ${isFailed ? '<div class="message-status">Генерация завершилась с ошибкой. Полученный до ошибки текст сохранён.</div>' : (isInterrupted ? '<div class="message-status">Генерация остановлена. Полученная часть ответа сохранена.</div>' : '')}</div>
    </article>`;
  }

  function renderInspector() {
    if (!state.chat) {
      $('#inspector-content').innerHTML = '<div class="inspector-empty">Создай сцену, чтобы увидеть её контекст.</div>';
      return;
    }
    const character = currentCharacter();
    const campaign = currentCampaign();
    const provider = state.data.providers.find((p) => p.id === state.providerId);
    const activeLore = state.data.lore.filter((entry) => entry.enabled).length;
    $('#inspector-content').innerHTML = `
      <div class="inspector-block"><div class="inspector-block-label">ПЕРСОНАЖ</div>
        ${character ? `<div class="inspector-card"><div class="inspector-card-title">${esc(character.name)}</div><div class="inspector-card-sub">${esc(character.subtitle || 'Карточка персонажа')}</div><div class="inspector-text">${esc(character.personality || character.description || 'Описание пока не добавлено.')}</div><button class="inspector-link" id="inspect-character">Открыть карточку ↗</button></div>` : '<div class="inspector-empty">К этой сцене не прикреплён персонаж.<br><button class="inspector-link" id="inspect-add-character">Добавить персонажа +</button></div>'}
      </div>
      <div class="inspector-block"><div class="inspector-block-label">МИР И КАМПАНИЯ</div>
        ${campaign ? `<div class="inspector-card"><div class="inspector-card-title">${esc(campaign.name)}</div><div class="inspector-card-sub">${esc(campaign.system)}</div><div class="inspector-text">${esc(campaign.setting || 'Описание мира не добавлено.')}</div><button class="inspector-link" id="inspect-campaign">Открыть кампанию ↗</button></div>` : '<div class="inspector-empty">Кампанию можно прикрепить при создании сцены.</div>'}
      </div>
      <div class="inspector-block"><div class="inspector-block-label">ТЕКУЩАЯ КОНФИГУРАЦИЯ</div>
        <div class="inspector-card">
          <div class="context-stat"><span>Модель</span><strong>${esc(provider?.model || 'Не выбрана')}</strong></div>
          <div class="context-stat"><span>Профиль API</span><strong>${esc(provider?.name || 'Нет')}</strong></div>
          <div class="context-stat"><span>Активный лор</span><strong>${activeLore} записей</strong></div>
          <div class="context-stat"><span>Сообщения загружены</span><strong>${state.messages.length}${state.messageHistory.hasMore ? '+' : ''}</strong></div>
        </div>
      </div>
      <div class="inspector-block"><div class="inspector-block-label">ПАМЯТЬ СЦЕНЫ</div><div class="inspector-card"><div class="inspector-text">${esc((state.memory?.summary || 'Сводка пока не создана. История сохраняется полностью; в запрос попадает только выбранная часть контекста.').slice(0,420))}</div><div class="context-stat"><span>Сводка</span><strong>${state.memory?.summary ? 'есть' : 'нет'}</strong></div><div class="context-stat"><span>Закреплённые факты</span><strong>${state.memory?.pinned_facts?.length || 0}</strong></div><div class="context-stat"><span>Токены на сводки</span><strong>${Number(state.memory?.summary_usage?.total_tokens || 0).toLocaleString('ru-RU')}</strong></div><button class="inspector-link" id="inspect-memory">Управлять памятью ↗</button></div></div>
      <div class="inspector-block"><div class="inspector-block-label">УЧЁТ ТОКЕНОВ</div><div class="inspector-card"><div class="context-stat"><span>Вход</span><strong>${Number(state.chatUsage?.input_tokens || 0).toLocaleString('ru-RU')}</strong></div><div class="context-stat"><span>Кешировано</span><strong>${Number(state.chatUsage?.cached_input_tokens || 0).toLocaleString('ru-RU')}</strong></div><div class="context-stat"><span>Запись в кеш</span><strong>${Number(state.chatUsage?.cache_creation_tokens || 0).toLocaleString('ru-RU')}</strong></div><div class="context-stat"><span>Выход</span><strong>${Number(state.chatUsage?.output_tokens || 0).toLocaleString('ru-RU')}</strong></div><div class="context-stat"><span>Сводки памяти</span><strong>${Number(state.chatUsage?.memory_total_tokens || 0).toLocaleString('ru-RU')}</strong></div><div class="context-stat"><span>Всего с памятью</span><strong>${Number(state.chatUsage?.total_tokens_including_memory || state.chatUsage?.total_tokens || 0).toLocaleString('ru-RU')}</strong></div>${(Number(state.chatUsage?.cost_usd || 0) + Number(state.chatUsage?.memory_cost_usd || 0)) > 0 ? `<div class="context-stat"><span>Стоимость с памятью</span><strong>$${(Number(state.chatUsage.cost_usd || 0) + Number(state.chatUsage.memory_cost_usd || 0)).toFixed(5)}</strong></div>` : ''}</div></div>
      <div class="inspector-block"><div class="inspector-block-label">ЗАМЕТКА</div><div class="inspector-empty">Лорбук добавляет в контекст только совпавшие записи. Старые реплики ищутся локально через BM25: редкие имена и детали получают больший вес, похожие фрагменты не дублируют друг друга. Поиск не вызывает отдельную нейросеть.</div></div>`;
    $('#inspect-character')?.addEventListener('click', () => { setPage('characters'); openCharacterModal(character); });
    $('#inspect-add-character')?.addEventListener('click', () => { setPage('characters'); openCharacterModal(); });
    $('#inspect-campaign')?.addEventListener('click', () => { setPage('campaigns'); openCampaignModal(campaign); });
    $('#inspect-memory')?.addEventListener('click', openMemoryModal);
  }

  function bindChatEvents() {
    $('#load-older-messages')?.addEventListener('click', () => {
      loadOlderMessages().catch((error) => toast(error.message, 'error'));
    });
    $('#composer-form')?.addEventListener('submit', (event) => { event.preventDefault(); sendCurrentMessage(); });
    $('#message-input')?.addEventListener('keydown', (event) => {
      const enterSends = state.data.settings.send_on_enter !== 'false';
      const shouldSend = event.key === 'Enter' && !event.shiftKey && !event.isComposing
        && (enterSends || event.ctrlKey || event.metaKey);
      if (shouldSend) { event.preventDefault(); sendCurrentMessage(); }
    });
    $('#message-input')?.addEventListener('input', (event) => {
      event.target.style.height = 'auto';
      event.target.style.height = `${Math.min(event.target.scrollHeight, 190)}px`;
    });
    $('#roll-button')?.addEventListener('click', () => {
      openDiceModal();
    });
    $('#prompt-preview-button')?.addEventListener('click', () => { setPage('prompts'); });
    $('#chat-context-button')?.addEventListener('click', () => {
      setInspectorVisible(!state.inspectorVisible);
    });
    $('#chat-export-button')?.addEventListener('click', () => {
      if (!state.chatId) return;
      const link = document.createElement('a');
      link.href = '/api/chats/' + encodeURIComponent(state.chatId) + '/export';
      link.download = '';
      document.body.append(link);
      link.click();
      link.remove();
    });
    $('#stop-generation')?.addEventListener('click', () => stopCurrentGeneration());
    $('#chat-delete-button')?.addEventListener('click', async () => {
      if (await confirmDestructive('Удалить сцену', 'Сцена и вся её переписка будут удалены без возможности восстановления.', { confirmLabel: 'Удалить сцену' })) {
        deleteCurrentChat().catch((error) => toast(error.message, 'error'));
      }
    });
    $('#empty-api')?.addEventListener('click', () => setPage('api'));
    $('#empty-character')?.addEventListener('click', () => { setPage('characters'); openCharacterModal(); });
    document.querySelectorAll('[data-copy-id]').forEach((button) => button.addEventListener('click', async () => {
      const message = state.messages.find((item) => item.id === button.dataset.copyId);
      if (!message?.content) return;
      const originalMarkup = button.innerHTML;
      try {
        await writeClipboard(message.content);
        button.classList.add('is-copied');
        button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-8"/></svg><span>Скопировано</span>';
        toast('Сообщение скопировано.');
        setTimeout(() => {
          if (button.isConnected) {
            button.innerHTML = originalMarkup;
            button.classList.remove('is-copied');
          }
        }, 1500);
      } catch (error) {
        toast(error.message || 'Не удалось скопировать сообщение.', 'error');
      }
    }));
  }


  function stopCurrentGeneration(options = {}) {
    const active = state.activeSend;
    if (!active) return;
    active.silentStop = !!options.silent;
    active.revealer?.cancel();
    if (active.message) {
      active.message.status = 'interrupted';
      if (!active.message.content) active.message.content = 'Генерация остановлена пользователем.';
    }
    state.activeSend = null;
    state.sending = false;
    active.controller.abort();
    if (!active.silentStop && state.chatId === active.chatId && state.page === 'chat') {
      renderPage();
    }
  }

  async function sendCurrentMessage() {
    if (state.sending || !state.chatId) return;
    const input = $('#message-input');
    const text = (input?.value || '').trim();
    if (!text) return;
    if (!state.providerId && !text.toLowerCase().startsWith('/roll')) {
      toast('Сначала выбери API-профиль в верхней панели.', 'error');
      setPage('api');
      return;
    }

    const requestChatId = state.chatId;
    const requestProviderId = state.providerId;
    const controller = new AbortController();
    const assistantMessage = {
      id: 'pending-' + Date.now(),
      role: 'assistant',
      content: '',
      status: 'streaming',
      model: '',
    };
    const revealer = createMessageRevealer(assistantMessage);
    const active = { controller, chatId: requestChatId, message: assistantMessage, revealer, silentStop: false };
    state.activeSend = active;
    state.sending = true;
    state.messages.push(
      { id: 'local-' + Date.now(), role: 'user', content: text, status: 'complete' },
      assistantMessage,
    );
    input.value = '';
    input.style.height = 'auto';
    renderChatPage();

    try {
      const response = await fetch('/api/chats/' + encodeURIComponent(requestChatId) + '/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, provider_id: requestProviderId || null }),
        signal: controller.signal,
      });
      if (!response.ok) {
        let error = 'HTTP ' + response.status;
        try {
          const body = await response.json();
          error = body.detail || error;
        } catch {}
        throw new Error(error);
      }
      if (!response.body) throw new Error('Потоковый ответ не поддерживается браузером.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let generated = '';
      let streamError = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const packets = buffer.split('\n\n');
        buffer = packets.pop() || '';
        for (const packet of packets) {
          const eventLine = packet.split('\n').find((line) => line.startsWith('event:')) || '';
          const dataLine = packet.split('\n').find((line) => line.startsWith('data:')) || '';
          if (!dataLine) continue;
          let payload;
          try { payload = JSON.parse(dataLine.slice(5).trim()); } catch { continue; }
          if (eventLine.includes('delta')) {
            generated += payload.text || '';
            assistantMessage.content = generated;
            revealer.append(payload.text || '');
          } else if (eventLine.includes('meta')) {
            assistantMessage.model = payload.model || assistantMessage.model;
          } else if (eventLine.includes('translation_start')) {
            toast(payload.message || 'Перевожу ответ…');
          } else if (eventLine.includes('translation_error')) {
            toast(payload.message || 'Не удалось перевести ответ.', 'error');
          } else if (eventLine.includes('translation')) {
            assistantMessage.original_content = generated;
            assistantMessage.content = payload.text || generated;
            generated = assistantMessage.content;
            revealer.replace(generated);
          } else if (eventLine.includes('status')) {
            const statusMessage = payload.message || 'Обновление памяти';
            toast(statusMessage, /не удалось|ошибка/i.test(statusMessage) ? 'error' : 'success');
          } else if (eventLine.includes('error')) {
            streamError = payload.message || 'Ошибка генерации';
          }
        }
      }
      if (streamError) throw new Error(streamError);
      // The provider stream is complete. Keep the paced reveal, but no longer
      // offer a stop action that would only interrupt already-saved output.
      active.providerFinished = true;
      const stopButton = $('#stop-generation');
      if (stopButton) stopButton.hidden = true;
      await revealer.finish();
      if (state.activeSend === active) {
        state.activeSend = null;
        state.sending = false;
      }
      if (state.chatId === requestChatId) {
        await loadChat(requestChatId, false);
        await loadBootstrap(false);
        if (state.chatId === requestChatId && state.page === 'chat') renderPage();
      }
    } catch (error) {
      const aborted = error?.name === 'AbortError' || controller.signal.aborted;
      if (aborted) revealer.cancel();
      else await revealer.finish();
      const local = state.chatId === requestChatId
        ? state.messages.find((item) => item.id === assistantMessage.id)
        : null;
      if (aborted) {
        if (local) {
          local.status = 'interrupted';
          if (!local.content) local.content = 'Генерация остановлена пользователем.';
        }
        if (state.activeSend === active) {
          state.activeSend = null;
          state.sending = false;
        }
        if (state.chatId === requestChatId && state.page === 'chat') renderPage();
        if (!active.silentStop && state.chatId === requestChatId) {
          toast('Генерация остановлена. Полученный текст сохранён.');
        }
      } else {
        if (local) {
          local.status = 'failed';
          local.content = (local.content ? local.content + '\n\n' : '') + 'Ошибка генерации: ' + error.message;
        }
        if (state.activeSend === active) {
          state.activeSend = null;
          state.sending = false;
        }
        if (state.chatId === requestChatId && state.page === 'chat') renderPage();
        toast(error.message, 'error');
      }
    } finally {
      if (state.activeSend === active) {
        state.activeSend = null;
        state.sending = false;
        if (state.chatId === requestChatId && state.page === 'chat') renderPage();
      }
    }
  }

  function updateLastAssistant(message) {
    const stream = $('#message-stream');
    const node = stream?.querySelector(`[data-message-id="${CSS.escape(message.id)}"] .message-text`);
    if (node) {
      const wasNearBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 120;
      const visible = message.revealedContent || '';
      node.innerHTML = visible
        ? markdown(visible) + '<span class="typing-caret"></span>'
        : '<span class="typing-indicator" aria-label="Генерация ответа"><i></i><i></i><i></i></span>';
      if (wasNearBottom) stream.scrollTop = stream.scrollHeight;
    }
  }

  async function loadOlderMessages() {
    if (state.messageHistory.loading || !state.messageHistory.hasMore || !state.chatId || !state.messages.length) return;
    const chatId = state.chatId;
    const before = state.messages[0].id;
    const stream = $('#message-stream');
    const viewport = { top: stream?.scrollTop || 0, height: stream?.scrollHeight || 0 };
    const button = $('#load-older-messages');
    state.messageHistory.loading = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Загружаем…';
    }
    try {
      const result = await api(
        `/api/chats/${encodeURIComponent(chatId)}/messages?before=${encodeURIComponent(before)}&limit=100`
      );
      if (state.chatId !== chatId || state.page !== 'chat') return;
      const knownIds = new Set(state.messages.map((message) => message.id));
      const older = (result.messages || []).filter((message) => !knownIds.has(message.id));
      state.messages = [...older, ...state.messages];
      state.messageHistory = { hasMore: !!result.has_more_messages, loading: false };
      state.restoreMessageScroll = viewport;
      renderPage();
    } catch (error) {
      if (button?.isConnected) {
        button.disabled = false;
        button.textContent = 'Не удалось загрузить. Повторить';
      }
      throw error;
    } finally {
      state.messageHistory.loading = false;
    }
  }

  async function loadChat(chatId, shouldRender = true) {
    if (!chatId) return;
    if (state.activeSend && state.activeSend.chatId !== chatId) {
      stopCurrentGeneration({ silent: true });
    }
    const requestId = ++state.chatLoadRequest;
    const result = await api(`/api/chats/${encodeURIComponent(chatId)}`);
    if (requestId !== state.chatLoadRequest) return;
    state.chatId = chatId;
    state.chat = result.chat;
    state.messages = result.messages;
    state.messageHistory = { hasMore: !!result.has_more_messages, loading: false };
    state.restoreMessageScroll = null;
    state.gameState = null;
    state.memory = result.memory || null;
    state.chatUsage = result.usage_totals || null;
    state.currentMode = result.chat.mode || 'roleplay';
    state.data.prompts = state.data.prompts_by_mode?.[state.currentMode] || [];
    const modeDefault = state.data.mode_settings?.[state.currentMode]?.provider_id || '';
    state.providerId = result.chat.provider_id || modeDefault || '';
    if (shouldRender) renderPage();
  }

  async function deleteCurrentChat() {
    if (!state.chatId) return;
    await api(`/api/chats/${encodeURIComponent(state.chatId)}`, { method: 'DELETE' });
    state.chatId = null; state.chat = null; state.messages = [];
    await loadBootstrap(false);
    const remaining = state.data.chats.find((chat) => (chat.mode || 'roleplay') === state.currentMode);
    if (remaining) await loadChat(remaining.id, false);
    else await createDefaultChat(state.currentMode);
    renderPage();
    toast('Сцена удалена.');
  }

  async function createDefaultChat(mode = state.currentMode) {
    const modeProvider = state.data.mode_settings?.[mode]?.provider_id || null;
    const chat = await api('/api/chats', { method: 'POST', body: JSON.stringify({ mode, character_id: null, campaign_id: null, provider_id: modeProvider }) });
    await loadBootstrap(false);
    if (state.currentMode === mode) await loadChat(chat.id, false);
    return chat;
  }

  function openMemoryModal() {
    if (!state.chatId) return;
    const memory = state.memory || { summary: '', pinned_facts: [] };
    openModal('Память этой сцены', `
      <form id="memory-form">
        <div class="modal-field"><label>Долгосрочная сводка</label><textarea name="summary" style="min-height:220px">${esc(memory.summary || '')}</textarea><span class="field-note">Краткая непрерывная память о событиях. Полная переписка не удаляется. Можно править вручную.</span></div>
        <div class="modal-field" style="margin-top:14px"><label>Закреплённые факты · по одному на строку</label><textarea name="pinned_facts" style="min-height:110px">${esc((memory.pinned_facts || []).join('\n'))}</textarea><span class="field-note">Сюда стоит заносить факты, которые нельзя потерять: возраст персонажа, важное обещание, постоянную травму, правила мира.</span></div>
        <div class="modal-footer"><button type="button" class="secondary-button" id="memory-cancel">Закрыть</button><button type="button" class="secondary-button" id="memory-summarize">Обновить сводку ИИ</button><button type="submit" class="primary-button">Сохранить память</button></div>
      </form>`, () => {
      $('#memory-cancel').addEventListener('click', closeModal);
      $('#memory-form').addEventListener('submit', async (event) => {
        event.preventDefault(); const form = new FormData(event.currentTarget);
        try {
          const result = await api(`/api/chats/${state.chatId}/memory`, { method: 'PUT', body: JSON.stringify({ summary: form.get('summary'), pinned_facts: String(form.get('pinned_facts') || '').split('\n').map(x => x.trim()).filter(Boolean) }) });
          state.memory = result.memory; closeModal(); renderInspector(); toast('Память сохранена.');
        } catch (error) { toast(error.message, 'error'); }
      });
      $('#memory-summarize').addEventListener('click', async () => {
        const button = $('#memory-summarize'); button.disabled = true; button.textContent = 'Собираю сводку…';
        try {
          const result = await api(`/api/chats/${state.chatId}/memory/summarize`, { method: 'POST' });
          if (result.result?.ok) { state.memory = result.memory; $('[name="summary"]', $('#memory-form')).value = result.memory.summary; toast(`Сводка обновлена. Обработано сообщений: ${result.result.summarized_messages}.`); }
          else toast(result.result?.message || 'Сводку не удалось создать.', 'error');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; button.textContent = 'Обновить сводку ИИ'; }
      });
    });
  }

  let modalReturnFocus = null;

  let modalCloseGuard = null;
  let modalBackdropDismiss = true;

  function openModal(title, body, onReady, options = {}) {
    modalCloseGuard = null;
    modalBackdropDismiss = options.dismissOnBackdrop !== false;
    modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    $('#modal-root').innerHTML = `<div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button class="modal-close" id="modal-close" aria-label="Закрыть">×</button></div><div class="modal-body">${body}</div></section></div>`;
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-backdrop').addEventListener('click', (event) => {
      if (modalBackdropDismiss && event.target.id === 'modal-backdrop') closeModal();
    });
    if (onReady) onReady();
    document.addEventListener('keydown', escapeModalOnce);
    requestAnimationFrame(() => {
      const firstField = $('#modal-root').querySelector('input:not([type="hidden"]),select,textarea,button:not(.modal-close)');
      firstField?.focus({ preventScroll: true });
    });
  }

  function escapeModalOnce(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') return;
    const modal = $('#modal-root .modal');
    if (!modal) return;
    const focusable = [...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  let modalDismissCallback = null;

  function closeModal() {
    if (modalCloseGuard && modalCloseGuard() === false) return;
    document.removeEventListener('keydown', escapeModalOnce);
    if (modalDismissCallback) {
      const dismiss = modalDismissCallback;
      modalDismissCallback = null;
      dismiss();
    }
    $('#modal-root').innerHTML = '';
    modalCloseGuard = null;
    modalBackdropDismiss = true;
    if (modalReturnFocus?.isConnected) modalReturnFocus.focus({ preventScroll: true });
    modalReturnFocus = null;
  }

  async function confirmDestructive(title, message, options = {}) {
    if (state.data?.settings?.confirm_before_delete === 'false') return true;
    return confirmInApp(title, message, options);
  }

  function confirmInApp(title, message, options = {}) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (accepted) => {
        if (settled) return;
        settled = true;
        modalDismissCallback = null;
        closeModal();
        resolve(accepted);
      };
      modalDismissCallback = () => {
        if (settled) return;
        settled = true;
        resolve(false);
      };
      const confirmClass = options.danger === false ? 'primary-button' : 'danger-button';
      openModal(title, `
        <div class="confirm-dialog">
          <p>${esc(message)}</p>
          <div class="modal-footer">
            <button type="button" class="secondary-button" id="confirm-cancel">Отмена</button>
            <button type="button" class="${confirmClass}" id="confirm-accept">${esc(options.confirmLabel || 'Подтвердить')}</button>
          </div>
        </div>`, () => {
        $('#confirm-cancel').addEventListener('click', () => finish(false));
        $('#confirm-accept').addEventListener('click', () => finish(true));
      });
    });
  }

  function openDiceModal() {
    openModal('Бросок кубика', `
      <form id="dice-form">
        <div class="modal-field">
          <label for="dice-expression">Формула броска</label>
          <input id="dice-expression" name="expression" value="1d20" placeholder="Например, 2d6 + 3" required autocomplete="off" spellcheck="false">
          <span class="field-note">Примеры: 1d20, 2d6+3, 4d8-1. Результат появится в истории сцены.</span>
        </div>
        <div class="modal-footer">
          <button type="button" class="secondary-button" id="dice-cancel">Отмена</button>
          <button type="submit" class="primary-button">Бросить</button>
        </div>
      </form>`, () => {
      $('#dice-cancel').addEventListener('click', closeModal);
      $('#dice-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const expression = String(new FormData(event.currentTarget).get('expression') || '').trim();
        if (!expression) return;
        closeModal();
        const input = $('#message-input');
        if (input) {
          input.value = `/roll ${expression}`;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          sendCurrentMessage();
        }
      });
    });
  }

  async function openNewSceneModal() {
    const characters = state.data.characters;
    const campaigns = state.data.campaigns;
    const providers = state.data.providers.filter((p) => p.enabled);
    openModal('Новая сцена', `
      <form id="new-scene-form">
        <div class="modal-form-grid">
          <div class="modal-field full"><label>Режим</label><select name="mode"><option value="roleplay" ${state.currentMode==='roleplay'?'selected':''}>Обычная ролевая игра</option><option value="dnd" ${state.currentMode==='dnd'?'selected':''}>D&amp;D / Dungeon Master</option></select></div>
          <div class="modal-field full"><label>Название сцены</label><input name="title" placeholder="Например, Встреча у старого моста"></div>
          <div class="modal-field"><label>Персонаж</label><select name="character_id"><option value="">Без персонажа</option>${characters.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
          <div class="modal-field"><label>Кампания / мир</label><select name="campaign_id"><option value="">Свободная сцена</option>${campaigns.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
          <div class="modal-field full"><label>API-профиль</label><select name="provider_id"><option value="">Выбрать позже</option>${providers.map((p) => `<option value="${esc(p.id)}" ${p.id === state.providerId ? 'selected' : ''}>${esc(p.name)} · ${esc(p.model || 'модель не указана')}</option>`).join('')}</select></div>
        </div>
        <div class="modal-footer"><button type="button" class="secondary-button" id="new-scene-cancel">Отмена</button><button class="primary-button" type="submit">Создать сцену</button></div>
      </form>`, () => {
      $('#new-scene-cancel').addEventListener('click', closeModal);
      $('#new-scene-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        try {
          const chat = await api('/api/chats', { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) });
          closeModal(); await loadBootstrap(false); await loadChat(chat.id); toast('Сцена создана.');
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  }


  async function renderStatePage() {
    syncInspectorPanel();
    const chatId = state.chatId;
    if (!chatId) {
      $('#page-content').innerHTML = `<div class="page-wrap"><div class="empty-library"><strong>Сначала открой сцену</strong><p>Игровое состояние хранится отдельно для каждой сцены. Создай или выбери сцену в левой панели.</p></div></div>`;
      return;
    }
    const requestId = ++state.gameStateLoadRequest;
    $('#page-content').innerHTML = `<div class="page-wrap"><div class="loading-state"><div class="loading-mark"></div><span>Загружаем состояние сцены…</span></div></div>`;
    try {
      const result = await api(`/api/chats/${encodeURIComponent(chatId)}/state`);
      if (requestId !== state.gameStateLoadRequest || state.chatId !== chatId || state.page !== 'state') return;
      state.gameState = result;
      drawGameStatePage();
    } catch (error) {
      if (requestId !== state.gameStateLoadRequest || state.chatId !== chatId) return;
      $('#page-content').innerHTML = `<div class="page-wrap"><div class="empty-library"><strong>Не удалось загрузить состояние</strong><p>${esc(error.message)}</p><button class="secondary-button" id="game-state-retry">Повторить</button></div></div>`;
      $('#game-state-retry')?.addEventListener('click', () => renderStatePage());
    }
  }

  function drawGameStatePage() {
    const data = state.gameState || { state: {}, stats: [], inventory: [], relationships: [], events: [] };
    const meta = data.state || {};
    const stats = data.stats || [];
    const inventory = data.inventory || [];
    const relationships = data.relationships || [];
    const events = data.events || [];
    const typeLabels = { event: 'Событие', quest: 'Задание', clue: 'Зацепка', decision: 'Решение', milestone: 'Веха' };
    const inventoryLabels = { misc: 'Предмет', weapon: 'Оружие', armor: 'Броня', consumable: 'Расходник', quest: 'Квестовый предмет' };
    $('#page-content').innerHTML = `<div class="page-wrap game-state-page">
      <div class="page-title-row">
        <div><div class="page-kicker">ЗАПИСИ ТЕКУЩЕЙ СЦЕНЫ</div><h1 class="page-title">Игровое состояние</h1>
          <p class="page-description">Место, ресурсы, инвентарь, отношения и события. Записи сохраняются отдельно от переписки и передаются модели как текущие факты.</p>
        </div>
        <div class="game-state-scene"><span>СЦЕНА</span><strong>${esc(state.chat?.title || 'Без названия')}</strong></div>
      </div>

      <section class="settings-panel game-location-panel">
        <div class="game-section-heading"><div><span class="game-section-kicker">СРЕДА</span><h2>Где всё происходит</h2></div></div>
        <form id="game-state-form" class="form-grid">
          <div class="field"><label for="game-location">Место</label><input id="game-location" name="location" maxlength="160" placeholder="Например, трактир «Сломанный ключ»" value="${esc(meta.location || '')}"></div>
          <div class="field"><label for="game-time">Время в мире</label><input id="game-time" name="time_label" maxlength="120" placeholder="Например, 14-й день осени, поздний вечер" value="${esc(meta.time_label || '')}"></div>
          <div class="field full"><label for="game-notes">Заметки ведущего</label><textarea id="game-notes" name="notes" maxlength="6000" placeholder="Текущая ситуация, условия, ограничения и другие важные факты…">${esc(meta.notes || '')}</textarea><span class="field-note">Эти заметки отправляются выбранной модели вместе с контекстом сцены.</span></div>
          <div class="field full game-form-actions"><button class="primary-button" type="submit">Сохранить состояние</button><span class="field-note">Последнее изменение: ${esc(meta.updated_at || 'ещё не сохранялось')}</span></div>
        </form>
      </section>

      <div class="game-state-grid">
        <section class="settings-panel game-section">
          <div class="game-section-heading"><div><span class="game-section-kicker">ПАРАМЕТРЫ</span><h2>Показатели <span class="game-count">${stats.length}</span></h2></div><button class="secondary-button" type="button" data-game-add="stat">Добавить</button></div>
          ${stats.length ? `<div class="game-entry-list">${stats.map(item => `
            <div class="game-entry-row">
              <div class="game-entry-main"><strong>${esc(item.name)}</strong><small>${esc(item.category || 'Общее')}</small></div>
              <div class="game-entry-value">${esc(item.value)}<small>${esc(item.unit || '')}</small></div>
              <div class="game-entry-actions"><button class="icon-button" type="button" data-game-edit="stat" data-id="${esc(item.id)}" aria-label="Изменить показатель">✎</button><button class="icon-button" type="button" data-game-delete="stats" data-id="${esc(item.id)}" aria-label="Удалить показатель">×</button></div>
            </div>`).join('')}</div>` : '<div class="game-empty">Здесь можно хранить HP, уровень, характеристики, валюту, репутацию или любые свои параметры.</div>'}
        </section>

        <section class="settings-panel game-section">
          <div class="game-section-heading"><div><span class="game-section-kicker">СНАРЯЖЕНИЕ</span><h2>Инвентарь <span class="game-count">${inventory.length}</span></h2></div><button class="secondary-button" type="button" data-game-add="item">Добавить</button></div>
          ${inventory.length ? `<div class="game-entry-list">${inventory.map(item => `
            <div class="game-entry-row inventory-entry">
              <div class="game-entry-main"><strong>${esc(item.name)}</strong><small>${esc(inventoryLabels[item.item_type] || item.item_type || 'Предмет')}${item.equipped ? ' · экипировано' : ''}</small>${item.description ? `<p>${esc(item.description)}</p>` : ''}</div>
              <div class="game-entry-value">×${Number(item.quantity || 0)}</div>
              <div class="game-entry-actions"><button class="icon-button" type="button" data-game-edit="item" data-id="${esc(item.id)}" aria-label="Изменить предмет">✎</button><button class="icon-button" type="button" data-game-delete="inventory" data-id="${esc(item.id)}" aria-label="Удалить предмет">×</button></div>
            </div>`).join('')}</div>` : '<div class="game-empty">Добавляй предметы, количество, тип и описание. Отметка экипировки сохраняется отдельно.</div>'}
        </section>

        <section class="settings-panel game-section">
          <div class="game-section-heading"><div><span class="game-section-kicker">NPC И ПЕРСОНАЖИ</span><h2>Отношения <span class="game-count">${relationships.length}</span></h2></div><button class="secondary-button" type="button" data-game-add="relationship">Добавить</button></div>
          ${relationships.length ? `<div class="game-entry-list">${relationships.map(item => {
            const score = Math.max(-100, Math.min(100, Number(item.score || 0)));
            const width = Math.abs(score);
            const sign = score > 0 ? '+' : '';
            const tone = score > 15 ? 'positive' : score < -15 ? 'negative' : 'neutral';
            return `
              <div class="game-relationship-row">
                <div class="game-entry-main"><strong>${esc(item.target_name)}</strong><small>${esc(item.relation || 'Связь не указана')}</small>${item.notes ? `<p>${esc(item.notes)}</p>` : ''}</div>
                <div class="game-relationship-score ${tone}"><strong>${sign}${score}</strong><div class="relationship-meter"><span style="width:${width}%"></span></div></div>
                <div class="game-entry-actions"><button class="icon-button" type="button" data-game-edit="relationship" data-id="${esc(item.id)}" aria-label="Изменить отношение">✎</button><button class="icon-button" type="button" data-game-delete="relationships" data-id="${esc(item.id)}" aria-label="Удалить отношение">×</button></div>
              </div>`;
          }).join('')}</div>` : '<div class="game-empty">Записывай отношение NPC к персонажу: от −100 (враждебность) до +100 (полное доверие). Ноль означает нейтральное отношение.</div>'}
        </section>

        <section class="settings-panel game-section game-events-section">
          <div class="game-section-heading"><div><span class="game-section-kicker">ХРОНОЛОГИЯ</span><h2>Журнал событий <span class="game-count">${events.length}</span></h2></div><button class="secondary-button" type="button" data-game-add="event">Записать</button></div>
          ${events.length ? `<div class="game-event-list">${events.map(item => `
            <article class="game-event-row">
              <div class="game-event-marker"></div><div class="game-event-content"><div class="game-event-meta"><span>${esc(typeLabels[item.event_type] || 'Событие')}</span><time>${esc(item.occurred_at || '')}</time></div><strong>${esc(item.title)}</strong>${item.details ? `<p>${esc(item.details)}</p>` : ''}</div>
              <div class="game-entry-actions"><button class="icon-button" type="button" data-game-edit="event" data-id="${esc(item.id)}" aria-label="Изменить событие">✎</button><button class="icon-button" type="button" data-game-delete="events" data-id="${esc(item.id)}" aria-label="Удалить событие">×</button></div>
            </article>`).join('')}</div><div class="field-note game-event-note">Показаны последние 100 записей. Полный журнал входит в экспорт сцены.</div>` : '<div class="game-empty">Фиксируй важные события, решения, найденные зацепки и изменения заданий. Это помогает сохранить хронологию между длинными сессиями.</div>'}
        </section>
      </div>
    </div>`;

    $('#game-state-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form).entries());
      const button = $('button[type="submit"]', form);
      button.disabled = true;
      try {
        state.gameState = await api(`/api/chats/${encodeURIComponent(state.chatId)}/state`, { method: 'PUT', body: JSON.stringify(values) });
        toast('Состояние сцены сохранено.');
        drawGameStatePage();
      } catch (error) { toast(error.message, 'error'); button.disabled = false; }
    });

    $$('[data-game-add]').forEach(button => button.addEventListener('click', () => openGameEntryModal(button.dataset.gameAdd)));
    $$('[data-game-edit]').forEach(button => button.addEventListener('click', () => {
      const type = button.dataset.gameEdit;
      const collections = { stat: 'stats', item: 'inventory', relationship: 'relationships', event: 'events' };
      const entry = state.gameState?.[collections[type]]?.find(value => value.id === button.dataset.id);
      if (entry) openGameEntryModal(type, entry);
    }));
    $$('[data-game-delete]').forEach(button => button.addEventListener('click', async () => {
      const collection = button.dataset.gameDelete;
      const id = button.dataset.id;
      const labels = { stats: 'показатель', inventory: 'предмет', relationships: 'отношение', events: 'запись журнала' };
      if (!await confirmDestructive('Удалить запись', `Удалить эту запись (${labels[collection] || 'элемент'})? Это действие нельзя отменить.`, { confirmLabel: 'Удалить' })) return;
      try {
        await api(`/api/chats/${encodeURIComponent(state.chatId)}/state/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' });
        await refreshGameState();
        toast('Запись удалена.');
      } catch (error) { toast(error.message, 'error'); }
    }));
  }

  async function refreshGameState() {
    const chatId = state.chatId;
    if (!chatId) return;
    state.gameState = await api(`/api/chats/${encodeURIComponent(chatId)}/state`);
    if (state.page === 'state' && state.chatId === chatId) drawGameStatePage();
  }

  function openGameEntryModal(type, item = null) {
    if (!state.chatId) return;
    const editing = !!item;
    const definitions = {
      stat: { title: editing ? 'Изменить показатель' : 'Новый показатель', collection: 'stats' },
      item: { title: editing ? 'Изменить предмет' : 'Новый предмет', collection: 'inventory' },
      relationship: { title: editing ? 'Изменить отношение' : 'Новое отношение', collection: 'relationships' },
      event: { title: editing ? 'Изменить событие' : 'Новое событие', collection: 'events' },
    };
    const definition = definitions[type];
    if (!definition) return;
    let fields = '';
    if (type === 'stat') {
      fields = `
        <div class="field"><label>Название</label><input name="name" maxlength="80" required value="${esc(item?.name || '')}" placeholder="Например, HP"></div>
        <div class="field"><label>Значение</label><input name="value" maxlength="120" required value="${esc(item?.value || '')}" placeholder="Например, 24 / 30"></div>
        <div class="field"><label>Категория</label><input name="category" maxlength="50" value="${esc(item?.category || 'Общее')}" placeholder="Основные характеристики"></div>
        <div class="field"><label>Единица измерения</label><input name="unit" maxlength="24" value="${esc(item?.unit || '')}" placeholder="очков, золота…"></div>
        <div class="field"><label>Порядок</label><input name="sort_order" type="number" min="-1000" max="1000" value="${Number(item?.sort_order || 0)}"></div>`;
    } else if (type === 'item') {
      fields = `
        <div class="field full"><label>Название предмета</label><input name="name" maxlength="100" required value="${esc(item?.name || '')}" placeholder="Зелье лечения"></div>
        <div class="field"><label>Количество</label><input name="quantity" type="number" min="1" max="999999" required value="${Number(item?.quantity || 1)}"></div>
        <div class="field"><label>Тип</label><select name="item_type">
          ${[['misc','Обычный предмет'],['weapon','Оружие'],['armor','Броня'],['consumable','Расходник'],['quest','Квестовый предмет']].map(([value,label]) => `<option value="${value}" ${(item?.item_type || 'misc') === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select></div>
        <div class="field full"><label>Описание</label><textarea name="description" maxlength="1200" placeholder="Свойства, вес, происхождение…">${esc(item?.description || '')}</textarea></div>
        <div class="field full check-row"><label><input type="checkbox" name="equipped" ${item?.equipped ? 'checked' : ''}> Предмет экипирован</label></div>
        <div class="field"><label>Порядок</label><input name="sort_order" type="number" min="-1000" max="1000" value="${Number(item?.sort_order || 0)}"></div>`;
    } else if (type === 'relationship') {
      fields = `
        <div class="field"><label>Персонаж / NPC</label><input name="target_name" maxlength="100" required value="${esc(item?.target_name || '')}" placeholder="Имя"></div>
        <div class="field"><label>Тип связи</label><input name="relation" maxlength="80" value="${esc(item?.relation || '')}" placeholder="Союзник, соперник…"></div>
        <div class="field full"><label>Отношение · от −100 до +100</label><input name="score" type="number" min="-100" max="100" required value="${Number(item?.score || 0)}"><span class="field-note">−100 — враждебность, 0 — нейтрально, +100 — полное доверие.</span></div>
        <div class="field full"><label>Заметки</label><textarea name="notes" maxlength="1200" placeholder="Причины отношения, обещания, конфликты…">${esc(item?.notes || '')}</textarea></div>`;
    } else {
      fields = `
        <div class="field full"><label>Название события</label><input name="title" maxlength="140" required value="${esc(item?.title || '')}" placeholder="Нашли тайный проход"></div>
        <div class="field"><label>Тип записи</label><select name="event_type">
          ${[['event','Событие'],['quest','Задание'],['clue','Зацепка'],['decision','Решение'],['milestone','Веха']].map(([value,label]) => `<option value="${value}" ${(item?.event_type || 'event') === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select></div>
        <div class="field"><label>Когда произошло</label><input name="occurred_at" maxlength="80" value="${esc(item?.occurred_at || '')}" placeholder="Дата или игровое время"></div>
        <div class="field full"><label>Подробности</label><textarea name="details" maxlength="4000" placeholder="Что произошло и почему это важно…">${esc(item?.details || '')}</textarea></div>`;
    }
    openModal(definition.title, `
      <form id="game-entry-form" class="form-grid game-entry-form">
        ${fields}
        <div class="field full"><div class="modal-footer"><button type="button" class="secondary-button" id="game-entry-cancel">Отмена</button><button type="submit" class="primary-button">Сохранить</button></div></div>
      </form>`, () => {
      $('#game-entry-cancel').addEventListener('click', closeModal);
      $('#game-entry-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form).entries());
        if (type === 'item') { values.quantity = Number(values.quantity); values.sort_order = Number(values.sort_order || 0); values.equipped = form.elements.equipped.checked; }
        if (type === 'stat') values.sort_order = Number(values.sort_order || 0);
        if (type === 'relationship') values.score = Number(values.score || 0);
        const url = `/api/chats/${encodeURIComponent(state.chatId)}/state/${definition.collection}${editing ? `/${encodeURIComponent(item.id)}` : ''}`;
        const submit = $('button[type="submit"]', form);
        submit.disabled = true;
        try {
          await api(url, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(values) });
          closeModal();
          await refreshGameState();
          toast(editing ? 'Запись обновлена.' : 'Запись добавлена.');
        } catch (error) { toast(error.message, 'error'); submit.disabled = false; }
      });
    });
  }

  function renderCharactersPage() {
    syncInspectorPanel();
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">БИБЛИОТЕКА</div><h1 class="page-title">Персонажи</h1><p class="page-description">Карточки персонажей, NPC и игровые персоны. Поля карточки попадут в контекст сцены, когда персонаж будет выбран.</p></div><div style="display:flex;gap:7px;flex-wrap:wrap"><button class="secondary-button" id="import-character">Импорт JSON-карточки</button><button class="primary-button" id="new-character">+ Новый персонаж</button><input id="character-file" type="file" accept=".json,application/json" hidden></div></div>
      ${state.data.characters.length ? `<div class="card-grid">${state.data.characters.map((c) => `<article class="entity-card" data-edit-character="${esc(c.id)}" tabindex="0" role="button" aria-label="Открыть персонажа: ${esc(c.name)}"><div class="entity-card-top"><div class="entity-monogram">${esc((c.name || 'П').slice(0,1).toUpperCase())}</div><span class="tag">${esc(c.tags?.[0] || 'Персонаж')}</span></div><h3>${esc(c.name)}</h3><div class="entity-subtitle">${esc([c.race, c.character_class].filter(Boolean).join(' · ') || c.subtitle || 'Без подзаголовка')}</div><p>${esc(c.description || c.abilities || c.personality || 'Добавь описание и характер персонажа.')}</p><div class="entity-card-foot"><span>${c.tags?.length ? c.tags.map((t) => `#${esc(t)}`).join(' ') : 'Карточка персонажа'}</span><span>Изменить ↗</span></div></article>`).join('')}</div>` : `<div class="empty-library"><strong>Пока нет персонажей</strong>Создай первого персонажа или импортируй карточку JSON.</div>`}
    </div>`;
    $('#new-character').addEventListener('click', () => openCharacterModal());
    $('#import-character').addEventListener('click', () => $('#character-file').click());
    $('#character-file').addEventListener('change', importCharacterFile);
    $$('[data-edit-character]').forEach((card) => {
      const openCharacter = () => openCharacterModal(state.data.characters.find((c) => c.id === card.dataset.editCharacter));
      card.addEventListener('click', openCharacter);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openCharacter();
        }
      });
    });
  }

  function renderAIField(entityType, field, label, value, placeholder, options = {}) {
    const full = !!options.full;
    const multiline = options.multiline !== false;
    const required = !!options.required;
    const minHeight = options.minHeight ? ` style="min-height:${options.minHeight}px"` : '';
    const cls = `modal-field ai-modal-field${full ? ' full' : ''}`;
    return `<div class="${cls}">
      <div class="ai-field-heading"><label for="ai-${entityType}-${field}">${label}</label>
        <button type="button" class="ai-generate-trigger" data-ai-generate="${field}" data-ai-entity="${entityType}" title="Создать это поле с помощью ИИ">Сгенерировать</button>
      </div>
      ${multiline
        ? `<textarea id="ai-${entityType}-${field}" name="${field}" placeholder="${esc(placeholder || '')}" ${required ? 'required' : ''}${minHeight}>${esc(value || '')}</textarea>`
        : `<input id="ai-${entityType}-${field}" name="${field}" value="${esc(value || '')}" placeholder="${esc(placeholder || '')}" ${required ? 'required' : ''}>`}
      <div class="ai-generate-popover" data-ai-popover hidden>
        <div class="ai-popover-title">Что должно получиться?</div>
        <textarea rows="3" data-ai-brief placeholder="Опиши желаемый результат, детали, ограничения или идеи…"></textarea>
        <div class="ai-popover-actions">
          <button type="button" class="secondary-button" data-ai-cancel>Отмена</button>
          <button type="button" class="primary-button" data-ai-run>Сгенерировать</button>
        </div>
        <div class="ai-popover-note">Инструкция для этого поля уже настроена отдельно.</div>
      </div>
    </div>`;
  }

  function wireAIGeneration(form) {
    form.querySelectorAll('[data-ai-generate]').forEach((trigger) => {
      const wrapper = trigger.closest('.ai-modal-field');
      const popover = wrapper?.querySelector('[data-ai-popover]');
      if (!wrapper || !popover) return;
      trigger.addEventListener('click', () => {
        const open = popover.hidden;
        form.querySelectorAll('[data-ai-popover]').forEach((item) => { item.hidden = true; });
        form.querySelectorAll('[data-ai-generate]').forEach((item) => item.setAttribute('aria-expanded', 'false'));
        popover.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
        if (open) popover.querySelector('[data-ai-brief]')?.focus();
      });
      popover.querySelector('[data-ai-cancel]')?.addEventListener('click', () => {
        popover.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
      });
      popover.querySelector('[data-ai-run]')?.addEventListener('click', async () => {
        const runButton = popover.querySelector('[data-ai-run]');
        const brief = popover.querySelector('[data-ai-brief]')?.value || '';
        const target = wrapper.querySelector('[name]');
        if (!target) return;
        const context = Object.fromEntries([...new FormData(form).entries()].slice(0, 24).map(([key, value]) => [key, String(value).slice(0, 3500)]));
        runButton.disabled = true;
        runButton.textContent = 'Генерирую…';
        trigger.disabled = true;
        try {
          const result = await api('/api/ai/generate-field', {
            method: 'POST',
            body: JSON.stringify({
              entity_type: trigger.dataset.aiEntity,
              field: trigger.dataset.aiGenerate,
              brief,
              context,
              provider_id: state.providerId || state.data.mode_settings?.[state.currentMode]?.provider_id || null,
              mode: state.currentMode,
            }),
          });
          target.value = result.text || '';
          target.dispatchEvent(new Event('input', { bubbles: true }));
          popover.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
          target.focus();
          toast('Поле заполнено. Проверь результат и сохрани карточку.');
        } catch (error) {
          toast(error.message, 'error');
        } finally {
          runButton.disabled = false;
          runButton.textContent = 'Сгенерировать';
          trigger.disabled = false;
        }
      });
    });
  }

  function readCharacterDraft(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      if (!parsed || parsed.version !== 1 || !parsed.fields || typeof parsed.fields !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function clearCharacterDraft(key) {
    try { localStorage.removeItem(key); } catch { /* Storage may be disabled by the browser. */ }
  }

  function openCharacterModal(character = null) {
    const c = character || {
      name: '', subtitle: '', race: '', character_class: '', abilities: '', backstory: '',
      goals: '', equipment: '', description: '', personality: '', scenario: '',
      first_message: '', examples: '', tags: [],
    };
    const draftKey = character ? `ember:character-draft:${character.id}` : 'ember:character-draft:new';
    const restoredDraft = readCharacterDraft(draftKey);
    const formCharacter = { ...c, ...(restoredDraft?.fields || {}) };
    const tagsValue = Array.isArray(formCharacter.tags)
      ? formCharacter.tags.join(', ')
      : String(formCharacter.tags || '');

    openModal(character ? 'Редактировать персонажа' : 'Новый персонаж', `
      <form id="character-form">
        <div class="character-draft-note" id="character-draft-note" role="status" aria-live="polite">${restoredDraft ? 'Восстановлен предыдущий черновик. ' : ''}Изменения автоматически сохраняются в этом браузере.</div>
        <div class="character-close-warning" id="character-close-warning" role="status" aria-live="polite" hidden>
          <div class="character-close-copy">
            <strong>Есть несохранённые изменения</strong>
            <span id="character-close-message">Черновик сохранён локально. Его можно будет восстановить при следующем открытии.</span>
          </div>
          <div class="character-close-actions">
            <button type="button" class="secondary-button" id="character-stay">Остаться</button>
            <button type="button" class="primary-button" id="character-close-confirm">Закрыть, оставить черновик</button>
          </div>
        </div>
        <div class="modal-form-grid">
          ${renderAIField('character','name','Имя *',formCharacter.name,'Имя персонажа',{required:true,multiline:false})}
          ${renderAIField('character','subtitle','Роль / титул',formCharacter.subtitle,'Например, капитан городской стражи',{multiline:false})}
          ${renderAIField('character','race','Раса / происхождение',formCharacter.race,'Например, человек из северных княжеств',{multiline:false})}
          ${renderAIField('character','character_class','Класс / архетип',formCharacter.character_class,'Например, следопыт или боевой маг',{multiline:false})}
          ${renderAIField('character','description','Описание и внешность',formCharacter.description,'Внешность, возраст, одежда и заметные детали…',{full:true,minHeight:100})}
          ${renderAIField('character','personality','Характер и манера общения',formCharacter.personality,'Мотивация, привычки, сильные и слабые стороны, стиль речи…',{full:true,minHeight:100})}
          ${renderAIField('character','abilities','Способности',formCharacter.abilities,'Способности, эффекты, ограничения и цена применения…',{full:true,minHeight:115})}
          ${renderAIField('character','backstory','История персонажа',formCharacter.backstory,'Происхождение, ключевые события и важные отношения…',{full:true,minHeight:105})}
          ${renderAIField('character','goals','Цели и мотивация',formCharacter.goals,'Ближайшая цель, долгосрочное стремление и личный конфликт…',{full:true,minHeight:85})}
          ${renderAIField('character','equipment','Снаряжение',formCharacter.equipment,'Оружие, инструменты и личные вещи…',{full:true,minHeight:80})}
          ${renderAIField('character','scenario','Сценарий / текущая ситуация',formCharacter.scenario,'Точка входа в сцену и отношения с игроком…',{full:true,minHeight:95})}
          ${renderAIField('character','first_message','Первое сообщение',formCharacter.first_message,'Стартовая реплика персонажа…',{full:true,minHeight:110})}
          ${renderAIField('character','examples','Примеры диалогов',formCharacter.examples,'Несколько коротких примеров, показывающих голос персонажа…',{full:true,minHeight:100})}
          <div class="modal-field full"><label>Теги через запятую</label><input name="tags" value="${esc(tagsValue)}" placeholder="фэнтези, NPC, спутник"></div>
        </div>
        <div class="modal-footer">${character ? '<button type="button" class="danger-button" id="delete-character">Удалить</button>' : ''}<span style="flex:1"></span><button type="button" class="secondary-button" id="character-cancel">Отмена</button><button type="submit" class="primary-button">Сохранить</button></div>
      </form>`, () => {
      const form = $('#character-form');
      let dirty = Boolean(restoredDraft);
      let allowClose = false;
      let draftTimer = null;
      wireAIGeneration(form);

      const persistDraft = () => {
        if (draftTimer) {
          clearTimeout(draftTimer);
          draftTimer = null;
        }
        const fields = Object.fromEntries(new FormData(form).entries());
        try {
          localStorage.setItem(draftKey, JSON.stringify({
            version: 1,
            savedAt: new Date().toISOString(),
            fields,
          }));
          $('#character-draft-note').textContent = 'Черновик сохранён локально. Можно закрыть окно и продолжить позже.';
          return true;
        } catch (error) {
          console.warn('Character draft could not be saved:', error);
          $('#character-draft-note').textContent = 'Не удалось сохранить черновик в браузере. Не закрывай окно, пока не скопируешь текст.';
          return false;
        }
      };

      const scheduleDraftSave = () => {
        dirty = true;
        $('#character-draft-note').textContent = 'Сохраняю черновик…';
        if (draftTimer) clearTimeout(draftTimer);
        draftTimer = setTimeout(persistDraft, 150);
      };

      const showCloseWarning = (saved) => {
        const warning = $('#character-close-warning');
        const message = $('#character-close-message');
        const confirmButton = $('#character-close-confirm');
        warning.hidden = false;
        message.textContent = saved
          ? 'Черновик сохранён локально. Его можно будет восстановить при следующем открытии.'
          : 'Браузер не смог сохранить черновик. Оставь окно открытым и скопируй текст в безопасное место.';
        confirmButton.disabled = !saved;
        confirmButton.textContent = saved ? 'Закрыть, оставить черновик' : 'Не закрывать окно';
      };

      form.addEventListener('input', scheduleDraftSave);
      form.addEventListener('change', scheduleDraftSave);
      form.addEventListener('focusout', () => {
        if (dirty) persistDraft();
      });

      modalCloseGuard = () => {
        if (allowClose || !dirty) return true;
        showCloseWarning(persistDraft());
        return false;
      };

      $('#character-stay').addEventListener('click', () => {
        $('#character-close-warning').hidden = true;
      });
      $('#character-close-confirm').addEventListener('click', () => {
        if (!persistDraft()) return;
        allowClose = true;
        modalCloseGuard = null;
        closeModal();
      });
      $('#character-cancel').addEventListener('click', closeModal);

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const payload = Object.fromEntries(f.entries());
        payload.id = character?.id || null;
        payload.tags = String(payload.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
        try {
          await api('/api/characters', { method: 'POST', body: JSON.stringify(payload) });
          if (draftTimer) clearTimeout(draftTimer);
          clearCharacterDraft(draftKey);
          dirty = false;
          allowClose = true;
          modalCloseGuard = null;
          closeModal(); await loadBootstrap(false); renderPage(); toast('Карточка сохранена.');
        } catch (error) { toast(error.message, 'error'); }
      });
      $('#delete-character')?.addEventListener('click', async () => {
        if (!await confirmDestructive('Удалить персонажа', `Персонаж «${character.name}» будет удалён из библиотеки.`)) return;
        try {
          await api(`/api/characters/${character.id}`, { method: 'DELETE' });
          if (draftTimer) clearTimeout(draftTimer);
          clearCharacterDraft(draftKey);
          dirty = false;
          allowClose = true;
          modalCloseGuard = null;
          closeModal(); await loadBootstrap(false); renderPage(); toast('Персонаж удалён.');
        } catch (error) { toast(error.message, 'error'); }
      });
    }, { dismissOnBackdrop: false });
  }

  async function importCharacterFile(event) {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      await api('/api/characters/import', { method: 'POST', body: JSON.stringify(parsed) });
      await loadBootstrap(false); renderPage(); toast('Карточка импортирована.');
    } catch (error) { toast(`Не удалось импортировать JSON: ${error.message}`, 'error'); }
    event.target.value = '';
  }

  function renderCampaignsPage() {
    syncInspectorPanel();
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">МИРЫ И ПРИКЛЮЧЕНИЯ</div><h1 class="page-title">Кампании</h1><p class="page-description">Сюда складываются сеттинг, правила, заметки сессий и важные факты. Кампания подключается к сцене и становится частью системного контекста.</p></div><button class="primary-button" id="new-campaign">+ Новая кампания</button></div>
      ${state.data.campaigns.length ? `<div class="card-grid">${state.data.campaigns.map((c) => `<article class="entity-card" data-edit-campaign="${esc(c.id)}"><div class="entity-card-top"><div class="entity-monogram">⌖</div><span class="tag">${esc(c.system || 'Своя система')}</span></div><h3>${esc(c.name)}</h3><div class="entity-subtitle">${esc([c.genre, c.tone].filter(Boolean).join(' · ') || 'Мир и правила')}</div><p>${esc(c.world || c.setting || c.notes || 'Добавь описание мира, фракции и правила кампании.')}</p><div class="entity-card-foot"><span>${c.notes ? 'Есть заметки' : 'Новая кампания'}</span><span>Изменить ↗</span></div></article>`).join('')}</div>` : `<div class="empty-library"><strong>Кампаний пока нет</strong>Создай мир для D&D или отдельной ролевой истории.</div>`}
    </div>`;
    $('#new-campaign').addEventListener('click', () => openCampaignModal());
    $$('[data-edit-campaign]').forEach((card) => card.addEventListener('click', () => openCampaignModal(state.data.campaigns.find((c) => c.id === card.dataset.editCampaign))));
  }

  function openCampaignModal(campaign = null) {
    const c = campaign || {
      name: '', system: 'Своя система', genre: '', tone: '', world: '',
      factions: '', magic_system: '', setting: '', rules: '', notes: '',
    };
    openModal(campaign ? 'Редактировать мир' : 'Новый мир', `
      <form id="campaign-form"><div class="modal-form-grid">
        ${renderAIField('campaign','name','Название *',c.name,'Название мира или кампании',{required:true,multiline:false})}
        ${renderAIField('campaign','system','Игровая система',c.system,'D&D 5e, Pathfinder, собственная система…',{multiline:false})}
        ${renderAIField('campaign','genre','Жанр',c.genre,'Тёмное фэнтези, космическая опера, постапокалипсис…',{multiline:false})}
        ${renderAIField('campaign','tone','Тон повествования',c.tone,'Суровый, героический, мистический, уютный…',{multiline:false})}
        ${renderAIField('campaign','world','Устройство мира',c.world,'География, эпоха, регионы и устройство общества…',{full:true,minHeight:110})}
        ${renderAIField('campaign','setting','Сеттинг и центральный конфликт',c.setting,'Предпосылка, конфликт, повседневная жизнь и причины приключения…',{full:true,minHeight:115})}
        ${renderAIField('campaign','factions','Фракции и организации',c.factions,'Цели, ресурсы, методы и отношения между фракциями…',{full:true,minHeight:105})}
        ${renderAIField('campaign','magic_system','Магия и сверхъестественное',c.magic_system,'Источник магии, ограничения, цена и редкость…',{full:true,minHeight:100})}
        ${renderAIField('campaign','rules','Правила и договорённости',c.rules,'Правила мира и формат игры, без выдумывания неизвестной механики…',{full:true,minHeight:100})}
        ${renderAIField('campaign','notes','Текущие заметки кампании',c.notes,'Состояние сессии, активные задачи и важные факты…',{full:true,minHeight:95})}
      </div><div class="modal-footer">${campaign ? '<button type="button" class="danger-button" id="delete-campaign">Удалить</button>' : ''}<span style="flex:1"></span><button type="button" class="secondary-button" id="campaign-cancel">Отмена</button><button type="submit" class="primary-button">Сохранить</button></div></form>`, () => {
      const form = $('#campaign-form');
      wireAIGeneration(form);
      $('#campaign-cancel').addEventListener('click', closeModal);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        payload.id = campaign?.id || null;
        try {
          await api('/api/campaigns', { method: 'POST', body: JSON.stringify(payload) });
          closeModal(); await loadBootstrap(false); renderPage(); toast('Мир сохранён.');
        } catch (error) { toast(error.message, 'error'); }
      });
      $('#delete-campaign')?.addEventListener('click', async () => {
        if (!await confirmDestructive('Удалить мир', `Мир «${campaign.name}» будет удалён из библиотеки.`)) return;
        try {
          await api(`/api/campaigns/${campaign.id}`, { method: 'DELETE' });
          closeModal(); await loadBootstrap(false); renderPage(); toast('Мир удалён.');
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  }

  function renderLorePage() {
    syncInspectorPanel();
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">ДИНАМИЧЕСКИЙ КОНТЕКСТ</div><h1 class="page-title">База знаний</h1><p class="page-description">Записи лорбука добавляются в запрос, когда ключевые слова встречаются в текущей сцене или недавних сообщениях. Это не просто заметки, а активируемый контекст.</p></div><button class="primary-button" id="new-lore">+ Новая запись</button></div>
      ${state.data.lore.length ? state.data.lore.map((entry) => `<article class="lore-row"><div><h3>${esc(entry.title)}</h3><div class="lore-keys">${entry.keys.map((key) => `#${esc(key)}`).join('  ') || 'Ключевые слова не заданы'} · приоритет ${entry.priority}${entry.enabled ? '' : ' · выключено'}</div><p>${esc(entry.content)}</p></div><div class="lore-row-actions"><button class="secondary-button" data-edit-lore="${esc(entry.id)}">Изменить</button></div></article>`).join('') : `<div class="empty-library"><strong>База знаний пуста</strong>Добавь локации, NPC, фракции, предметы и правила мира.</div>`}
    </div>`;
    $('#new-lore').addEventListener('click', () => openLoreModal());
    $$('[data-edit-lore]').forEach((button) => button.addEventListener('click', () => openLoreModal(state.data.lore.find((e) => e.id === button.dataset.editLore))));
  }

  function openLoreModal(entry = null) {
    const e = entry || { title: '', keys: [], content: '', enabled: true, priority: 50 };
    openModal(entry ? 'Редактировать запись' : 'Новая запись лорбука', `
      <form id="lore-form"><div class="modal-form-grid">
        <div class="modal-field full"><label>Название записи *</label><input name="title" required value="${esc(e.title)}"></div>
        <div class="modal-field full"><label>Ключевые слова (через запятую)</label><input name="keys" value="${esc(e.keys.join(', '))}" placeholder="таверна, северный тракт, имя персонажа"><span class="field-note">Совпадение без учёта регистра. Несколько слов тоже поддерживаются.</span></div>
        <div class="modal-field"><label>Приоритет</label><input name="priority" type="number" min="0" max="100" value="${esc(e.priority)}"></div>
        <div class="modal-field"><label>Состояние</label><select name="enabled"><option value="true" ${e.enabled ? 'selected' : ''}>Включено</option><option value="false" ${!e.enabled ? 'selected' : ''}>Выключено</option></select></div>
        <div class="modal-field full"><label>Содержимое</label><textarea name="content" style="min-height:145px" placeholder="Факты, которые модель должна учитывать…">${esc(e.content)}</textarea></div>
      </div><div class="modal-footer">${entry ? '<button type="button" class="danger-button" id="delete-lore">Удалить</button>' : ''}<span style="flex:1"></span><button type="button" class="secondary-button" id="lore-cancel">Отмена</button><button type="submit" class="primary-button">Сохранить</button></div></form>`, () => {
      $('#lore-cancel').addEventListener('click', closeModal);
      $('#lore-form').addEventListener('submit', async (event) => {
        event.preventDefault(); const f = Object.fromEntries(new FormData(event.currentTarget).entries());
        const payload = { id: entry?.id || null, title: f.title, keys: f.keys.split(',').map((x) => x.trim()).filter(Boolean), priority: Number(f.priority), enabled: f.enabled === 'true', content: f.content };
        try { await api('/api/lore', { method: 'POST', body: JSON.stringify(payload) }); closeModal(); await loadBootstrap(false); renderPage(); toast('Запись сохранена.'); }
        catch (error) { toast(error.message, 'error'); }
      });
      $('#delete-lore')?.addEventListener('click', async () => {
        if (!await confirmDestructive('Удалить запись', `Запись «${entry.title}» будет удалена из базы знаний.`)) return;
        try {
          await api(`/api/lore/${entry.id}`, { method: 'DELETE' });
          closeModal(); await loadBootstrap(false); renderPage(); toast('Запись удалена.');
        } catch (error) { toast(error.message, 'error'); }
      });
    });
  }

  function renderPromptsPage() {
    syncInspectorPanel();
    const prompts = [...state.data.prompts].sort((a,b) => a.order_index - b.order_index);
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">СБОРКА ЗАПРОСА · ${state.currentMode === 'dnd' ? 'D&D' : 'ROLEPLAY'}</div><h1 class="page-title">Промты</h1><p class="page-description">Порядок блоков определяет структуру системного контекста. Настройки и промты хранятся отдельно для каждого режима. Переменные автоматически подставляют данные текущего персонажа, кампании и игрока.</p></div><div style="display:flex;gap:7px"><button class="secondary-button" id="reset-prompts">Сбросить порядок</button><button class="primary-button" id="add-prompt">+ Блок промта</button></div></div>
      <div class="prompt-stack" id="prompt-stack">${prompts.map((p, index) => `<article class="prompt-card" data-prompt-card="${esc(p.id)}"><div class="prompt-card-head"><input type="checkbox" data-prompt-field="enabled" ${p.enabled ? 'checked' : ''} title="Включить блок"><input type="text" data-prompt-field="name" value="${esc(p.name)}" aria-label="Название блока"><select class="prompt-role" data-prompt-field="role"><option value="system" ${p.role==='system'?'selected':''}>System</option><option value="user" ${p.role==='user'?'selected':''}>User</option><option value="assistant" ${p.role==='assistant'?'selected':''}>Assistant</option></select><div class="prompt-actions"><button type="button" data-prompt-move="up" title="Выше">↑</button><button type="button" data-prompt-move="down" title="Ниже">↓</button><button type="button" data-prompt-remove title="Удалить">×</button></div></div><textarea data-prompt-field="content">${esc(p.content)}</textarea><div class="field-note">Блок ${index + 1} · ${p.enabled ? 'будет добавлен в запрос' : 'отключён'}</div></article>`).join('')}</div>
      <div class="prompt-preset-row" style="display:flex;gap:8px;align-items:center;margin:14px 0;flex-wrap:wrap"><select id="prompt-preset-select" aria-label="Готовые наборы промтов" style="min-width:240px"><option value="">Загружаем наборы…</option></select><button class="secondary-button" id="import-prompt-preset" type="button">Загрузить набор</button><span class="field-note">Заменит блоки текущего режима после подтверждения.</span></div>
      <div class="api-actions"><button class="primary-button" id="save-prompts">Сохранить порядок и промты</button><span class="api-message">Изменения применятся к следующим сообщениям.</span></div>
      <div class="api-warning">Переменные: <code>{{char}}</code>, <code>{{user}}</code>, <code>{{user_persona}}</code>, <code>{{character_context}}</code>, <code>{{campaign_context}}</code>. Включённые записи лорбука добавляются отдельно по совпадению ключевых слов.</div>
    </div>`;
    $('#add-prompt').addEventListener('click', () => {
      const stack = $('#prompt-stack'); const id = `new-${Date.now()}`;
      const article = document.createElement('article'); article.className = 'prompt-card'; article.dataset.promptCard = id;
      article.innerHTML = `<div class="prompt-card-head"><input type="checkbox" data-prompt-field="enabled" checked><input type="text" data-prompt-field="name" value="Новый блок"><select class="prompt-role" data-prompt-field="role"><option value="system">System</option><option value="user">User</option><option value="assistant">Assistant</option></select><div class="prompt-actions"><button type="button" data-prompt-move="up">↑</button><button type="button" data-prompt-move="down">↓</button><button type="button" data-prompt-remove>×</button></div></div><textarea data-prompt-field="content" placeholder="Инструкция для модели…"></textarea>`;
      stack.append(article); wirePromptCard(article);
    });
    $$('#prompt-stack .prompt-card').forEach(wirePromptCard);
    const promptMode = state.currentMode;
    api('/api/prompt-presets').then((presets) => {
      const select = $('#prompt-preset-select');
      if (!select?.isConnected || state.page !== 'prompts' || state.currentMode !== promptMode) return;
      const relevant = presets.filter((preset) => preset.mode === promptMode);
      select.innerHTML = '<option value="">Выбери готовый набор…</option>' +
        relevant.map((preset) => `<option value="${esc(preset.id)}">${esc(preset.name)} · ${preset.prompt_count} блоков</option>`).join('');
    }).catch(() => {
      const select = $('#prompt-preset-select');
      if (select?.isConnected && state.page === 'prompts' && state.currentMode === promptMode) {
        select.innerHTML = '<option value="">Каталог недоступен</option>';
      }
    });
    $('#import-prompt-preset').addEventListener('click', async () => {
      const presetId = $('#prompt-preset-select').value;
      if (!presetId) { toast('Сначала выбери набор промтов.', 'error'); return; }
      if (!await confirmInApp('Заменить набор промтов', 'Текущие блоки этого режима будут заменены выбранным набором.', { confirmLabel: 'Заменить', danger: false })) return;
      try {
        state.data.prompts = await api('/api/prompts/import', { method: 'POST', body: JSON.stringify({ preset_id: presetId, mode: state.currentMode, replace: true }) });
        state.data.prompts_by_mode[state.currentMode] = state.data.prompts;
        renderPage(); toast('Набор промтов загружен.');
      } catch (error) { toast(error.message, 'error'); }
    });
    $('#save-prompts').addEventListener('click', async () => {
      const payload = $$('#prompt-stack .prompt-card').map((card, index) => ({
        id: card.dataset.promptCard.startsWith('new-') ? null : card.dataset.promptCard,
        name: $('[data-prompt-field="name"]', card).value,
        role: $('[data-prompt-field="role"]', card).value,
        enabled: $('[data-prompt-field="enabled"]', card).checked,
        content: $('[data-prompt-field="content"]', card).value,
        order_index: index,
      }));
      try { state.data.prompts = await api(`/api/prompts?mode=${state.currentMode}`, { method: 'POST', body: JSON.stringify(payload) }); state.data.prompts_by_mode[state.currentMode] = state.data.prompts; renderPage(); toast('Промты сохранены.'); }
      catch (error) { toast(error.message, 'error'); }
    });
    $('#reset-prompts').addEventListener('click', async () => {
      if (!await confirmInApp('Восстановить стандартные промты', `Текущие блоки режима ${state.currentMode === 'dnd' ? 'D&D' : 'Roleplay'} будут заменены исходными.`, { confirmLabel: 'Восстановить', danger: false })) return;
      try {
        state.data.prompts = await api(`/api/prompts/reset?mode=${state.currentMode}`, { method: 'POST' });
        state.data.prompts_by_mode[state.currentMode] = state.data.prompts;
        renderPage(); toast('Стандартные промты восстановлены.');
      } catch (error) { toast(error.message, 'error'); }
    });
  }

  function wirePromptCard(card) {
    card.querySelector('[data-prompt-move="up"]')?.addEventListener('click', () => { const prev = card.previousElementSibling; if (prev) card.parentNode.insertBefore(card, prev); });
    card.querySelector('[data-prompt-move="down"]')?.addEventListener('click', () => { const next = card.nextElementSibling; if (next) card.parentNode.insertBefore(next, card); });
    card.querySelector('[data-prompt-remove]')?.addEventListener('click', () => card.remove());
  }

  function renderApiPage() {
    syncInspectorPanel();
    const providers = state.data.providers;
    if (!state.apiEditId && !state.apiDraft && providers.length) state.apiEditId = providers[0].id;
    let profile = providers.find((p) => p.id === state.apiEditId) || state.apiDraft;
    if (!profile) profile = { ...templates.custom, id: null };
    const selected = providers.find((p) => p.id === profile.id);
    const profileList = providers.map((p) => `<button class="api-profile${p.id === profile.id ? ' active' : ''}" data-api-profile="${esc(p.id)}"><span class="profile-led${p.has_api_key || p.auth_mode === 'none' ? ' keyed' : ''}"></span><span>${esc(p.name)}<small>${esc(p.model || 'Модель не выбрана')}</small></span></button>`).join('');
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">ПОДКЛЮЧЕНИЕ МОДЕЛЕЙ</div><h1 class="page-title">Подключения API</h1><p class="page-description">Профили хранят адреса, модели, заголовки и параметры. Секреты остаются на локальном backend и не передаются в интерфейс браузера.</p></div><button class="primary-button" id="add-api-profile">+ Новый профиль</button></div>
      <div class="api-layout">
        <aside class="api-list-panel"><div class="api-list-heading">СОХРАНЁННЫЕ ПРОФИЛИ</div>${profileList || '<div class="inspector-empty">Профилей пока нет. Добавь один из шаблонов ниже.</div>'}<div class="api-template-grid"><div class="api-list-heading" style="padding:3px 1px">БЫСТРОЕ ДОБАВЛЕНИЕ</div><button data-api-template="openai">+ OpenAI</button><button data-api-template="openrouter">+ OpenRouter</button><button data-api-template="deepseek">+ DeepSeek</button><button data-api-template="anthropic">+ Anthropic</button><button data-api-template="groq">+ Groq</button><button data-api-template="mistral">+ Mistral</button><button data-api-template="together">+ Together AI</button><button data-api-template="fireworks">+ Fireworks</button><button data-api-template="sambanova">+ SambaNova</button><button data-api-template="siliconflow">+ SiliconFlow</button><button data-api-template="cerebras">+ Cerebras</button><button data-api-template="xai">+ xAI / Grok</button><button data-api-template="gemini">+ Google Gemini</button><button data-api-template="ollama">+ Ollama</button><button data-api-template="lmstudio">+ LM Studio</button><button data-api-template="vllm">+ vLLM</button><button data-api-template="custom">+ OpenAI-compatible / локальный</button></div></aside>
        <section class="form-panel">
          <div class="form-panel-header"><div><h3>${esc(profile.name || 'Новый профиль')}</h3><p>${profile.id ? (profile.has_api_key ? 'Секрет сохранён · поле ключа оставь пустым, чтобы не менять его' : 'Профиль сохранён') : 'Новый профиль подключения'}</p></div>${profile.id ? `<button class="danger-button" id="delete-api-profile">Удалить</button>` : ''}</div>
          <form id="api-profile-form"><div class="form-grid">
            <div class="field"><label>Название профиля</label><input name="name" required value="${esc(profile.name || '')}" placeholder="Например, OpenRouter main"></div>
            <div class="field"><label>Тип протокола</label><select name="protocol"><option value="openai" ${profile.protocol==='openai'?'selected':''}>OpenAI-compatible</option><option value="anthropic" ${profile.protocol==='anthropic'?'selected':''}>Anthropic Messages</option><option value="gemini" ${profile.protocol==='gemini'?'selected':''}>Google Gemini API</option></select></div>
            <div class="field full"><label>Base URL / Endpoint</label><input name="base_url" required value="${esc(profile.base_url || '')}" placeholder="https://api.example.com/v1"><span class="field-note">Укажи базовый адрес. Полный путь запроса задаётся отдельно ниже.</span></div>
            <div class="field"><label>Путь запроса</label><input name="request_path" value="${esc(profile.request_path || (profile.protocol==='anthropic'?'/messages':(profile.protocol==='gemini'?'/models/{model}:generateContent':'/chat/completions')))}" placeholder="/chat/completions"></div>
            <div class="field"><label>Путь списка моделей</label><input name="models_path" value="${esc(profile.models_path || '/models')}" placeholder="/models"></div>
            <div class="field full"><label>Идентификатор модели</label><div style="display:flex;gap:7px"><input name="model" id="api-model-input" list="api-model-list" value="${esc(profile.model || '')}" placeholder="Например: vendor/model-name" style="flex:1"><datalist id="api-model-list"></datalist><button class="secondary-button" type="button" id="fetch-models">Список моделей</button></div><div id="api-model-browser" class="model-browser"></div>${profile.model_metadata ? `<div class="field-note">Кэш метаданных выбранной модели: ${profile.model_metadata.context_length ? `${Number(profile.model_metadata.context_length).toLocaleString('ru-RU')} токенов контекста` : 'контекст неизвестен'}${profile.model_metadata.max_output_tokens ? ` · до ${Number(profile.model_metadata.max_output_tokens).toLocaleString('ru-RU')} выходных токенов` : ''}. Лимиты будут учтены при отправке запроса.</div>` : ''}<span class="field-note">Каталог может дополнительно показать контекст, лимит ответа, цену и поддерживаемые параметры. Если endpoint не поддерживает /models, введи ID вручную.</span></div>
            <div class="field"><label>Авторизация</label><select name="auth_mode"><option value="bearer" ${profile.auth_mode==='bearer'?'selected':''}>Bearer token</option><option value="x-api-key" ${profile.auth_mode==='x-api-key'?'selected':''}>x-api-key (Anthropic)</option><option value="api-key-header" ${profile.auth_mode==='api-key-header'?'selected':''}>api-key header</option><option value="google-api-key" ${profile.auth_mode==='google-api-key'?'selected':''}>x-goog-api-key (Gemini)</option><option value="none" ${profile.auth_mode==='none'?'selected':''}>Без ключа / кастомные заголовки</option></select></div>
            <div class="field"><label>API key / Secret</label><input name="api_key" type="password" autocomplete="new-password" placeholder="${profile.has_api_key ? 'Сохранён. Пустое поле оставит прежний ключ.' : 'Вставь API-ключ'}"><span class="field-note">Ключ не отображается после сохранения.</span></div>
            <div class="field full"><label>Дополнительные HTTP-заголовки (JSON)</label><textarea name="headers" spellcheck="false" placeholder='{"HTTP-Referer":"http://127.0.0.1:8765"}'>${esc(JSON.stringify(profile.headers || {}, null, 2))}</textarea><span class="field-note">В значениях можно использовать <code>{{api_key}}</code> и <code>{{model}}</code>. Для заголовков с токенами используй API key + <code>{{api_key}}</code>, не вставляй секрет прямо в JSON.</span></div>
            <div class="field full check-row"><label><input type="checkbox" name="stream_usage" ${profile.stream_usage !== false ? 'checked' : ''}> Запрашивать token usage в OpenAI-compatible stream</label><span class="field-note">OpenAI и DeepSeek поддерживают usage в streaming. У OpenRouter и Anthropic данные приходят автоматически; для локальных/кастомных endpoint включай только при поддержке.</span></div>
            <div class="field full"><label>Дополнительные параметры запроса (JSON)</label><textarea name="params" spellcheck="false" placeholder='{"frequency_penalty":0.2,"presence_penalty":0.1}'>${esc(JSON.stringify(profile.params || {}, null, 2))}</textarea><span class="field-note">Параметры будут объединены с messages, model, stream и настройками генерации.</span></div>
          </div>
          <div class="api-warning">Кнопка проверки отправляет короткий тестовый запрос выбранной модели. Провайдер может тарифицировать его как обычную генерацию. Проверка не расходует историю текущей сцены.</div>
          <div class="api-actions"><button type="submit" class="primary-button">Сохранить профиль</button><button type="button" class="secondary-button" id="test-api" ${profile.id ? '' : 'disabled'}>Проверить соединение</button><span class="api-message" id="api-feedback"></span></div>
          </form>
        </section>
      </div>
    </div>`;
    $$('[data-api-profile]').forEach((button) => button.addEventListener('click', () => { state.apiEditId = button.dataset.apiProfile; state.apiDraft = null; renderApiPage(); }));
    $$('[data-api-template]').forEach((button) => button.addEventListener('click', () => {
      state.apiDraft = { ...templates[button.dataset.apiTemplate], id: null, has_api_key: false };
      state.apiEditId = null; renderApiPage();
    }));
    $('#add-api-profile').addEventListener('click', () => { state.apiDraft = { ...templates.custom, name: 'Новый API', id: null, has_api_key: false }; state.apiEditId = null; renderApiPage(); });
    $('#api-profile-form').addEventListener('submit', saveApiProfile);
    $('#test-api')?.addEventListener('click', testApiProfile);
    $('#fetch-models')?.addEventListener('click', fetchApiModels);
    $('#delete-api-profile')?.addEventListener('click', async () => {
      if (!await confirmDestructive('Удалить API-профиль', `Профиль «${profile.name}» будет удалён. Сохранённые в нём секреты тоже будут удалены.`)) return;
      try {
        await api(`/api/providers/${profile.id}`, { method: 'DELETE' });
        if (state.providerId === profile.id) state.providerId = '';
        state.apiEditId = null; await loadBootstrap(false); renderPage(); toast('Профиль удалён.');
      } catch (error) { toast(error.message, 'error'); }
    });
  }

  async function saveApiProfile(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (formElement.dataset.saving === 'true') return;
    formElement.dataset.saving = 'true';
    const submitButton = formElement.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Сохраняю…';
    }
    const formData = new FormData(formElement);
    const parseObject = (value, label) => {
      try { const parsed = JSON.parse(value || '{}'); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); return parsed; }
      catch { throw new Error(`${label}: нужен корректный JSON-объект.`); }
    };
    try {
      const payload = Object.fromEntries(formData.entries());
      payload.stream_usage = formElement.querySelector('input[name="stream_usage"]').checked;
      payload.id = state.apiEditId || null;
      payload.headers = parseObject(payload.headers, 'Заголовки');
      payload.params = parseObject(payload.params, 'Параметры');
      if (!payload.api_key) delete payload.api_key;
      const saved = await api('/api/providers', { method: 'POST', body: JSON.stringify(payload) });
      state.apiEditId = saved.id; state.apiDraft = null; state.providerId = saved.id;
      await loadBootstrap(false); renderTopbar(); renderSidebar(); renderPage(); toast('API-профиль сохранён.');
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      formElement.dataset.saving = 'false';
      if (submitButton?.isConnected) {
        submitButton.disabled = false;
        submitButton.textContent = 'Сохранить профиль';
      }
    }
  }

  async function testApiProfile() {
    const profileId = state.apiEditId;
    const profile = state.data.providers.find((p) => p.id === profileId);
    if (!profile) return;
    if (!await confirmInApp('Проверить API-профиль', 'Будет отправлен короткий запрос выбранной модели. Провайдер может тарифицировать его как обычную генерацию.', { confirmLabel: 'Отправить запрос', danger: false })) return;
    const feedback = $('#api-feedback');
    if (!feedback?.isConnected || state.page !== 'api' || state.apiEditId !== profileId) return;
    feedback.textContent = 'Проверяем…'; feedback.classList.remove('error');
    try {
      const result = await api(`/api/providers/${profile.id}/test`, { method: 'POST' });
      if (!feedback.isConnected || state.page !== 'api' || state.apiEditId !== profileId) return;
      feedback.textContent = result.message; feedback.classList.toggle('error', !result.ok);
      toast(result.message, result.ok ? 'success' : 'error');
    } catch (error) {
      if (feedback.isConnected) { feedback.textContent = error.message; feedback.classList.add('error'); }
      toast(error.message, 'error');
    }
  }

  async function fetchApiModels() {
    const feedback = $('#api-feedback');
    const profileId = state.apiEditId;
    if (!profileId) { toast('Сначала сохрани профиль.', 'error'); return; }
    if (!feedback?.isConnected) return;
    feedback.textContent = 'Запрашиваем каталог…'; feedback.classList.remove('error');
    try {
      const result = await api(`/api/providers/${profileId}/models`);
      if (!result.ok || !result.models.length) throw new Error(result.message || 'Список моделей пуст. Введи модель вручную.');
      if (!feedback.isConnected || state.page !== 'api' || state.apiEditId !== profileId) return;
      const modelList = $('#api-model-list');
      if (modelList) modelList.innerHTML = result.models.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
      const browser = $('#api-model-browser');
      if (browser) {
        const compact = result.models.slice(0, 30);
        const pricePerMillion = (value) => { const n = Number(value); return Number.isFinite(n) ? `$${(n * 1000000).toFixed(2)}/M` : ''; };
        browser.innerHTML = compact.map(m => {
          const price = m.pricing || {};
          const priceLabel = [pricePerMillion(price.prompt), pricePerMillion(price.completion)].filter(Boolean).join(' in / ');
          return `<button type="button" class="model-option" data-model-id="${esc(m.id)}"><span><strong>${esc(m.name)}</strong><small>${esc(m.id)}${m.supported_parameters?.length ? ` · ${esc(m.supported_parameters.slice(0, 5).join(', '))}` : ''}</small></span><span class="model-meta">${m.context_length ? `${Number(m.context_length).toLocaleString('ru-RU')} ctx` : ''}${m.max_output_tokens ? ` · ${Number(m.max_output_tokens).toLocaleString('ru-RU')} out` : ''}${priceLabel ? `<br>${esc(priceLabel)}` : ''}</span></button>`;
        }).join('') + (result.models.length > 30 ? `<div class="field-note">Показаны первые 30 из ${result.models.length}; остальные доступны через подсказки поля.</div>` : '');
        $$('[data-model-id]', browser).forEach(button => button.addEventListener('click', () => { $('#api-model-input').value = button.dataset.modelId; }));
      }
      feedback.textContent = result.message;
      toast(result.message);
    } catch (error) {
      if (feedback.isConnected) { feedback.textContent = error.message; feedback.classList.add('error'); }
      toast(error.message, 'error');
    }
  }

  function renderSettingsPage() {
    syncInspectorPanel();
    const s = state.data.settings;
    const makeModePanel = (mode, title, caption) => {
      const c = state.data.mode_settings?.[mode] || {};
      const providers = state.data.providers.filter(p => p.enabled);
      return `<section class="settings-panel mode-settings-panel"><div class="mode-panel-heading"><div><span class="mode-badge">${mode === 'dnd' ? 'D&D' : 'ROLEPLAY'}</span><h3>${title}</h3><p>${caption}</p></div></div><form class="form-grid mode-settings-form" data-mode-settings="${mode}">
        <div class="field full"><label>Провайдер по умолчанию</label><select name="provider_id"><option value="">Не назначен</option>${providers.map(p => `<option value="${esc(p.id)}" ${c.provider_id===p.id?'selected':''}>${esc(p.name)} · ${esc(p.model || 'модель не выбрана')}</option>`).join('')}</select></div>
        ${mode === 'dnd' ? `
        <div class="field"><label>Сложность кампании</label><select name="dnd_difficulty">
          <option value="forgiving" ${(c.dnd_difficulty || 'standard') === 'forgiving' ? 'selected' : ''}>Щадящая</option>
          <option value="standard" ${(c.dnd_difficulty || 'standard') === 'standard' ? 'selected' : ''}>Стандартная</option>
          <option value="gritty" ${(c.dnd_difficulty || 'standard') === 'gritty' ? 'selected' : ''}>Суровая</option>
        </select><span class="field-note">Влияет на рекомендации ведущему по СЛ и цене риска, а не подкручивает случайные результаты.</span></div>
        <div class="field full check-row"><label><input type="checkbox" name="auto_dice_checks" ${c.auto_dice_checks !== false ? 'checked' : ''}> Автоматические проверки кубиком</label><span class="field-note">Мастер сам назначает проверку, характеристику, навык и СЛ. Ember бросает d20 на сервере и передаёт фактический результат модели.</span></div>
        ` : ''}
        <div class="field range-field"><div class="range-head"><label>Temperature</label><output class="range-value" data-range-output="${mode}-temperature">${Number(c.temperature ?? (mode==='dnd' ? 0.72 : 0.95)).toFixed(2)}</output></div><input class="setting-range" data-range-input="${mode}-temperature" name="temperature" type="range" min="0" max="2" step="0.01" value="${esc(c.temperature ?? (mode==='dnd' ? 0.72 : 0.95))}"><div class="range-scale"><span>0</span><span>1</span><span>2</span></div></div>
        <div class="field range-field"><div class="range-head"><label>Top P</label><output class="range-value" data-range-output="${mode}-top_p">${Number(c.top_p ?? 0.95).toFixed(2)}</output></div><input class="setting-range" data-range-input="${mode}-top_p" name="top_p" type="range" min="0" max="1" step="0.01" value="${esc(c.top_p ?? 0.95)}"><div class="range-scale"><span>0</span><span>0.5</span><span>1</span></div></div>
        <div class="field"><label>Max output tokens</label><input name="max_tokens" type="number" min="64" max="32000" step="1" value="${esc(c.max_tokens ?? 1800)}"></div>
        <div class="field"><label>Бюджет контекста</label><input name="context_budget_tokens" type="number" min="2000" max="500000" step="500" value="${esc(c.context_budget_tokens ?? 20000)}"></div>
        <div class="field"><label>Недавняя история</label><input name="recent_budget_tokens" type="number" min="500" max="100000" step="250" value="${esc(c.recent_budget_tokens ?? 9000)}"></div>
        <div class="field"><label>Память / сводка</label><input name="memory_budget_tokens" type="number" min="0" max="100000" step="100" value="${esc(c.memory_budget_tokens ?? 1200)}"></div>
        <div class="field"><label>Поиск старых фрагментов</label><input name="recall_budget_tokens" type="number" min="0" max="100000" step="100" value="${esc(c.recall_budget_tokens ?? 1800)}"></div>
        <div class="field"><label>Лорбук</label><input name="lore_budget_tokens" type="number" min="0" max="100000" step="100" value="${esc(c.lore_budget_tokens ?? 1600)}"></div>
        <div class="field"><label>Интервал сводки (сообщения)</label><input name="summary_every" type="number" min="4" max="200" step="1" value="${esc(c.summary_every ?? 16)}"></div>
        <div class="field"><label>Лимит токенов сводки</label><input name="summary_max_tokens" type="number" min="64" max="4000" step="1" value="${esc(c.summary_max_tokens ?? 650)}"></div>
        <div class="field"><label>Максимум сообщений в истории</label><input name="recent_max_messages" type="number" min="0" max="1000" step="1" value="${esc(c.recent_max_messages ?? 100)}"><span class="field-note">0 — без ограничения количества, действует бюджет токенов.</span></div>
        <div class="field"><label>Старые фрагменты на один запрос</label><input name="recall_max_messages" type="number" min="0" max="100" step="1" value="${esc(c.recall_max_messages ?? 5)}"><span class="field-note">0 — отключить поиск старой истории.</span></div>
        <div class="field"><label>Оставлять свежих сообщений вне сводки</label><input name="summary_keep_recent" type="number" min="2" max="100" step="1" value="${esc(c.summary_keep_recent ?? 4)}"><span class="field-note">Эти сообщения не попадут в долгосрочную сводку.</span></div>
        <div class="field full"><label>Дополнительные параметры генерации (JSON)</label><textarea name="advanced_params" spellcheck="false" style="min-height:110px">${esc(JSON.stringify(c.advanced_params || {}, null, 2))}</textarea><span class="field-note">Параметры передаются API как есть. Примеры: <code>{"frequency_penalty":0.2,"presence_penalty":0.1,"seed":42,"stop":["END"]}</code>. Поддержка полей зависит от провайдера и модели.</span></div>
        <div class="field full"><label>Модель для памяти (необязательно)</label><select name="memory_provider_id"><option value="">Использовать основной API этой сцены</option>${providers.map(p => `<option value="${esc(p.id)}" ${c.memory_provider_id===p.id?'selected':''}>${esc(p.name)} · ${esc(p.model || '')}</option>`).join('')}</select><span class="field-note">Можно назначить более дешёвую модель для периодического сжатия истории. Это отдельные API-запросы и они тоже могут стоить денег.</span></div>
        <div class="field full check-row"><label><input type="checkbox" name="auto_summary" ${c.auto_summary !== false ? 'checked' : ''}> Автоматически обновлять долгосрочную сводку</label><span class="field-note">Сводка обновляется пакетами, а не после каждого сообщения. Полная переписка сохраняется.</span></div>
        <div class="field full check-row"><label><input type="checkbox" name="prompt_cache_enabled" ${c.prompt_cache_enabled !== false ? "checked" : ""}> Включить кеширование промта для Anthropic</label><span class="field-note">Явная кеш-точка ставится после стабильных системных инструкций, до динамической памяти и состояния сцены. OpenAI и Gemini используют кеш провайдера, когда он доступен. Для Anthropic-шлюзов без поддержки cache_control отключи эту опцию.</span></div>
        <div class="field full"><button class="primary-button" type="submit">Сохранить настройки ${mode === 'dnd' ? 'D&D' : 'Roleplay'}</button></div>
      </form></section>`;
    };
    $('#page-content').innerHTML = `<div class="page-wrap">
      <div class="page-title-row"><div><div class="page-kicker">РАЗДЕЛЬНЫЕ ПРОФИЛИ РЕЖИМОВ</div><h1 class="page-title">Настройки ИИ</h1><p class="page-description">Roleplay и D&amp;D имеют независимые модели, параметры генерации, бюджеты контекста и настройки памяти. Переключение режима не перезаписывает другой профиль.</p></div></div>
      <section class="settings-panel app-preferences-panel">
        <div class="mode-panel-heading"><div><span class="mode-badge">ИНТЕРФЕЙС</span><h3>Параметры приложения</h3><p>Общие настройки Ember. Не влияют на персонажей, модели или содержимое кампаний.</p></div></div>
        <form id="app-preferences-form" class="form-grid">
          <div class="field"><label>Плотность интерфейса</label><select name="ui_density">
            <option value="comfortable" ${s.ui_density !== 'compact' ? 'selected' : ''}>Обычная</option>
            <option value="compact" ${s.ui_density === 'compact' ? 'selected' : ''}>Компактная</option>
          </select><span class="field-note">Компактный режим уменьшает промежутки и высоту элементов.</span></div>
          <div class="field"><label>Размер текста сообщений</label><select name="chat_text_size">
            <option value="small" ${s.chat_text_size === 'small' ? 'selected' : ''}>Маленький</option>
            <option value="normal" ${!s.chat_text_size || s.chat_text_size === 'normal' ? 'selected' : ''}>Обычный</option>
            <option value="large" ${s.chat_text_size === 'large' ? 'selected' : ''}>Крупный</option>
          </select><span class="field-note">Меняет только размер текста сообщений.</span></div>
          <div class="field full check-row"><label><input type="checkbox" name="show_message_timestamps" ${s.show_message_timestamps === 'true' ? 'checked' : ''}> Показывать время сообщений</label><span class="field-note">Время каждого сообщения отображается рядом с именем автора.</span></div>
          <div class="field full check-row"><label><input type="checkbox" name="send_on_enter" ${s.send_on_enter !== 'false' ? 'checked' : ''}> Отправлять сообщение клавишей Enter</label><span class="field-note">При отключении Enter создаёт новую строку, а отправка выполняется сочетанием Ctrl+Enter или Cmd+Enter.</span></div>
          <div class="field full check-row"><label><input type="checkbox" name="ui_animations" ${s.ui_animations !== 'false' ? 'checked' : ''}> Анимации интерфейса</label><span class="field-note">Плавные переходы между разделами и небольшие состояния наведения. Системное ограничение движения браузера всё равно соблюдается.</span></div>
          <div class="field full check-row"><label><input type="checkbox" name="context_panel_default" ${s.context_panel_default !== 'false' ? 'checked' : ''}> Показывать контекстную панель по умолчанию</label><span class="field-note">Кнопка панели также доступна в верхней панели сцены. Выбранное состояние запоминается.</span></div>
          <div class="field full check-row"><label><input type="checkbox" name="confirm_before_delete" ${s.confirm_before_delete !== 'false' ? 'checked' : ''}> Подтверждать удаление</label><span class="field-note">Отключение убирает дополнительное подтверждение для удаления сцен, персонажей, миров и записей.</span></div>
          <div class="field full"><button class="primary-button" type="submit">Сохранить параметры приложения</button></div>
        </form>
      </section>
      <section class="settings-panel global-persona"><h3>Общие сведения об игроке</h3><form id="persona-form" class="form-grid"><div class="field"><label>Имя игрока</label><input name="user_name" value="${esc(s.user_name || 'Игрок')}"></div><div class="field full"><label>Персона / краткое описание игрока</label><textarea name="user_persona" style="min-height:90px">${esc(s.user_persona || '')}</textarea></div><div class="field full"><button class="primary-button" type="submit">Сохранить</button></div></form></section>
      <section class="settings-panel translation-panel"><div class="mode-panel-heading"><div><span class="mode-badge">GOOGLE TRANSLATE</span><h3>Автоматический перевод ответов</h3><p>После генерации Ember переводит текст через веб-переводчик Google. Исходный текст остаётся доступен по кнопке «Показать оригинал».</p></div></div>
        <form id="translation-form" class="form-grid">
          <div class="field"><label>Язык перевода</label><select name="translation_language">
            ${['Русский','English','Čeština','Українська','Polski','Deutsch','Français','Español','Italiano','Português','日本語','中文','한국어'].map((language) => `<option value="${esc(language)}" ${(s.translation_language || 'Русский') === language ? 'selected' : ''}>${esc(language)}</option>`).join('')}
          </select></div>
          <div class="field full check-row"><label><input type="checkbox" name="auto_translate" ${s.auto_translate === 'true' ? 'checked' : ''}> Переводить каждый ответ автоматически</label><span class="field-note">Для перевода не нужен API-ключ и не расходуются токены твоей AI-модели. Используется публичный веб-endpoint Google Translate: он не является официальным Cloud API и может меняться или ограничивать частые запросы. Текст ответа отправляется серверам Google.</span></div>
          <div class="field full"><button class="primary-button" type="submit">Сохранить переводчик</button></div>
        </form>
      </section>
      <div class="mode-settings-grid">${makeModePanel('roleplay','Обычная ролевая игра','Более свободная подача, характеры, эмоции и длинные сцены.')}${makeModePanel('dnd','Dungeons & Dragons','Более сдержанная генерация, точность правил и игровое состояние.')}</div>
      <div class="api-warning" style="margin-top:15px"><strong>Как работает память.</strong> Полная история остаётся локально. В каждый запрос попадают системные инструкции, краткая сводка, закреплённые факты, несколько старых фрагментов, найденных по ключевым словам и ограниченное окно последних сообщений. Подсчёт контекста до запроса приблизительный; точные цифры берутся из usage API, когда провайдер их возвращает.</div>
    </div>`;
    $('#app-preferences-form').addEventListener('submit', (event) => saveSettingsForm(event, [
      'ui_density', 'chat_text_size', 'ui_animations', 'show_message_timestamps',
      'send_on_enter', 'context_panel_default', 'confirm_before_delete',
    ]));
    $('#persona-form').addEventListener('submit', (event) => saveSettingsForm(event, ['user_name','user_persona']));
    $('#translation-form').addEventListener('submit', (event) => saveSettingsForm(event, ['translation_language','auto_translate']));
    $$('[data-range-input]').forEach((input) => input.addEventListener('input', () => {
      const output = document.querySelector(`[data-range-output="${input.dataset.rangeInput}"]`);
      if (output) output.textContent = Number(input.value).toFixed(2);
    }));
    $$('.mode-settings-form').forEach(form => form.addEventListener('submit', async (event) => {
      event.preventDefault(); const mode = form.dataset.modeSettings; const values = {};
      new FormData(form).forEach((value, key) => { values[key] = value; });
      values.auto_summary = $('input[name="auto_summary"]', form).checked;
      values.prompt_cache_enabled = $('input[name="prompt_cache_enabled"]', form).checked;
      if (mode === 'dnd') {
        values.auto_dice_checks = $('input[name="auto_dice_checks"]', form).checked;
        values.dnd_difficulty = form.elements.namedItem('dnd_difficulty').value;
      }
      try {
        values.advanced_params = JSON.parse(values.advanced_params || "{}");
        if (!values.advanced_params || typeof values.advanced_params !== "object" || Array.isArray(values.advanced_params)) throw new Error("Параметры генерации должны быть JSON-объектом.");
        const config = await api(`/api/mode-settings/${mode}`, { method: 'POST', body: JSON.stringify({ values }) });
        state.data.mode_settings[mode] = config;
        toast(`Настройки ${mode === 'dnd' ? 'D&D' : 'Roleplay'} сохранены.`);
      } catch (error) { toast(error.message, 'error'); }
    }));
  }

  async function saveSettingsForm(event, keys) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const values = {};
    keys.forEach((key) => {
      const control = event.currentTarget.elements.namedItem(key);
      values[key] = control?.type === 'checkbox' ? String(control.checked) : form.get(key);
    });
    try {
      state.data.settings = await api('/api/settings', { method: 'POST', body: JSON.stringify({ values }) });
      applyAppPreferences();
      if (Object.prototype.hasOwnProperty.call(values, 'context_panel_default')) {
        state.inspectorVisible = values.context_panel_default === true || values.context_panel_default === 'true';
        syncInspectorPanel();
      }
      toast('Настройки сохранены.');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function loadBootstrap(render = true) {
    state.data = await api('/api/bootstrap');
    applyAppPreferences();
    state.inspectorVisible = state.data.settings?.context_panel_default !== 'false';
    state.data.prompts = state.data.prompts_by_mode?.[state.currentMode] || state.data.prompts || [];
    const modeDefault = state.data.mode_settings?.[state.currentMode]?.provider_id || '';
    if (!state.providerId || !state.data.providers.some((p) => p.id === state.providerId && p.enabled)) {
      const enabled = state.data.providers.find((p) => p.id === modeDefault && p.enabled) || state.data.providers.find((p) => p.enabled);
      state.providerId = enabled?.id || '';
    }
    if (render) { renderTopbar(); renderSidebar(); renderPage(); }
  }

  async function switchMode(mode) {
    setModeMenu(false);
    if (!['roleplay', 'dnd'].includes(mode) || mode === state.currentMode) return;
    stopCurrentGeneration({ silent: true });
    const requestId = ++state.modeSwitchRequest;
    state.currentMode = mode;
    state.data.prompts = state.data.prompts_by_mode?.[mode] || [];
    state.providerId = state.data.mode_settings?.[mode]?.provider_id || '';
    const next = state.data.chats.find(chat => (chat.mode || 'roleplay') === mode);
    if (next) await loadChat(next.id, false);
    else await createDefaultChat(mode);
    if (requestId !== state.modeSwitchRequest || state.currentMode !== mode) return;
    renderTopbar(); renderSidebar(); renderPage();
    syncInspectorPanel();
  }

  async function boot() {
    try {
      await loadBootstrap(false);
      if (!state.data.chats.length) await createDefaultChat('roleplay');
      else await loadChat(state.data.chats[0].id, false);
      renderTopbar(); renderSidebar(); renderPage();
    } catch (error) {
      $('#page-content').innerHTML = `<div class="page-wrap"><div class="empty-library"><strong>Не удалось запустить Ember</strong>${esc(error.message)}<p>Проверь, что локальный сервер запущен. Перезапусти start_windows.bat.</p></div></div>`;
    }
  }

  // Global navigation and scene list.
  $$('.nav-item[data-page]').forEach((button) => button.addEventListener('click', () => setPage(button.dataset.page)));
  $('#new-scene').addEventListener('click', openNewSceneModal);
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
    if ($('#modal-root').childElementCount) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    event.preventDefault();
    openNewSceneModal();
  });
  $('#active-mode-trigger').addEventListener('click', () => {
    setModeMenu($('#active-mode-menu').hidden);
  });
  $('#active-mode-menu').addEventListener('click', (event) => {
    const option = event.target.closest('[data-mode-option]');
    if (!option) return;
    setModeMenu(false);
    switchMode(option.dataset.modeOption).catch(error => toast(error.message, 'error'));
  });
  $('#active-mode-trigger').addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setModeMenu(true);
    }
  });
  $('#active-mode-menu').addEventListener('keydown', (event) => {
    const options = [...$('#active-mode-menu').querySelectorAll('[data-mode-option]')];
    const current = options.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault(); setModeMenu(false); $('#active-mode-trigger').focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      options[(current + direction + options.length) % options.length]?.focus();
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!$('#mode-switcher')?.contains(event.target)) setModeMenu(false);
  });
  $('#active-provider').addEventListener('change', async (event) => {
    state.providerId = event.target.value;
    if (state.chatId) {
      try { state.chat = await api(`/api/chats/${state.chatId}`, { method: 'PATCH', body: JSON.stringify({ provider_id: state.providerId || null }) }); }
      catch (error) { toast(error.message, 'error'); }
    }
    renderPage();
  });
  $('#chat-list').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-chat-id]');
    if (!button) return;
    try { await loadChat(button.dataset.chatId); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#scene-search').addEventListener('input', renderSidebar);
  $('#rail-refresh').addEventListener('click', async () => { await loadBootstrap(false); renderSidebar(); toast('Список обновлён.'); });
  $('#open-settings').addEventListener('click', () => setPage('settings'));
  $('#inspector-close').addEventListener('click', () => setInspectorVisible(false));
  $('#toggle-inspector').addEventListener('click', () => setInspectorVisible(!state.inspectorVisible));

  $('#inspector-reopen').addEventListener('click', () => setInspectorVisible(true));

  boot();
})();
