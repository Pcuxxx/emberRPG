(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = { view: 'overview', chatId: '', data: null, campaignState: [], sceneState: [], sheet: null, sheetCharacterId: '', abilityProposal: null, abilityManualChanged: false, npcs: [], encounters: [], lore: [], loreScopeType: '', loreScopeId: '', messages: [], gallery: [], searchResults: [], contextPreview: null };
  const root = $('#view-root');

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, { ...options, headers });
    const type = response.headers.get('content-type') || '';
    const body = type.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) throw new Error(typeof body === 'string' ? body : (body.detail || body.message || `HTTP ${response.status}`));
    return body;
  }

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const pretty = (value) => JSON.stringify(value ?? {}, null, 2);
  const selectedChat = () => state.data?.chat || null;
  const campaignId = () => selectedChat()?.campaign_id || '';
  const primaryCharacterId = () => selectedChat()?.character_id || state.data?.participants?.[0]?.character_id || '';
  const selectOptions = (items, selected, label, value = 'id') => items.map(item => `<option value="${esc(item[value])}" ${String(item[value]) === String(selected || '') ? 'selected' : ''}>${esc(item[label] || item.name || item.title || 'Без названия')}</option>`).join('');
  const notify = (message, error = false) => {
    const item = document.createElement('div'); item.className = `toast${error ? ' error' : ''}`; item.textContent = message;
    $('#toast-stack').append(item); setTimeout(() => item.remove(), 3800);
  };
  const setBusy = (button, busy, label = 'Сохраняем…') => {
    if (!button) return;
    if (busy) { button.dataset.originalText = button.textContent; button.textContent = label; button.disabled = true; }
    else { button.textContent = button.dataset.originalText || button.textContent; button.disabled = false; }
  };
  const pageHeader = (eyebrow, title, description, action = '') => `
    <div class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p class="page-description">${esc(description)}</p></div>${action}</div>`;
  const empty = (title, text) => `<div class="empty"><strong>${esc(title)}</strong>${esc(text)}</div>`;
  const panel = (title, subtitle, content, action = '') => `<section class="panel"><div class="panel-head"><div><h2>${esc(title)}</h2>${subtitle ? `<div class="panel-subtitle">${esc(subtitle)}</div>` : ''}</div>${action}</div>${content}</section>`;

  async function saveNpcForm(form) {
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const payload = Object.fromEntries(data.entries());
    payload.campaign_id = campaignId() || null;
    payload.chat_id = campaignId() ? null : state.chatId;
    payload.knowledge = String(payload.knowledge || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    try { payload.relationships = payload.relationships ? JSON.parse(payload.relationships) : {}; }
    catch { throw new Error('Отношения должны быть корректным JSON-объектом.'); }
    try { payload.statblock = payload.statblock ? JSON.parse(payload.statblock) : null; }
    catch { throw new Error('Статблок NPC содержит повреждённый JSON. Сгенерируй его заново.'); }
    await api('/api/advanced/npcs', { method: 'POST', body: JSON.stringify(payload) });
    notify('NPC и его боевой профиль сохранены.');
    form.reset();
    $('#npc-statblock-preview').innerHTML = '';
    await refreshAll('npcs');
  }

  async function loadOverview(preferredId = state.chatId) {
    const query = preferredId ? `?chat_id=${encodeURIComponent(preferredId)}` : '';
    state.data = await api(`/api/advanced/overview${query}`);
    state.chatId = state.data.chat?.id || '';
    const select = $('#scene-select');
    select.innerHTML = state.data.chats.length
      ? state.data.chats.map(chat => `<option value="${esc(chat.id)}" ${chat.id === state.chatId ? 'selected' : ''}>${esc(chat.title)} · ${chat.mode === 'dnd' ? 'D&D' : 'RP'}</option>`).join('')
      : '<option value="">Нет созданных сцен</option>';
    $('#pending-count').textContent = String((state.data.proposals || []).filter(p => p.status === 'pending').length);
    return state.data;
  }

  function nav(view) {
    state.view = view;
    $$('.side-item[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    render().catch(error => notify(error.message, true));
  }

  async function render() {
    if (!state.data) {
      root.innerHTML = '<div class="loading"><span class="spinner"></span><span>Загружаем игровые данные…</span></div>';
      await loadOverview();
    }
    if (!state.chatId && state.view !== 'backup') {
      root.innerHTML = `${pageHeader('Начало работы', 'Пока нет игровых сцен', 'Здесь собраны все инструменты игрового раздела. Большинству из них нужна хотя бы одна сцена; резервные копии доступны и без неё.')}${renderToolDirectory()}${empty('Рабочее пространство пусто', 'Перейди в Ember и создай первую сцену. После этого станут доступны листы, NPC, столкновения и остальные инструменты.')}`;
      return;
    }
    const views = { overview: renderOverview, state: renderState, characters: renderCharacters, npcs: renderNPCs, encounter: renderEncounter, proposals: renderProposals, history: renderHistory, context: renderContext, knowledge: renderKnowledge, lore: renderLore, backup: renderBackup };
    await views[state.view]();
  }

  function renderToolDirectory() {
    const tools = [
      { id: 'state', icon: '◈', group: 'КАМПАНИЯ', title: 'Состояние мира', description: 'Три слоя данных: кампания, персонаж и текущая сцена.' },
      { id: 'characters', icon: '♙', group: 'КАМПАНИЯ', title: 'Листы и группа', description: 'Характеристики, HP, КБ, ресурсы, экипировка и галерея.' },
      { id: 'npcs', icon: '♟', group: 'МИР', title: 'NPC и отношения', description: 'Мотивы, цели, секреты, память, знания и связи персонажей.' },
      { id: 'lore', icon: '✳', group: 'МИР', title: 'Лорбук', description: 'Правила, факты мира и записи с условиями активации.' },
      { id: 'knowledge', icon: '▤', group: 'МИР', title: 'База знаний', description: 'Импорт документов и локальный поиск по материалам кампании.' },
      { id: 'encounter', icon: '⚔', group: 'ЗА СТОЛОМ', title: 'Столкновения', description: 'Инициатива, раунды, HP, КБ, состояния и эффекты.' },
      { id: 'proposals', icon: '⇄', group: 'ЗА СТОЛОМ', title: 'Изменения от ИИ', description: 'Проверяй предложения модели и принимай или отклоняй их вручную.' },
      { id: 'history', icon: '⌁', group: 'ЗА СТОЛОМ', title: 'Ветки истории', description: 'Снимки, ответвления, восстановление и повторная генерация.' },
      { id: 'context', icon: '⌗', group: 'ИНСТРУМЕНТЫ', title: 'Инспектор контекста', description: 'Просмотр данных и фрагментов истории, подготовленных для запроса.' },
      { id: 'backup', icon: '⤓', group: 'ИНСТРУМЕНТЫ', title: 'Резервные копии', description: 'Создание и восстановление резервной копии локальной базы SQLite.' },
    ];
    return `
      <section class="tool-directory" aria-labelledby="tool-directory-title">
        <div class="tool-directory-head">
          <div>
            <div class="tool-directory-eyebrow">КАТАЛОГ ВОЗМОЖНОСТЕЙ</div>
            <h2 id="tool-directory-title">Все инструменты раздела</h2>
            <p>Не просто одна кнопка: здесь собраны 10 отдельных инструментов для ведения кампании и работы с игровым состоянием.</p>
          </div>
          <span class="tool-directory-count">10 инструментов</span>
        </div>
        <div class="tool-directory-grid">
          ${tools.map(tool => `
            <button type="button" class="tool-directory-card" data-go="${tool.id}" ${!state.chatId && tool.id !== 'backup' ? 'disabled title="Сначала создай игровую сцену"' : ''} aria-label="Открыть: ${tool.title}">
              <span class="tool-directory-icon" aria-hidden="true">${tool.icon}</span>
              <span class="tool-directory-copy">
                <small>${tool.group}</small>
                <strong>${tool.title}</strong>
                <span>${!state.chatId && tool.id !== 'backup' ? 'Сначала создай игровую сцену, чтобы использовать этот инструмент.' : tool.description}</span>
              </span>
              <span class="tool-directory-arrow" aria-hidden="true">↗</span>
            </button>
          `).join('')}
        </div>
      </section>`;
  }

  function renderOverview() {
    const data = state.data; const chat = selectedChat();
    const pending = (data.proposals || []).filter(p => p.status === 'pending').length;
    const docs = data.documents || [];
    const participantCount = (data.participants || []).length;
    const currentEncounter = data.encounter;
    root.innerHTML = `${pageHeader('CAMPAIGN CONTROL', 'Обзор кампании', 'Состояние мира, группа, NPC и игровые инструменты собраны в одном месте. Записанные данные передаются модели как контекст, а изменения от ИИ требуют подтверждения.')}
      ${renderToolDirectory()}
      <div class="grid">
        <div class="col-12"><div class="stat-grid">
          <div class="stat-box"><strong>${participantCount}</strong><span>Персонажей в группе</span></div>
          <div class="stat-box"><strong>${(data.npcs || []).length}</strong><span>NPC в базе</span></div>
          <div class="stat-box"><strong>${pending}</strong><span>Изменений ждут проверки</span></div>
          <div class="stat-box"><strong>${docs.length}</strong><span>Документов в базе знаний</span></div>
        </div></div>
        <div class="col-8">${panel('Текущая сцена', 'Активный контекст игры', `
          <div class="quick-list">
            <div class="quick-row"><span>Название</span><strong>${esc(chat.title)}</strong></div>
            <div class="quick-row"><span>Режим</span><strong>${chat.mode === 'dnd' ? 'D&D / Dungeon Master' : 'Свободная ролевая игра'}</strong></div>
            <div class="quick-row"><span>Кампания</span><strong>${esc(data.campaigns.find(c => c.id === chat.campaign_id)?.name || 'Не привязана')}</strong></div>
            <div class="quick-row"><span>Основной персонаж</span><strong>${esc(data.characters.find(c => c.id === chat.character_id)?.name || 'Не выбран')}</strong></div>
            <div class="quick-row"><span>Последнее изменение</span><strong>${esc(new Date(chat.updated_at).toLocaleString())}</strong></div>
          </div>
          <div class="divider"></div><div class="button-row">
            <button class="btn primary" data-go="state">Изменить состояние мира</button>
            <button class="btn" data-go="characters">Открыть группу</button>
            <button class="btn" data-go="history">История и ветки</button>
          </div>`)}
        </div>
        <div class="col-4">${panel('Состояние систем', 'Что уже подключено к этой сцене', `
          <div class="quick-list">
            <div class="quick-row"><span>Кампания</span><strong>${chat.campaign_id ? '<span class="pill success">Связана</span>' : '<span class="pill">Не выбрана</span>'}</strong></div>
            <div class="quick-row"><span>Столкновение</span><strong>${currentEncounter ? `<span class="pill ${currentEncounter.status === 'active' ? 'success' : ''}">${esc(currentEncounter.status)}</span>` : '<span class="pill">Нет активного</span>'}</strong></div>
            <div class="quick-row"><span>База знаний</span><strong>${docs.length} документов</strong></div>
            <div class="quick-row"><span>Очередь ИИ</span><strong>${pending ? `<span class="pill warning">${pending} ожидает</span>` : '<span class="pill success">Проверена</span>'}</strong></div>
          </div>`)}
        </div>
        <div class="col-6">${panel('Быстрые действия', 'Самое нужное под рукой', `
          <div class="list">
            <div class="list-item"><div class="list-item-head"><strong>Разобрать последний ответ</strong><span class="pill">AI</span></div><p>Модель предложит изменения HP, предметов, отношений и флагов мира. Ничего не сохранится без твоего принятия.</p><div class="button-row"><button class="btn small primary" data-action="generate-proposals">Проверить изменения</button></div></div>
            <div class="list-item"><div class="list-item-head"><strong>Создать столкновение</strong><span class="pill">Combat</span></div><p>Инициатива, раунды, HP, КБ и эффекты с длительностью.</p><div class="button-row"><button class="btn small" data-action="create-encounter">Новое столкновение</button></div></div>
          </div>`)}
        </div>
        <div class="col-6">${panel('Последние NPC', 'Персонажи мира и их мотивация', (data.npcs || []).length ? `<div class="list">${data.npcs.slice(0,4).map(npc => `<div class="list-item"><div class="list-item-head"><strong>${esc(npc.name)}</strong><span class="muted small-text">${esc(npc.role)}</span></div><p>${esc(npc.motivation || npc.description || 'Мотивация пока не описана.')}</p></div>`).join('')}</div>` : empty('NPC пока нет', 'Добавь важных персонажей мира и их секреты.') , '<button class="btn small" data-go="npcs">Управление NPC</button>')}
        </div>
      </div>`;
  }

  async function loadScopeState(scope) {
    if (scope === 'campaign') {
      if (!campaignId()) return [];
      state.campaignState = await api(`/api/advanced/campaigns/${campaignId()}/state`);
      return state.campaignState;
    }
    if (scope === 'character') {
      const characterId = primaryCharacterId();
      if (!characterId) return [];
      state.characterState = await api(`/api/advanced/characters/${characterId}/state`);
      return state.characterState;
    }
    state.sceneState = await api(`/api/advanced/scenes/${state.chatId}/state`);
    return state.sceneState;
  }

  function stateRows(rows, scope) {
    const list = rows.map(row => `<div class="key-value" data-key-row>
      <input type="text" value="${esc(row.state_key)}" aria-label="Ключ" readonly>
      <input type="text" value="${esc(typeof row.value === 'string' ? row.value : JSON.stringify(row.value))}" data-value-key="${esc(row.state_key)}" aria-label="Значение">
      <div class="button-row compact"><button class="btn small" data-action="save-state" data-scope="${scope}" data-key="${esc(row.state_key)}">Сохранить</button><button class="btn small danger" data-action="delete-state" data-scope="${scope}" data-key="${esc(row.state_key)}" title="Удалить запись">×</button></div>
    </div>`).join('');
    return list || '<div class="small-text quiet">Записей пока нет.</div>';
  }

  async function renderState() {
    const chat = selectedChat();
    const campaignRows = await loadScopeState('campaign');
    const characterRows = await loadScopeState('character');
    const sceneRows = await loadScopeState('scene');
    const currentCharacter = state.data.characters.find(c => c.id === primaryCharacterId());
    root.innerHTML = `${pageHeader('CANONICAL RECORD', 'Состояние мира', 'Три независимых слоя: общие факты кампании, постоянное состояние персонажа и локальные последствия сцены. Изменения переносятся между сценами только через правильную область.')}
      <div class="grid">
        <div class="col-6">${panel('Мир кампании', 'Общее для всех сцен этой кампании', chat.campaign_id ? `
          <div class="state-rows" id="campaign-state-rows">${stateRows(campaignRows, 'campaign')}</div>
          <div class="divider"></div>
          <form id="add-campaign-state" class="form-grid">
            <label class="field">Ключ<input name="key" required maxlength="100" placeholder="Например: город / правитель"></label>
            <label class="field">Значение<input name="value" required placeholder="Что известно"></label>
            <div class="wide button-row"><button class="btn primary" type="submit">Добавить запись</button><button class="btn ghost" type="button" data-action="reload-state">Обновить</button></div>
          </form>` : empty('Сцена не связана с кампанией', 'Выбери кампанию в основном редакторе сцены, чтобы использовать общее состояние мира.') )}
        </div>
        <div class="col-6">${panel(`Персонаж · ${currentCharacter ? currentCharacter.name : 'не выбран'}`, 'Постоянное состояние конкретного персонажа во всех его сценах', currentCharacter ? `
          <div class="state-rows">${stateRows(characterRows, 'character')}</div>
          <div class="divider"></div>
          <form id="add-character-state" class="form-grid">
            <label class="field">Ключ<input name="key" required maxlength="100" placeholder="Например: ранение / клятва"></label>
            <label class="field">Значение<input name="value" required placeholder="Что сохраняется за персонажем"></label>
            <div class="wide"><button class="btn primary" type="submit">Добавить запись</button></div>
          </form>` : empty('Персонаж не выбран', 'Назначь основной персонаж сцене или добавь его в группу.') )}
        </div>
        <div class="col-6">${panel('Состояние сцены', 'Локальные данные этого эпизода', `
          <div id="scene-state-rows">${stateRows(sceneRows, 'scene')}</div>
          <div class="divider"></div>
          <form id="add-scene-state" class="form-grid">
            <label class="field">Ключ<input name="key" required maxlength="100" placeholder="Например: ключ от башни"></label>
            <label class="field">Значение<input name="value" required placeholder="Получен / утерян / 3"></label>
            <div class="wide button-row"><button class="btn primary" type="submit">Добавить запись</button><button class="btn ghost" type="button" data-action="reload-state">Обновить</button></div>
          </form>`)}
        </div>
        <div class="col-12">${panel('Как работает сохранение', '', `
          <div class="two-col">
            <div><h3>Мир кампании</h3><p class="panel-subtitle">Фракции, политика, мировые события, постоянные изменения локаций и глобальные сюжетные флаги. Все сцены одной кампании получают один и тот же слой.</p></div>
            <div><h3>Состояние персонажа</h3><p class="panel-subtitle">Здоровье, личные ресурсы, известные факты, постоянные предметы и последствия, которые должны следовать за героем между сценами.</p></div>
            <div><h3>Состояние сцены</h3><p class="panel-subtitle">Локальные предметы, временные эффекты, найденные улики, решения и изменения, которые не должны автоматически переходить в другую кампанию.</p></div>
          </div><div class="divider"></div><p class="small-text muted">Записи хранятся как структурированные значения JSON. Принятые значения попадают в контекст модели с пометкой, что это данные игрового мира, а не новые системные инструкции.</p>`)}
        </div>
      </div>`;
  }

  async function loadCharacterSheet(characterId) {
    state.sheetCharacterId = characterId;
    state.abilityProposal = null;
    state.abilityManualChanged = false;
    state.sheet = await api(`/api/advanced/characters/${characterId}/sheet`);
    state.gallery = await api(`/api/advanced/characters/${characterId}/gallery`);
  }

  const abilityLabels = { str: 'Сила', dex: 'Ловкость', con: 'Телосложение', int: 'Интеллект', wis: 'Мудрость', cha: 'Харизма' };
  const abilityModifier = (score) => Math.floor((Number(score) - 10) / 2);
  function abilityGenerationMarkup(generation, saved) {
    if (!generation) return '';
    const reasons = Object.keys(abilityLabels).map((key) => {
      const score = Number(generation.scores[key]);
      return '<div><b>' + abilityLabels[key] + ' · ' + score + '</b>' +
        '<span>' + esc(generation.rationale[key] || '') + '</span>' +
        '<small>Стоимость: ' + Number(generation.point_costs[key] || 0) + '</small></div>';
    }).join('');
    return '<div class="ability-generation-summary">' +
      '<div class="ability-generation-title"><strong>' + (saved ? 'ИИ-распределение сохранено' : 'Предложение ИИ готово') + '</strong>' +
      '<span class="pill success">27 / 27 очков</span></div>' +
      '<p>' + esc(generation.summary || 'Распределение прошло проверку Point Buy.') + '</p>' +
      '<div class="ability-generation-reasons">' + reasons + '</div>' +
      '<div class="field-help">D&D 5e · Point Buy · модель: ' + esc(generation.model || 'выбранный провайдер') +
      ' · базовые значения до бонусов предыстории и вида.</div></div>';
  }

  async function renderCharacters() {
    const data = state.data;
    const options = data.characters || [];
    const characterId = state.sheetCharacterId && options.some(c => c.id === state.sheetCharacterId) ? state.sheetCharacterId : (primaryCharacterId() || options[0]?.id || '');
    if (characterId) await loadCharacterSheet(characterId);
    const participants = data.participants || [];
    const gallery = state.gallery || [];
    const sheet = state.sheet?.sheet || {};
    const abilities = sheet.abilities || {};
    const hp = sheet.hp || {};
    const modifiers = sheet.derived?.ability_modifiers || {};
    const abilityNames = { str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР' };
    const extraFields = {
      background: sheet.background || '', saving_throws: sheet.saving_throws || [], skills: sheet.skills || {},
      spell_slots: sheet.spell_slots || {}, resources: sheet.resources || [], proficiencies: sheet.proficiencies || {},
      attacks: sheet.attacks || [], features: sheet.features || [], notes: sheet.notes || ''
    };
    root.innerHTML = `${pageHeader('CHARACTER SHEETS', 'Персонажи и группа', 'Редактируемый лист героя, характеристики, ресурсы, группа и галерея. Структурированные данные проверяются сервером, а правила системы не угадываются автоматически.')}
      <div class="grid">
        <div class="col-12 panel"><div class="form-grid">
          <label class="field">Редактируемый персонаж<select id="sheet-character">${selectOptions(options, characterId, 'name')}</select></label>
          <label class="field">Участник сцены<select id="add-participant-select"><option value="">Выбрать персонажа…</option>${selectOptions(options.filter(c => !participants.some(p => p.character_id === c.id)), '', 'name')}</select></label>
        </div><div class="button-row" style="margin-top:10px"><button class="btn" data-action="add-participant">Добавить в группу</button><span class="field-help">Карточки остаются едиными между сценами, в группе хранятся только ссылки на них.</span></div></div>
        <div class="col-8">${panel('Лист персонажа', 'Основные характеристики и игровые показатели', characterId ? `
          <div class="sheet-toolbar"><div><span class="pill">${esc(sheet.system || 'Своя система')}</span><span class="pill">Редакция ${state.sheet.revision}</span></div><div class="button-row"><button class="btn small" data-action="generate-abilities" ${/d&d|dnd|dungeons & dragons/i.test(String(sheet.system || 'D&D 5e')) ? '' : 'disabled title="Доступно для D&D 5e"'}>ИИ · 27 очков</button><button class="btn small primary" data-action="save-sheet">Сохранить изменения</button></div></div>
          <div class="sheet-fields">
            <label class="field">Игровая система<input id="sheet-system" maxlength="80" value="${esc(sheet.system || 'D&D 5e')}"></label>
            <label class="field">Предыстория<input id="sheet-background" maxlength="200" value="${esc(sheet.background || '')}"></label>
            <label class="field">Раса<input id="sheet-race" maxlength="100" value="${esc(sheet.race || '')}"></label>
            <label class="field">Класс / роль<input id="sheet-class" maxlength="100" value="${esc(sheet.class || '')}"></label>
            <label class="field">Уровень<input id="sheet-level" type="number" min="1" max="100" value="${Number(sheet.level || 1)}"></label>
            <label class="field">Опыт<input id="sheet-experience" type="number" min="0" max="2000000000" value="${Number(sheet.experience || 0)}"></label>
            <label class="field">Бонус мастерства<input id="sheet-proficiency" type="number" min="0" max="20" value="${Number(sheet.proficiency_bonus ?? 2)}"></label>
          </div>
          <div class="sheet-section-title"><div><h3>Характеристики</h3><span>Значение и рассчитанный модификатор</span></div></div>
          <div class="ability-grid">${Object.entries(abilityNames).map(([key,label]) => `<label class="ability-card"><span>${label}</span><input data-ability="${key}" type="number" min="1" max="30" value="${Number(abilities[key] ?? 10)}"><strong>${Number(modifiers[key] ?? Math.floor((Number(abilities[key] ?? 10)-10)/2)) >= 0 ? '+' : ''}${Number(modifiers[key] ?? Math.floor((Number(abilities[key] ?? 10)-10)/2))}</strong></label>`).join('')}</div>
          <div id="ability-generation-result">${abilityGenerationMarkup(sheet.ability_generation, true)}</div>
          <p class="field-help">Для D&D 5e ИИ может распределить ровно 27 очков Point Buy. Сервер проверяет бюджет и пределы 8–15; модификаторы рассчитываются отдельно. Это базовые значения до бонусов предыстории и вида.</p>
          <div class="sheet-section-title"><div><h3>Выживание и передвижение</h3><span>Ключевые показатели для сцены и боя</span></div></div>
          <div class="sheet-fields sheet-combat-fields">
            <label class="field">Текущие HP<input id="sheet-hp-current" type="number" min="0" max="100000" value="${Number(hp.current ?? 10)}"></label>
            <label class="field">Максимум HP<input id="sheet-hp-maximum" type="number" min="1" max="100000" value="${Number(hp.maximum ?? 10)}"></label>
            <label class="field">Временные HP<input id="sheet-hp-temporary" type="number" min="0" max="100000" value="${Number(hp.temporary ?? 0)}"></label>
            <label class="field">Класс брони<input id="sheet-ac" type="number" min="0" max="100" value="${Number(sheet.armor_class ?? 10)}"></label>
            <label class="field">Инициатива<input id="sheet-initiative" type="number" min="-30" max="30" value="${Number(sheet.initiative_bonus ?? 0)}"></label>
            <label class="field">Скорость<input id="sheet-speed" type="number" min="0" max="1000" value="${Number(sheet.speed ?? 30)}"></label>
            <label class="field">Кости здоровья<input id="sheet-hit-dice" maxlength="40" value="${esc(sheet.hit_dice || '1d8')}"></label>
          </div>
          <details class="sheet-advanced"><summary>Навыки, спасброски, заклинания и особенности</summary><p class="field-help">Для разных игровых систем структура этих полей отличается. Здесь можно хранить дополнительные данные в JSON; сервер проверяет размер и базовый тип.</p><textarea id="sheet-extra-json" class="code-area" spellcheck="false">${esc(pretty(extraFields))}</textarea></details>
          <p class="field-help">Модификаторы характеристик и пассивное восприятие пересчитываются при сохранении. Автоматический расчёт всех классовых и системных правил не включён.</p>` : empty('Нет персонажей', 'Сначала создай карточку персонажа в основной библиотеке.') )}
        </div>
        <div class="col-4">${panel('Группа в этой сцене', `${participants.length} участника`, participants.length ? `<div class="list">${participants.map(person => `<div class="list-item"><div class="list-item-head"><strong>${esc(person.name)}</strong><button class="btn small ghost" data-action="remove-participant" data-id="${esc(person.character_id)}">Убрать</button></div><p>${esc([person.race, person.character_class].filter(Boolean).join(' · ') || person.role || 'Участник')}</p></div>`).join('')}</div>` : empty('Группа не настроена', 'Добавь персонажей, чтобы собрать партию.') )}
          <div class="divider"></div>${panel('Галерея персонажа', 'Локальные изображения, не отправляются модели', characterId ? `
            <div class="gallery">${gallery.map(img => `<div class="gallery-item"><img src="/api/advanced/gallery/${esc(img.id)}" alt="${esc(img.title)}"><div><span>${esc(img.title)}</span><button class="btn small danger" data-action="delete-gallery" data-id="${esc(img.id)}">×</button></div></div>`).join('') || '<span class="small-text quiet">В галерее пока пусто.</span>'}</div>
            <form id="gallery-upload" class="file-drop" style="margin-top:12px"><div><strong>Добавить изображение</strong><span>PNG, JPEG, WEBP или GIF · до 5 МБ</span></div><input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" required><input name="title" type="text" placeholder="Подпись (необязательно)"><button class="btn small" type="submit">Загрузить</button></form>` : empty('Выбери персонажа', 'Чтобы управлять галереей, нужна карточка персонажа.'))}
        </div>
      </div>`;
  }

  function npcStatblockMarkup(statblock) {
    if (!statblock) return '';
    const abilityLabels = { str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР' };
    const abilityMarkup = Object.entries(abilityLabels).map(([key, label]) => {
      const score = Number(statblock.abilities?.[key] ?? 10);
      const modifier = Number(statblock.ability_modifiers?.[key] ?? Math.floor((score - 10) / 2));
      return '<div><b>' + label + '</b><strong>' + score + '</strong><small>' + (modifier >= 0 ? '+' : '') + modifier + '</small></div>';
    }).join('');
    const speedLabels = { walk: 'ходьба', climb: 'лазание', fly: 'полёт', swim: 'плавание', burrow: 'рытьё' };
    const speeds = Object.entries(speedLabels).filter(([key]) => Number(statblock.speed?.[key] || 0) > 0)
      .map(([key, label]) => label + ' ' + Number(statblock.speed[key]) + ' фт.').join(' · ');
    const featureList = (title, rows) => (Array.isArray(rows) && rows.length)
      ? '<section class="npc-statblock-section"><h4>' + esc(title) + '</h4><ul>' + rows.map(row =>
          '<li><b>' + esc(row.name) + '.</b> ' + esc(row.description) + '</li>').join('') + '</ul></section>'
      : '';
    const listText = (values) => Array.isArray(values) && values.length ? values.map(esc).join(', ') : '—';
    return '<div class="npc-statblock">' +
      '<div class="npc-statblock-heading"><strong>' + esc(statblock.ruleset || 'D&D 5e') + ' · CR ' + esc(statblock.challenge_rating) + '</strong>' +
      '<span>' + Number(statblock.xp || 0).toLocaleString() + ' XP · БМ +' + Number(statblock.proficiency_bonus || 0) + '</span></div>' +
      '<div class="npc-statblock-core"><div><small>Класс брони</small><b>' + Number(statblock.armor_class || 0) + '</b><span>' + esc(statblock.armor_class_note || '') + '</span></div>' +
      '<div><small>Хиты</small><b>' + Number(statblock.hit_points || 0) + '</b><span>' + esc(statblock.hit_dice || '') + '</span></div>' +
      '<div><small>Инициатива</small><b>' + (Number(statblock.initiative || 0) >= 0 ? '+' : '') + Number(statblock.initiative || 0) + '</b><span>Ловкость</span></div></div>' +
      '<p class="npc-statblock-meta">' + esc(statblock.size) + ' ' + esc(statblock.creature_type) + ' · ' + esc(statblock.alignment || 'Unaligned') +
      (speeds ? ' · ' + esc(speeds) : '') + '</p>' +
      '<div class="npc-statblock-abilities">' + abilityMarkup + '</div>' +
      '<p class="npc-statblock-meta"><b>Спасброски:</b> ' + esc(Object.entries(statblock.saving_throws || {}).map(([k,v]) => k.toUpperCase() + ' +' + v).join(', ') || '—') +
      ' · <b>Навыки:</b> ' + esc(Object.entries(statblock.skills || {}).map(([k,v]) => k + ' +' + v).join(', ') || '—') + '</p>' +
      '<p class="npc-statblock-meta"><b>Сопротивления:</b> ' + esc(listText(statblock.damage_resistances)) +
      ' · <b>Иммунитеты:</b> ' + esc(listText(statblock.damage_immunities)) +
      ' · <b>Уязвимости:</b> ' + esc(listText(statblock.damage_vulnerabilities)) + '</p>' +
      featureList('Особенности', statblock.traits) + featureList('Действия', statblock.actions) +
      featureList('Бонусные действия', statblock.bonus_actions) + featureList('Реакции', statblock.reactions) +
      featureList('Легендарные действия', statblock.legendary_actions) +
      (statblock.spellcasting ? '<section class="npc-statblock-section"><h4>Заклинания</h4><p>' + esc(statblock.spellcasting) + '</p></section>' : '') +
      (statblock.tactics ? '<section class="npc-statblock-section"><h4>Тактика</h4><p>' + esc(statblock.tactics) + '</p></section>' : '') +
      '<p class="npc-statblock-warning">' + esc(statblock.balance_note || 'Проверь сложность столкновения под свою группу.') + '</p></div>';
  }

  async function renderNPCs() {
    const chat = selectedChat();
    state.npcs = await api(`/api/advanced/scenes/${state.chatId}/npcs`);
    root.innerHTML = `${pageHeader('NPC INTELLIGENCE', 'NPC и отношения', 'Досье, секреты и боевые параметры живут отдельно от листов персонажей игроков. Генератор создаёт монстроподобный статблок по целевому CR, а не распределяет 27 очков Point Buy.')}
      <div class="grid">
        <div class="col-4">${panel('Досье NPC', 'Сюжетные сведения и боевой профиль', `
          <form id="npc-form" class="form-grid">
            <input type="hidden" name="id">
            <input type="hidden" name="statblock">
            <label class="field wide">Имя<input name="name" required maxlength="100" placeholder="Имя персонажа"></label>
            <label class="field wide">Роль / должность<input name="role" maxlength="100" placeholder="Капитан стражи, торговец…"></label>
            <label class="field wide">Описание<textarea name="description" maxlength="4000" placeholder="Внешность, манера речи и факты биографии"></textarea></label>
            <label class="field wide">Мотивация<textarea name="motivation" maxlength="2000" placeholder="Что он хочет получить и почему"></textarea></label>
            <label class="field wide">Секреты<textarea name="secrets" maxlength="2000" placeholder="То, что пока скрыто от игроков"></textarea></label>
            <label class="field wide">Цели<textarea name="goals" maxlength="2000" placeholder="Текущие и долгосрочные цели"></textarea></label>
            <label class="field wide">Память / события<textarea name="memories" maxlength="4000" placeholder="Что NPC помнит о партии и последних событиях"></textarea></label>
            <label class="field wide">Известные факты<textarea name="knowledge" placeholder="Каждый факт с новой строки"></textarea></label>
            <label class="field wide">Отношения (JSON)<textarea name="relationships" placeholder='{"Игрок": "доверяет на 20/100"}'></textarea></label>
            <div class="npc-generator wide">
              <div class="npc-generator-heading"><strong>Боевой статблок</strong><span>Отдельные правила монстров D&D</span></div>
              <div class="form-grid">
                <label class="field">Редакция<select name="ruleset_version"><option value="2024" selected>D&D 5e · 2024</option><option value="2014">D&D 5e · 2014</option></select></label>
                <label class="field">Рейтинг опасности (CR)<select name="challenge_rating">${['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))].map(cr => `<option value="${cr}" ${cr==='1'?'selected':''}>CR ${cr}</option>`).join('')}</select></label>
                <label class="field">Боевой архетип<select name="combat_role"><option value="skirmisher">Манёвренный</option><option value="brute">Громила</option><option value="defender">Защитник</option><option value="caster">Заклинатель</option><option value="controller">Контролёр</option><option value="support">Поддержка</option><option value="noncombatant">Не боец</option></select></label>
                <label class="field">Тип существа<input name="creature_type" value="Humanoid" maxlength="80"></label>
                <label class="field wide">Дополнительные требования<textarea name="brief" maxlength="2000" placeholder="Например: скрытный охотник, избегает прямого боя, сражается ядовитыми стрелами."></textarea></label>
              </div>
              <div class="button-row"><button class="btn" type="button" data-action="generate-npc-statblock">✦ Сгенерировать статблок</button><span class="field-help">Результат не сохраняется, пока ты не нажмёшь «Сохранить NPC».</span></div>
              <div id="npc-statblock-preview"></div>
            </div>
            <div class="wide button-row"><button class="btn primary" type="button" data-action="save-npc">Сохранить NPC</button><button class="btn ghost" type="reset">Очистить форму</button></div>
          </form>`)}
        </div>
        <div class="col-8">${panel(`Персонажи мира · ${state.npcs.length}`, chat.campaign_id ? 'NPC кампании и текущей сцены' : 'NPC текущей сцены', state.npcs.length ? `<div class="list">${state.npcs.map(npc => `<div class="list-item"><div class="list-item-head"><div><strong>${esc(npc.name)}</strong><div class="panel-subtitle">${esc(npc.role || 'Без указанной роли')}</div></div><div class="button-row"><button class="btn small" data-action="edit-npc" data-id="${esc(npc.id)}">Изменить</button><button class="btn small danger" data-action="delete-npc" data-id="${esc(npc.id)}">Удалить</button></div></div><p>${esc(npc.motivation || npc.description || 'Описание пока не заполнено.')}</p><p><span class="muted">Цели:</span> ${esc(npc.goals || 'не указаны')}<br><span class="muted">Секреты:</span> ${esc(npc.secrets || 'не указаны')}</p>${npc.statblock?.challenge_rating ? '<details class="npc-statblock-details"><summary>Боевой профиль · CR ' + esc(npc.statblock.challenge_rating) + '</summary>' + npcStatblockMarkup(npc.statblock) + '</details>' : '<div class="field-help">Боевой статблок пока не добавлен.</div>'}</div>`).join('')}</div>` : empty('NPC ещё не добавлены', 'Создай первого персонажа мира в форме слева.'))}
        </div>
      </div>`;
  }

  async function loadEncounters() {
    state.encounters = await api(`/api/advanced/scenes/${state.chatId}/encounters`);
    const current = state.encounters[0];
    if (current) {
      state.data.encounter = await api(`/api/advanced/overview?chat_id=${encodeURIComponent(state.chatId)}`).then(data => data.encounter);
    } else {
      state.data.encounter = null;
    }
  }

  async function renderEncounter() {
    await loadEncounters();
    const encounter = state.data.encounter;
    const participants = state.data.participants || [];
    const npcs = state.data.npcs || [];
    const members = encounter?.members || [];
    const currentIndex = encounter && members.length
      ? Math.max(0, Math.min(Number(encounter.current_index) || 0, members.length - 1))
      : -1;
    const currentMember = currentIndex >= 0 ? members[currentIndex] : null;
    root.innerHTML = `${pageHeader('ENCOUNTER TRACKER', 'Столкновения', 'Инициатива, очередь ходов, HP, КБ и эффекты с длительностью. Трекер не бросает кубики за игроков и не применяет правила без явной команды.')}
      <div class="grid">
        <div class="col-4">${panel('Управление боем', 'Создать бой и менять его состояние', `
          <form id="encounter-form" class="form-grid"><label class="field wide">Название столкновения<input name="title" maxlength="120" value="${esc(encounter?.title || 'Новое столкновение')}"></label><div class="wide button-row"><button class="btn primary" type="submit">${encounter ? 'Новое столкновение' : 'Создать столкновение'}</button>${encounter ? `<span class="pill ${encounter.status === 'active' ? 'success' : ''}">${esc(encounter.status)}</span>` : ''}</div></form>
          ${encounter ? `<div class="divider"></div><div class="quick-list"><div class="quick-row"><span>Раунд</span><strong>${encounter.round_number}</strong></div><div class="quick-row"><span>Сейчас ходит</span><strong>${esc(currentMember?.name || 'Не выбран')}</strong></div><div class="quick-row"><span>Участников</span><strong>${members.length}</strong></div></div><div class="button-row" style="margin-top:12px"><button class="btn primary" data-action="next-turn">Следующий ход →</button><button class="btn ghost" data-action="finish-encounter">Завершить</button></div>` : ''}`)}
          ${encounter ? panel('Добавить участника', 'Персонаж, NPC, союзник или противник', `
            <form id="encounter-member-form" class="form-grid">
              <label class="field wide">Тип<select name="kind"><option value="enemy">Противник</option><option value="character">Персонаж игрока</option><option value="npc">NPC</option><option value="ally">Союзник</option></select></label>
              <label class="field wide">Имя<input name="name" required maxlength="100" placeholder="Имя участника"></label>
              <label class="field">Инициатива<input name="initiative" type="number" value="0" min="-100" max="100"></label>
              <label class="field">HP<input name="hp_current" type="number" min="0" value="10"></label>
              <label class="field">Макс. HP<input name="hp_max" type="number" min="1" value="10"></label>
              <label class="field">КБ<input name="armor_class" type="number" min="0" value="10"></label>
              <label class="field wide">Привязать к карточке<select name="entity"><option value="">Без привязки</option><optgroup label="Персонажи">${selectOptions(participants, '', 'name', 'character_id')}</optgroup><optgroup label="NPC">${selectOptions(npcs, '', 'name')}</optgroup></select></label>
              <div class="wide"><button class="btn primary" type="submit">Добавить в инициативу</button></div>
            </form>` ) : ''}
        </div>
        <div class="col-8">${panel('Порядок ходов', encounter ? `Раунд ${encounter.round_number} · инициатива по убыванию` : 'Пока нет активного столкновения', encounter && members.length ? `<div class="list">${members.map((member, index) => `<div class="list-item" style="${index === currentIndex ? 'border-color:#806348;background:#24271f' : ''}"><div class="list-item-head"><div><strong>${esc(member.name)}</strong><div class="panel-subtitle">${esc(member.kind)} · Инициатива ${member.initiative} · КБ ${member.armor_class}</div></div>${index === currentIndex && encounter.status === 'active' ? '<span class="pill success">Ход</span>' : ''}</div><div class="member-row"><span class="member-name">HP</span><input type="number" min="0" max="100000" value="${member.hp_current}" data-member-hp="${esc(member.id)}"><input type="number" min="1" max="100000" value="${member.hp_max}" data-member-max="${esc(member.id)}"><input type="text" value="${esc(member.conditions_json || '[]')}" data-member-conditions="${esc(member.id)}" aria-label="Эффекты JSON"><button class="btn small" data-action="save-member" data-id="${esc(member.id)}">Сохранить</button><button class="btn small danger" data-action="remove-member" data-id="${esc(member.id)}">×</button></div><div class="small-text muted">Эффекты: ${esc(parseJSON(member.conditions_json, []).map(c => `${c.name || 'эффект'}${Number.isInteger(c.duration) ? ` (${c.duration} ход.)` : ''}`).join(', ') || 'нет')}</div></div>`).join('')}</div>` : empty('Инициатива пока пуста', 'Создай столкновение и добавь участников.'))}
        </div>
      </div>`;
  }

  function parseJSON(value, fallback = {}) { try { return JSON.parse(value || ''); } catch { return fallback; } }

  async function renderProposals() {
    const proposals = await api(`/api/advanced/scenes/${state.chatId}/proposals`);
    const pending = proposals.filter(p => p.status === 'pending');
    $('#pending-count').textContent = String(pending.length);
    root.innerHTML = `${pageHeader('AI STATE ASSISTANT', 'Изменения от ИИ', 'После ответа модели Ember может предложить изменения в состоянии мира. Каждая запись показывает операцию и причину. Принятие выполняется отдельно, с проверкой версии данных.')}
      <div class="grid"><div class="col-12 panel"><div class="panel-head"><div><h2>Проверка последнего ответа</h2><div class="panel-subtitle">Модель анализирует недавний фрагмент истории. Она только предлагает, но не сохраняет изменения.</div></div><button class="btn primary" data-action="generate-proposals">Анализировать историю</button></div><p class="field-help">Для анализа используется выбранный у сцены API-профиль, поэтому запрос расходует токены этой модели.</p></div>
      <div class="col-12">${pending.length ? pending.map(proposal => `<article class="proposal"><div class="proposal-footer"><div><strong>${esc(proposal.state_key)}</strong> <span class="pill warning">Ожидает</span></div><span class="small-text muted">${esc(proposal.scope_type)} · ${esc(proposal.scope_id.slice(0,8))} · ${esc(proposal.operation)}</span></div><div class="proposal-value">${proposal.operation === 'delete' ? 'Удалить значение' : proposal.operation === 'increment' ? `Прибавить ${esc(JSON.stringify(proposal.value))}` : esc(pretty(proposal.value))}</div><p class="small-text muted">${esc(proposal.rationale || 'Обоснование не указано.')}</p><div class="proposal-footer"><span class="small-text quiet">Создано ${esc(new Date(proposal.created_at).toLocaleString())}</span><div class="button-row"><button class="btn small primary" data-action="accept-proposal" data-id="${esc(proposal.id)}">Принять</button><button class="btn small ghost" data-action="reject-proposal" data-id="${esc(proposal.id)}">Отклонить</button></div></div></article>`).join('') : empty('Нет ожидающих изменений', 'После анализа здесь появятся предложения. Уже принятые или отклонённые записи остаются в истории ниже.')}</div>
      <div class="col-12">${panel('История предложений', '', proposals.length ? `<div class="table-wrap"><table><thead><tr><th>КЛЮЧ</th><th>ОБЛАСТЬ</th><th>ОПЕРАЦИЯ</th><th>СТАТУС</th><th>ВРЕМЯ</th></tr></thead><tbody>${proposals.map(p => `<tr><td>${esc(p.state_key)}</td><td>${esc(p.scope_type)}</td><td>${esc(p.operation)}</td><td><span class="pill ${p.status === 'accepted' ? 'success' : p.status === 'stale' ? 'danger' : ''}">${esc(p.status)}</span></td><td>${esc(new Date(p.created_at).toLocaleString())}</td></tr>`).join('')}</tbody></table></div>` : '<span class="small-text muted">Истории ещё нет.</span>')}</div></div>`;
  }

  async function renderHistory() {
    const [branches, chat] = await Promise.all([api(`/api/advanced/scenes/${state.chatId}/branches`), api(`/api/chats/${state.chatId}`)]);
    state.messages = chat.messages || [];
    root.innerHTML = `${pageHeader('NON-DESTRUCTIVE HISTORY', 'Ветки истории', 'Снимки сохраняют независимые версии диалога. Откат и редактирование создают новую ветку, а не перезаписывают прежние сообщения. Переключение ветки автоматически сохраняет текущий вариант.')}
      <div class="grid">
        <div class="col-5">${panel('Сохранённые ветки', `${branches.length} снимков истории`, `
          ${branches.length ? `<div class="list">${branches.map(branch => `<div class="list-item"><div class="list-item-head"><strong>${esc(branch.name)}</strong>${branch.active ? '<span class="pill success">Активна</span>' : ''}</div><p>${esc(new Date(branch.created_at).toLocaleString())}</p><div class="button-row" style="margin-top:8px">${!branch.active ? `<button class="btn small" data-action="activate-branch" data-id="${esc(branch.id)}">Открыть ветку</button>` : ''}</div></div>`).join('')}</div>` : empty('Веток пока нет', 'Создай снимок, чтобы сохранить текущее состояние диалога.')}
          <div class="divider"></div><form id="branch-form" class="form-grid"><label class="field wide">Название снимка<input name="name" required maxlength="100" value="Контрольная точка"></label><div class="wide"><button class="btn primary" type="submit">Создать снимок истории</button></div></form>
        `)}
        </div>
        <div class="col-7">${panel('Сообщения сцены', `${state.messages.length} сообщений · редактирование и откат создают новую ветку`, state.messages.length ? `<div class="list">${state.messages.slice(-35).reverse().map(message => `<div class="list-item"><div class="list-item-head"><strong>${message.role === 'user' ? 'Игрок' : message.role === 'assistant' ? 'Модель' : esc(message.role)}</strong><span class="small-text quiet">${esc(new Date(message.created_at).toLocaleString())}</span></div><p>${esc(message.content.slice(0,600))}${message.content.length > 600 ? '…' : ''}</p><div class="button-row" style="margin-top:8px"><button class="btn small" data-action="edit-message" data-id="${esc(message.id)}">Редактировать</button><button class="btn small danger" data-action="rollback-message" data-id="${esc(message.id)}">Откатить до этого</button>${message.role === 'assistant' ? `<button class="btn small ghost" data-action="regenerate-message" data-id="${esc(message.id)}">Повторить ответ</button>` : ''}</div></div>`).join('')}</div>` : empty('В этой сцене пока нет сообщений', 'История появится после начала диалога.'))}
        </div>
      </div>`;
  }

  async function sendAfterRegenerate(message) {
    const response = await fetch(`/api/chats/${state.chatId}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.detail || `HTTP ${response.status}`); }
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let answer = '';
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n'); buffer = events.pop() || '';
      for (const event of events) {
        const line = event.split('\n').find(row => row.startsWith('data: '));
        if (!line) continue;
        let data; try { data = JSON.parse(line.slice(6)); } catch { continue; }
        if (event.startsWith('event: delta')) answer += data.text || '';
        if (event.startsWith('event: error')) throw new Error(data.message || 'Ошибка генерации');
      }
    }
    return answer;
  }

  async function renderContext() {
    const preview = state.contextPreview;
    const previewText = preview?.messages?.map(message => `[${String(message.role || 'unknown').toUpperCase()}]\n${message.content || ''}`).join('\n\n') || '';
    root.innerHTML = `${pageHeader('PROMPT INSPECTOR', 'Предпросмотр контекста', 'Полный снимок собранного запроса: системные инструкции, карточки, память диалога, игровые данные и найденные материалы. Содержимое зависит от выбранного API-профиля и бюджета контекста.')}
      <div class="grid">
        <div class="col-12">${panel('Проверить контекст', 'Поиск по базе знаний использует текст тестового сообщения', `
          <form id="context-inspector-form" class="form-grid"><label class="field wide">Текст следующего сообщения<textarea name="q" rows="3" placeholder="Например: я показываю стражнику найденную печать…"></textarea></label><div class="wide"><button type="submit" class="btn primary">Собрать контекст</button></div></form>`)}
        </div>
        <div class="col-12">${panel('Собранные данные', preview ? `${Number(preview.metrics?.estimated_input_tokens || 0).toLocaleString()} оценочных токенов · ${Number(preview.metrics?.messages_included || preview.messages?.length || 0)} блоков` : 'Пока не запускалась проверка', preview ? `<pre class="code-area context-output">${esc(previewText || 'Контекст пуст.')}</pre>` : empty('Контекст ещё не собран', 'Введи пример следующего сообщения и нажми «Собрать контекст».'))}
        </div>
      </div>`;
    const field = $('#context-inspector-form textarea');
    if (field && state.contextQuery) field.value = state.contextQuery;
  }

  async function renderKnowledge() {
    const chat = selectedChat();
    const campaign = state.data.campaigns.find(c => c.id === chat.campaign_id);
    const docs = state.data.documents || [];
    root.innerHTML = `${pageHeader('LOCAL RETRIEVAL', 'База знаний', 'Загружай справочники, заметки и документы кампании. Текст индексируется локально на фрагменты; подходящие части подбираются по совпадению терминов и добавляются в контекст сцены.')}
      <div class="grid">
        <div class="col-5">${panel('Добавить документ', 'TXT, Markdown, CSV, JSON, LOG, DOCX и PDF', `
          <form id="knowledge-upload" class="file-drop"><div><strong>Материал для игры</strong><span>До 12 МБ · индексируется локально · максимум 1 млн символов</span></div>
          <label class="field">Куда добавить<select name="scope_type"><option value="campaign" ${chat.campaign_id ? '' : 'disabled'}>Общая база кампании</option><option value="character" ${primaryCharacterId() ? '' : 'disabled'}>База основного персонажа</option></select></label>
          <input type="file" name="file" accept=".txt,.md,.markdown,.csv,.json,.log,.docx,.pdf" required><input name="title" type="text" placeholder="Название документа (необязательно)"><button class="btn primary" type="submit">Загрузить и индексировать</button></form>
          <div class="divider"></div><h3>Как работает поиск</h3><p class="panel-subtitle">Поиск локальный и лексический, без векторного API. В контекст попадут несколько наиболее подходящих фрагментов, а не весь документ целиком.</p>`)}
        </div>
        <div class="col-7">${panel(`Документы · ${docs.length}`, 'Файлы, доступные текущей кампании и участникам сцены', docs.length ? `<div class="list">${docs.map(doc => `<div class="list-item"><div class="list-item-head"><strong>${esc(doc.title)}</strong><button class="btn small danger" data-action="delete-document" data-id="${esc(doc.id)}">Удалить</button></div><p>${esc(doc.source_name)} · ${Number(doc.char_count).toLocaleString()} символов · ${esc(new Date(doc.created_at).toLocaleDateString())}</p></div>`).join('')}</div>` : empty('Документов пока нет', 'Загрузи руководство, описание мира или собственные заметки.'))}
        </div>
        <div class="col-12">${panel('Проверить поиск по базе', 'Показывает фрагменты, которые будут полезны для текущего вопроса', `
          <form id="knowledge-search" class="form-grid"><label class="field wide">Поисковый запрос<input name="q" required maxlength="3000" placeholder="Например: старый храм, орден, свойства артефакта"></label><div class="wide"><button class="btn" type="submit">Найти фрагменты</button></div></form><div id="knowledge-results" class="list" style="margin-top:12px">${state.searchResults.map(hit => `<div class="list-item"><strong>${esc(hit.title)}</strong><p>${esc(hit.text_content)}</p></div>`).join('')}</div>`)}
        </div>
      </div>`;
    const searchField = $('#knowledge-search input[name="q"]');
    if (searchField && state.knowledgeQuery) searchField.value = state.knowledgeQuery;
  }

  async function renderLore() {
    const chat = selectedChat();
    const scope = state.loreScopeType || (campaignId() ? 'campaign' : 'scene');
    const scopeId = state.loreScopeId || (scope === 'campaign' ? campaignId() : scope === 'character' ? primaryCharacterId() : state.chatId);
    state.loreScopeType = scope; state.loreScopeId = scopeId;
    state.lore = scopeId ? await api(`/api/advanced/lore/${scope}/${scopeId}`) : [];
    root.innerHTML = `${pageHeader('SCOPED LOREBOOK', 'Лорбук', 'Отдельные записи для кампании, персонажа или сцены. Запись включается в контекст только при совпадении ключевых слов в текущем сообщении.')}
      <div class="grid">
        <div class="col-4">${panel('Новая запись', 'Укажи область и ключи активации', `
          <form id="lore-form" class="form-grid"><label class="field wide">Область<select name="scope_type" id="lore-form-scope"><option value="campaign" ${scope === 'campaign' ? 'selected' : ''} ${campaignId() ? '' : 'disabled'}>Кампания</option><option value="scene" ${scope === 'scene' ? 'selected' : ''}>Сцена</option><option value="character" ${scope === 'character' ? 'selected' : ''} ${primaryCharacterId() ? '' : 'disabled'}>Основной персонаж</option></select></label>
          <label class="field wide">Ключ области<select name="scope_id" id="lore-form-scope-id"><option value="${esc(state.chatId)}" data-scope-value="scene" ${scope === 'scene' ? 'selected' : ''}>Текущая сцена</option>${state.data.campaigns.filter(c => c.id === campaignId()).map(c => `<option value="${esc(c.id)}" data-scope-value="campaign" ${scope === 'campaign' && c.id === scopeId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}${state.data.characters.filter(c => c.id === primaryCharacterId()).map(c => `<option value="${esc(c.id)}" data-scope-value="character" ${scope === 'character' && c.id === scopeId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
          <label class="field wide">Название<input name="title" required maxlength="160"></label><label class="field wide">Ключевые слова<textarea name="keys" placeholder="Через запятую или с новой строки"></textarea></label>
          <label class="field wide">Содержание<textarea name="content" required maxlength="6000"></textarea></label><label class="field">Приоритет<input name="priority" type="number" value="50" min="0" max="100"></label>
          <div class="wide"><button class="btn primary" type="submit">Сохранить запись</button></div></form>`)}
        </div>
        <div class="col-8">${panel(`Записи · ${state.lore.length}`, `Текущая область: ${{ campaign: 'кампания', scene: 'сцена', character: 'персонаж' }[scope] || scope}`, state.lore.length ? `<div class="list">${state.lore.map(item => `<div class="list-item"><div class="list-item-head"><strong>${esc(item.title)}</strong><button class="btn small danger" data-action="delete-lore" data-id="${esc(item.id)}">Удалить</button></div><p>Ключи: ${esc(item.keys.join(', ') || 'не заданы')} · Приоритет ${item.priority}</p><p>${esc(item.content)}</p></div>`).join('')}</div>` : empty('Лорбук пуст', 'Добавь заметки, которые должны подключаться по ключевым словам.'))}
        </div>
      </div>`;
  }

  function renderBackup() {
    root.innerHTML = `${pageHeader('LOCAL SAFETY', 'Резервные копии', 'Экспортирует и восстанавливает локальную SQLite-базу Ember: сцены, сообщения, карточки, кампании, листы, NPC, ветки, документы и настройки. Это полная замена базы при восстановлении.')}
      <div class="grid">
        <div class="col-6">${panel('Создать резервную копию', 'SQLite snapshot, согласованный на момент экспорта', `
          <p class="panel-subtitle">Скачай резервную копию перед крупными изменениями. Файл содержит локальную базу данных. Сохраняй его отдельно от папки приложения.</p><div class="divider"></div><button class="btn primary" data-action="download-backup">Скачать backup.sqlite3</button>`)}
        </div>
        <div class="col-6">${panel('Восстановить базу', 'Восстановление полностью заменит текущие данные', `
          <form id="restore-form" class="file-drop"><div><strong>Выбери файл EmberRPG-backup.sqlite3</strong><span>Перед восстановлением создай свежую копию текущей базы.</span></div><input type="file" name="file" accept=".sqlite3,.db" required><button class="btn danger" type="submit">Восстановить базу</button></form>`)}
        </div>
        <div class="col-12">${panel('Важные детали', '', `<ul class="small-text muted"><li>Резервная копия включает API-профили с зашифрованными ключами, но не экспортирует отдельный локальный ключ шифрования приложения. Для переноса на другое устройство сохрани папку данных Ember целиком.</li><li>После восстановления перезапусти приложение, чтобы все открытые подключения перечитали базу.</li><li>Файл проверяется через SQLite integrity_check и по наличию основных таблиц. Неподходящий или повреждённый файл не должен заменять действующую базу.</li></ul>`)}
        </div>
      </div>`;
  }

  async function refreshAll(view = state.view) {
    await loadOverview(state.chatId);
    state.view = view;
    await render();
  }

  // Actions are delegated so re-rendered controls remain functional.
  root.addEventListener('click', async (event) => {
    const go = event.target.closest('[data-go]');
    if (go) { nav(go.dataset.go); return; }
    const button = event.target.closest('[data-action]'); if (!button) return;
    const action = button.dataset.action; const id = button.dataset.id;
    try {
      if (action === 'reload-state') await renderState();
      else if (action === 'save-state') {
        const row = button.closest('[data-key-row]');
        const raw = row.querySelector(`[data-value-key="${CSS.escape(button.dataset.key)}"]`).value;
        let value = raw; try { value = JSON.parse(raw); } catch { /* Plain text remains a string. */ }
        const scope = button.dataset.scope; const scopeId = scope === 'campaign' ? campaignId() : scope === 'character' ? primaryCharacterId() : state.chatId;
        const path = scope === 'campaign' ? `/api/advanced/campaigns/${scopeId}/state` : scope === 'character' ? `/api/advanced/characters/${scopeId}/state` : `/api/advanced/scenes/${scopeId}/state`;
        await api(path, { method: 'PUT', body: JSON.stringify({ values: { [button.dataset.key]: value } }) }); notify('Запись состояния обновлена.'); await renderState();
      }
      else if (action === 'generate-proposals') { setBusy(button, true, 'Анализируем…'); const result = await api(`/api/advanced/proposals/generate/${state.chatId}`, { method: 'POST' }); notify(`Создано предложений: ${result.proposals.length}`); await refreshAll('proposals'); }
      else if (action === 'accept-proposal') { await api(`/api/advanced/proposals/${id}/accept`, { method: 'POST' }); notify('Изменение принято и сохранено.'); await refreshAll('proposals'); }
      else if (action === 'reject-proposal') { await api(`/api/advanced/proposals/${id}/reject`, { method: 'POST' }); notify('Предложение отклонено.'); await refreshAll('proposals'); }
      else if (action === 'add-participant') {
        const characterId = $('#add-participant-select')?.value; if (!characterId) throw new Error('Сначала выбери персонажа.');
        await api(`/api/advanced/scenes/${state.chatId}/participants`, { method: 'POST', body: JSON.stringify({ character_id: characterId, role: 'player', active: true, position: 0 }) }); notify('Персонаж добавлен в группу.'); await refreshAll('characters');
      }
      else if (action === 'remove-participant') { await api(`/api/advanced/scenes/${state.chatId}/participants/${id}`, { method: 'DELETE' }); notify('Участник убран из сцены.'); await refreshAll('characters'); }
      else if (action === 'generate-abilities') {
        if (!state.sheetCharacterId) throw new Error('Сначала выбери персонажа.');
        setBusy(button, true, 'Распределяем…');
        const result = await api(`/api/advanced/characters/${state.sheetCharacterId}/generate-abilities`, {
          method: 'POST',
          body: JSON.stringify({ chat_id: state.chatId || null }),
        });
        state.abilityProposal = result.generation;
        state.abilityManualChanged = false;
        Object.entries(result.generation.scores).forEach(([key, score]) => {
          const input = root.querySelector('[data-ability="' + key + '"]');
          if (!input) return;
          input.value = String(score);
          const modifier = abilityModifier(score);
          input.closest('.ability-card').querySelector('strong').textContent = modifier >= 0 ? '+' + modifier : String(modifier);
        });
        const resultNode = $('#ability-generation-result');
        if (resultNode) resultNode.innerHTML = abilityGenerationMarkup(result.generation, false);
        notify('Характеристики прошли проверку: ровно 27 очков из 27.');
      }
      else if (action === 'save-sheet') {
        let extra; try { extra = JSON.parse($('#sheet-extra-json').value || '{}'); } catch { throw new Error('Дополнительные поля должны содержать корректный JSON-объект.'); }
        if (!extra || Array.isArray(extra) || typeof extra !== 'object') throw new Error('Дополнительные поля должны быть JSON-объектом.');
        const base = state.sheet.sheet;
        const sheet = {
          ...base, ...extra,
          system: $('#sheet-system').value, background: $('#sheet-background').value,
          race: $('#sheet-race').value, class: $('#sheet-class').value,
          level: Number($('#sheet-level').value), experience: Number($('#sheet-experience').value),
          proficiency_bonus: Number($('#sheet-proficiency').value),
          abilities: { ...base.abilities, ...Object.fromEntries($$('[data-ability]').map(input => [input.dataset.ability, Number(input.value)])) },
          ability_generation: state.abilityManualChanged ? null : (state.abilityProposal || base.ability_generation || null),
          hp: { current: Number($('#sheet-hp-current').value), maximum: Number($('#sheet-hp-maximum').value), temporary: Number($('#sheet-hp-temporary').value) },
          armor_class: Number($('#sheet-ac').value), initiative_bonus: Number($('#sheet-initiative').value),
          speed: Number($('#sheet-speed').value), hit_dice: $('#sheet-hit-dice').value
        };
        await api(`/api/advanced/characters/${state.sheetCharacterId}/sheet`, { method: 'PUT', body: JSON.stringify({ sheet }) }); notify('Лист персонажа сохранён.'); await refreshAll('characters');
      }
      else if (action === 'save-npc') {
        await saveNpcForm($('#npc-form'));
      }
      else if (action === 'generate-npc-statblock') {
        const form = $('#npc-form');
        const data = Object.fromEntries(new FormData(form).entries());
        if (!String(data.name || '').trim()) throw new Error('Сначала укажи имя NPC.');
        setBusy(button, true, 'Создаём статблок…');
        const result = await api('/api/advanced/npcs/generate-statblock', {
          method: 'POST',
          body: JSON.stringify({
            chat_id: state.chatId,
            npc_id: data.id || null,
            name: data.name,
            role: data.role,
            description: data.description,
            motivation: data.motivation,
            secrets: data.secrets,
            goals: data.goals,
            challenge_rating: data.challenge_rating,
            ruleset_version: data.ruleset_version,
            combat_role: data.combat_role,
            creature_type: data.creature_type,
            brief: data.brief
          })
        });
        form.elements.statblock.value = JSON.stringify(result.statblock);
        $('#npc-statblock-preview').innerHTML = npcStatblockMarkup(result.statblock);
        notify('Статблок проверен. Просмотри его и сохрани NPC отдельно.');
      }
      else if (action === 'edit-npc') {
        const npc = state.npcs.find(item => item.id === id); if (!npc) return;
        const form = $('#npc-form'); Object.entries(npc).forEach(([key, value]) => { const field = form.elements[key]; if (field) field.value = Array.isArray(value) ? value.join('\n') : typeof value === 'object' && value !== null ? pretty(value) : (value ?? ''); });
        form.elements.statblock.value = npc.statblock ? JSON.stringify(npc.statblock) : '';
        $('#npc-statblock-preview').innerHTML = npcStatblockMarkup(npc.statblock);
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      else if (action === 'delete-npc') { if (!confirm('Удалить NPC? Связанные сведения о нём будут удалены.')) return; await api(`/api/advanced/npcs/${id}`, { method: 'DELETE' }); notify('NPC удалён.'); await refreshAll('npcs'); }
      else if (action === 'create-encounter') { const result = await api(`/api/advanced/scenes/${state.chatId}/encounters`, { method: 'POST', body: JSON.stringify({ title: 'Новое столкновение' }) }); notify('Столкновение создано.'); await refreshAll('encounter'); }
      else if (action === 'next-turn') { await api(`/api/advanced/encounters/${state.data.encounter.id}/next-turn`, { method: 'POST' }); notify('Ход передан следующему участнику.'); await refreshAll('encounter'); }
      else if (action === 'finish-encounter') { await api(`/api/advanced/encounters/${state.data.encounter.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'finished' }) }); notify('Столкновение завершено.'); await refreshAll('encounter'); }
      else if (action === 'save-member') {
        const row = button.closest('.list-item'); const hp = row.querySelector(`[data-member-hp="${id}"]`).value; const max = row.querySelector(`[data-member-max="${id}"]`).value; const conditions = JSON.parse(row.querySelector(`[data-member-conditions="${id}"]`).value || '[]');
        await api(`/api/advanced/encounter-members/${id}`, { method: 'PATCH', body: JSON.stringify({ hp_current: Number(hp), hp_max: Number(max), conditions_json: conditions }) }); notify('Участник столкновения обновлён.'); await refreshAll('encounter');
      }
      else if (action === 'remove-member') { await api(`/api/advanced/encounter-members/${id}`, { method: 'DELETE' }); notify('Участник удалён.'); await refreshAll('encounter'); }
      else if (action === 'activate-branch') { await api(`/api/advanced/branches/${id}/activate`, { method: 'POST' }); notify('Ветка восстановлена.'); await refreshAll('history'); }
      else if (action === 'rollback-message') { if (!confirm('Создать новую ветку без этого сообщения и всех последующих?')) return; await api(`/api/advanced/scenes/${state.chatId}/messages/${id}/rollback`, { method: 'POST' }); notify('Откат выполнен в новой ветке.'); await refreshAll('history'); }
      else if (action === 'edit-message') {
        const message = state.messages.find(item => item.id === id); if (!message) return;
        const card = button.closest('.list-item');
        const editor = document.createElement('textarea'); editor.value = message.content; editor.style.marginTop = '9px'; editor.style.minHeight = '130px';
        const save = document.createElement('button'); save.className = 'btn small primary'; save.textContent = 'Сохранить как новую ветку'; save.style.marginTop = '7px';
        save.onclick = async () => { await api(`/api/advanced/scenes/${state.chatId}/messages/${id}/edit`, { method: 'POST', body: JSON.stringify({ content: editor.value, name: 'Редактирование сообщения' }) }); notify('Изменённый вариант сохранён отдельной веткой.'); await refreshAll('history'); };
        card.append(editor, save);
      }
      else if (action === 'regenerate-message') {
        setBusy(button, true, 'Генерируем…'); const prepared = await api(`/api/advanced/scenes/${state.chatId}/messages/${id}/prepare-regenerate`, { method: 'POST' });
        const answer = await sendAfterRegenerate(prepared.resend_text); notify(answer ? 'Новый ответ сгенерирован.' : 'Генерация завершилась без текста.'); await refreshAll('history');
      }
      else if (action === 'delete-document') { if (!confirm('Удалить документ из базы знаний?')) return; await api(`/api/advanced/knowledge/documents/${id}`, { method: 'DELETE' }); notify('Документ удалён.'); await refreshAll('knowledge'); }
      else if (action === 'delete-lore') { await api(`/api/advanced/lore/${id}`, { method: 'DELETE' }); notify('Запись лорбука удалена.'); await refreshAll('lore'); }
      else if (action === 'delete-gallery') { await api(`/api/advanced/gallery/${id}`, { method: 'DELETE' }); notify('Изображение удалено.'); await refreshAll('characters'); }
      else if (action === 'download-backup') {
        const response = await fetch('/api/advanced/backup'); if (!response.ok) throw new Error('Не удалось создать резервную копию.'); const blob = await response.blob();
        const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'EmberRPG-backup.sqlite3'; a.click(); URL.revokeObjectURL(url); notify('Резервная копия скачана.');
      }
    } catch (error) { notify(error.message, true); }
    finally { setBusy(button, false); }
  });

  root.addEventListener('submit', async (event) => {
    const form = event.target; event.preventDefault();
    try {
      if (form.id === 'add-campaign-state' || form.id === 'add-character-state' || form.id === 'add-scene-state') {
        const data = new FormData(form); const key = String(data.get('key')).trim(); const raw = String(data.get('value')).trim();
        let value = raw; try { value = JSON.parse(raw); } catch { /* ordinary text is a valid state value */ }
        const scope = form.id === 'add-campaign-state' ? 'campaign' : form.id === 'add-character-state' ? 'character' : 'scene'; const path = scope === 'campaign' ? `/api/advanced/campaigns/${campaignId()}/state` : scope === 'character' ? `/api/advanced/characters/${primaryCharacterId()}/state` : `/api/advanced/scenes/${state.chatId}/state`;
        await api(path, { method: 'PUT', body: JSON.stringify({ values: { [key]: value } }) }); notify('Запись состояния сохранена.'); await renderState();
      }
      else if (form.id === 'npc-form') {
        await saveNpcForm(form);
      }
      else if (form.id === 'encounter-form') {
        const data = new FormData(form); const title = data.get('title'); await api(`/api/advanced/scenes/${state.chatId}/encounters`, { method: 'POST', body: JSON.stringify({ title }) }); notify('Столкновение создано.'); await refreshAll('encounter');
      }
      else if (form.id === 'encounter-member-form') {
        const data = new FormData(form); const payload = Object.fromEntries(data.entries()); const entity = payload.entity; delete payload.entity;
        if (entity) {
          if (payload.kind === 'character') payload.character_id = entity;
          else if (payload.kind === 'npc') payload.npc_id = entity;
          else { const character = state.data.participants.find(p => p.character_id === entity); const npc = state.data.npcs.find(p => p.id === entity); if (character) payload.character_id = entity; if (npc) payload.npc_id = entity; }
        }
        ['initiative','hp_current','hp_max','armor_class'].forEach(key => payload[key] = Number(payload[key]));
        await api(`/api/advanced/encounters/${state.data.encounter.id}/members`, { method: 'POST', body: JSON.stringify(payload) }); notify('Участник добавлен в инициативу.'); await refreshAll('encounter');
      }
      else if (form.id === 'branch-form') {
        const data = Object.fromEntries(new FormData(form).entries()); await api(`/api/advanced/scenes/${state.chatId}/branches`, { method: 'POST', body: JSON.stringify(data) }); notify('Снимок истории создан.'); await refreshAll('history');
      }
      else if (form.id === 'knowledge-upload') {
        const data = new FormData(form); const scope = String(data.get('scope_type') || 'campaign');
        const title = String(data.get('title') || ''); const target = scope === 'character' ? primaryCharacterId() : campaignId();
        if (!target) throw new Error('Выбранная область недоступна для этой сцены.');
        const query = scope === 'character' ? `character_id=${encodeURIComponent(target)}` : `campaign_id=${encodeURIComponent(target)}`;
        const result = await api(`/api/advanced/knowledge/upload?${query}&title=${encodeURIComponent(title)}`, { method: 'POST', body: data }); notify(`Документ добавлен: ${result.chunk_count} фрагментов.`); await refreshAll('knowledge');
      }
      else if (form.id === 'context-inspector-form') {
        state.contextQuery = String(new FormData(form).get('q') || '');
        state.contextPreview = await api(`/api/chats/${state.chatId}/context-preview?q=${encodeURIComponent(state.contextQuery)}`);
        await renderContext();
      }
      else if (form.id === 'knowledge-search') {
        const q = new FormData(form).get('q'); state.knowledgeQuery = String(q || ''); state.searchResults = await api(`/api/advanced/scenes/${state.chatId}/knowledge-search?q=${encodeURIComponent(q)}`); await renderKnowledge();
      }
      else if (form.id === 'lore-form') {
        const data = Object.fromEntries(new FormData(form).entries()); data.scope_type = state.loreScopeType || data.scope_type; data.scope_id = state.loreScopeId || data.scope_id; data.keys = String(data.keys || '').split(/[\n,;]/).map(x => x.trim()).filter(Boolean); data.priority = Number(data.priority);
        await api('/api/advanced/lore', { method: 'POST', body: JSON.stringify(data) }); notify('Запись лорбука сохранена.'); await refreshAll('lore');
      }
      else if (form.id === 'gallery-upload') {
        const data = new FormData(form); const title = String(data.get('title') || ''); await api(`/api/advanced/characters/${state.sheetCharacterId}/gallery?title=${encodeURIComponent(title)}`, { method: 'POST', body: data }); notify('Изображение добавлено в галерею.'); await refreshAll('characters');
      }
      else if (form.id === 'restore-form') {
        if (!confirm('Восстановление полностью заменит текущую базу. Продолжить?')) return;
        const data = new FormData(form); await api('/api/advanced/restore', { method: 'POST', body: data }); notify('База восстановлена. Перезапусти приложение.');
      }
    } catch (error) { notify(error.message, true); }
  });

  root.addEventListener('input', (event) => {
    const target = event.target;
    if (target.matches('[data-ability]')) {
      const score = Number(target.value);
      if (Number.isFinite(score)) {
        const modifier = abilityModifier(score);
        target.closest('.ability-card').querySelector('strong').textContent = modifier >= 0 ? '+' + modifier : String(modifier);
      }
    }
    const invalidatesReasoning = target.matches('[data-ability], #sheet-system, #sheet-background, #sheet-race, #sheet-class');
    if (invalidatesReasoning && (state.abilityProposal || (state.sheet && state.sheet.sheet.ability_generation))) {
      state.abilityProposal = null;
      state.abilityManualChanged = true;
      const resultNode = $('#ability-generation-result');
      if (resultNode) resultNode.innerHTML = '<div class="ability-generation-warning">Характеристики или описание изменены вручную. При сохранении ИИ-обоснование будет удалено, чтобы оно не выдавало изменённый набор за исходную генерацию.</div>';
    }
  });

  root.addEventListener('change', async (event) => {
    if (event.target.name === 'entity' && event.target.closest('#encounter-member-form')) {
      const form = event.target.closest('form');
      const npc = state.data.npcs?.find(item => item.id === event.target.value);
      if (npc) {
        form.elements.name.value = npc.name || '';
        form.elements.kind.value = 'npc';
        const statblock = npc.statblock || {};
        if (statblock.hit_points) {
          form.elements.hp_current.value = statblock.hit_points;
          form.elements.hp_max.value = statblock.hit_points;
        }
        if (statblock.armor_class) form.elements.armor_class.value = statblock.armor_class;
        if (statblock.initiative !== undefined) form.elements.initiative.value = statblock.initiative;
      }
    }
    if (event.target.id === 'sheet-character') {
      try { await loadCharacterSheet(event.target.value); await renderCharacters(); } catch (error) { notify(error.message, true); }
    }
    if (event.target.id === 'lore-form-scope') {
      const type = event.target.value;
      const scopeSelect = $('#lore-form-scope-id');
      if (scopeSelect) {
        const available = [...scopeSelect.options].filter(option => option.dataset.scopeValue === type);
        [...scopeSelect.options].forEach(option => { option.hidden = option.dataset.scopeValue !== type; });
        if (available.length) scopeSelect.value = available[0].value;
      }
      state.loreScopeType = type; state.loreScopeId = scopeSelect?.value || '';
      try { await renderLore(); } catch (error) { notify(error.message, true); }
    }
    if (event.target.id === 'lore-form-scope-id') {
      state.loreScopeId = event.target.value;
      try { await renderLore(); } catch (error) { notify(error.message, true); }
    }
  });

  $('#scene-select').addEventListener('change', async (event) => {
    state.chatId = event.target.value; state.loreScopeType = ''; state.loreScopeId = ''; state.contextPreview = null;
    try { await refreshAll(state.view); } catch (error) { notify(error.message, true); }
  });
  $$('.side-item[data-view]').forEach(button => button.addEventListener('click', () => nav(button.dataset.view)));

  // A state value can be deleted individually without replacing the other keys.
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="delete-state"]'); if (!button) return;
    const scope = button.dataset.scope; const key = button.dataset.key;
    try {
      const scopeId = scope === 'campaign' ? campaignId() : scope === 'character' ? primaryCharacterId() : state.chatId;
      // The PUT endpoint is additive; delete explicitly through the scoped-state route.
      await api(`/api/advanced/state/${scope}/${encodeURIComponent(scopeId)}/${encodeURIComponent(key)}`, { method: 'DELETE' });
      notify('Запись удалена.'); await renderState();
    } catch (error) { notify(error.message, true); }
  });

  render().catch(error => { root.innerHTML = `<div class="empty"><strong>Не удалось загрузить рабочее пространство</strong>${esc(error.message)}</div>`; });
})();
