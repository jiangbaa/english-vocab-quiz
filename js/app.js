/**
 * LexiTrack 英文單詞測驗系統 — 主程式邏輯
 */

(function () {
  const MODE_LABELS = {
    en2zh: '英翻中選擇',
    zh2en: '中翻英選擇',
    spelling: '拼字測驗'
  };

  const state = {
    currentView: 'setup',
    selectedCategory: 'elementary',
    selectedMode: 'en2zh',
    selectedCount: 10,
    bankCategory: 'elementary',
    bankQuery: '',
    bankLimit: 80,
    quiz: null, // active quiz session
    lastRecord: null,
    timerId: null
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function getCategoryInfo(id) {
    return window.VOCAB_CATEGORIES.find((c) => c.id === id) || window.VOCAB_CATEGORIES[0];
  }

  function getScoreTier(score) {
    if (score >= 80) return 'is-high';
    if (score >= 60) return 'is-mid';
    return 'is-low';
  }

  // Toast feedback
  let toastTimeout = null;
  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  // Pronunciation via Web Speech API
  function speakWord(word) {
    if (!('speechSynthesis' in window)) {
      showToast('此瀏覽器不支援語音發音功能');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const spoken = String(word || '').split('/')[0].replace(/\([^)]*\)/g, '').trim();
      const utter = new SpeechSynthesisUtterance(spoken || word);
      utter.lang = 'en-US';
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      showToast('無法播放語音');
    }
  }

  // ============================================================
  // Navigation
  // ============================================================

  function switchView(viewName) {
    state.currentView = viewName;
    ['setup', 'quiz', 'result', 'history', 'bank'].forEach((v) => {
      const el = $(`view-${v}`);
      if (el) el.classList.toggle('is-active', v === viewName);
    });

    const navActive = viewName === 'quiz' || viewName === 'result' ? 'setup' : viewName;
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.nav === navActive);
    });

    if (viewName !== 'quiz') {
      stopTimer();
    }
    if (viewName === 'setup') {
      renderRecentNames();
      updateStartSummary();
    } else if (viewName === 'history') {
      renderHistoryView();
    } else if (viewName === 'bank') {
      renderWordBank();
    }
    updateHistoryBadge();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateHistoryBadge() {
    const count = window.QuizStorage.loadHistory().length;
    $('history-count-badge').textContent = String(count);
  }

  // ============================================================
  // Setup View Rendering
  // ============================================================

  function renderCategories() {
    const hintEl = $('total-vocab-hint');
    if (hintEl) {
      hintEl.textContent = `共五大程度・${window.QuizStorage.getTotalVocabCount()} 個精選與自訂單字`;
    }
    const grid = $('category-grid');
    grid.innerHTML = window.VOCAB_CATEGORIES.map((cat) => {
      const wordCount = window.QuizStorage.getMergedVocab(cat.id).length;
      const selected = cat.id === state.selectedCategory;
      return `
        <button
          type="button"
          class="category-card ${selected ? 'is-selected' : ''}"
          data-category="${cat.id}"
          role="radio"
          aria-checked="${selected}"
          style="--cat-accent: ${cat.accent};"
        >
          <div class="category-top">
            <span class="category-name">${escapeHTML(cat.label)}</span>
            <span class="category-count">${wordCount} 字</span>
          </div>
          <span class="category-level">${escapeHTML(cat.level)}</span>
          <span class="category-desc">${escapeHTML(cat.description)}</span>
        </button>
      `;
    }).join('');
  }

  function renderRecentNames() {
    const names = window.QuizStorage.getRecentNames(6);
    const container = $('recent-names-container');
    const list = $('recent-names-list');
    if (!names.length) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    list.innerHTML = names
      .map((name) => `<button type="button" class="name-chip" data-name="${escapeHTML(name)}">${escapeHTML(name)}</button>`)
      .join('');
  }

  function syncCountPresetHighlight() {
    $('count-selector').querySelectorAll('.segment-btn').forEach((b) => {
      b.classList.toggle('is-selected', Number(b.dataset.count) === state.selectedCount);
    });
  }

  function updateStartSummary() {
    const cat = getCategoryInfo(state.selectedCategory);
    const maxCount = window.QuizStorage.getMergedVocab(state.selectedCategory).length;
    const customInput = $('custom-count-input');
    const rangeHint = $('count-range-hint');
    if (customInput) customInput.max = String(maxCount);
    if (rangeHint) rangeHint.textContent = `可輸入 1–${maxCount} 題`;

    // Re-validate custom count when switching category
    if (customInput && state.selectedCount > maxCount) {
      customInput.closest('.custom-count-box').classList.add('has-error');
      $('count-error').textContent = `「${cat.label}」目前共有 ${maxCount} 字，請輸入 1 至 ${maxCount} 之間的題數。`;
    } else if (customInput && state.selectedCount >= 1 && Number.isInteger(state.selectedCount)) {
      customInput.closest('.custom-count-box').classList.remove('has-error');
      $('count-error').textContent = '';
    }

    const name = $('learner-name-input').value.trim() || '（尚未輸入姓名）';
    const countText =
      state.selectedCount >= 1 && state.selectedCount <= maxCount
        ? `${state.selectedCount} 題`
        : '請輸入有效題數';
    $('start-summary').innerHTML =
      `應試者：<strong>${escapeHTML(name)}</strong> ・ 分類：<strong>${escapeHTML(cat.label)}</strong> ・ ${escapeHTML(MODE_LABELS[state.selectedMode])} ・ <strong>${escapeHTML(countText)}</strong>`;
  }

  // ============================================================
  // Quiz Engine
  // ============================================================

  function startQuiz(customWords = null) {
    const nameInput = $('learner-name-input');
    const learnerName = nameInput.value.trim();
    const errorEl = $('name-error');

    if (!learnerName) {
      nameInput.classList.add('has-error');
      errorEl.textContent = '請先輸入你的名字，方便日後查詢測驗紀錄。';
      nameInput.focus();
      return;
    }
    nameInput.classList.remove('has-error');
    errorEl.textContent = '';
    window.QuizStorage.setLastUserName(learnerName);

    const catInfo = getCategoryInfo(state.selectedCategory);
    const pool = window.QuizStorage.getMergedVocab(state.selectedCategory);

    if (!customWords) {
      const customInput = $('custom-count-input');
      const count = Number(customInput ? customInput.value.trim() : state.selectedCount);
      if (!Number.isInteger(count) || count < 1 || count > pool.length) {
        if (customInput) {
          customInput.closest('.custom-count-box').classList.add('has-error');
          customInput.focus();
        }
        $('count-error').textContent = `請輸入 1 至 ${pool.length} 之間的整數題數。`;
        return;
      }
      state.selectedCount = count;
      $('count-error').textContent = '';
      if (customInput) customInput.closest('.custom-count-box').classList.remove('has-error');
    }

    const sourceWords = customWords && customWords.length ? shuffle(customWords) : shuffle(pool).slice(0, Math.min(state.selectedCount, pool.length));

    const questions = sourceWords.map((item) => {
      const distractors = shuffle(pool.filter((w) => w.word !== item.word)).slice(0, 3);
      const options = shuffle([item, ...distractors]);
      return {
        item,
        options
      };
    });

    state.quiz = {
      name: learnerName,
      category: catInfo.id,
      categoryLabel: catInfo.label,
      mode: state.selectedMode,
      modeLabel: MODE_LABELS[state.selectedMode],
      questions,
      currentIndex: 0,
      correctCount: 0,
      answered: false,
      startedAt: Date.now(),
      elapsedSec: 0,
      details: []
    };

    $('quiz-user-tag').textContent = `姓名：${learnerName}`;
    $('quiz-cat-tag').textContent = `分類：${catInfo.label}`;
    $('quiz-mode-tag').textContent = MODE_LABELS[state.selectedMode];

    switchView('quiz');
    startTimer();
    renderCurrentQuestion();
  }

  function startTimer() {
    stopTimer();
    $('quiz-timer').textContent = '00:00';
    state.timerId = setInterval(() => {
      if (!state.quiz) return;
      state.quiz.elapsedSec = Math.floor((Date.now() - state.quiz.startedAt) / 1000);
      $('quiz-timer').textContent = formatDuration(state.quiz.elapsedSec);
    }, 500);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function renderCurrentQuestion() {
    const q = state.quiz;
    const total = q.questions.length;
    const idx = q.currentIndex;
    const current = q.questions[idx];
    const item = current.item;

    q.answered = false;

    const pct = Math.round((idx / total) * 100);
    $('quiz-progress-fill').style.width = `${pct}%`;
    $('quiz-progress-bar').setAttribute('aria-valuenow', String(pct));
    $('question-counter').textContent = `第 ${idx + 1} / ${total} 題`;
    $('live-score-text').textContent = `目前答對：${q.correctCount} 題`;

    const promptWordEl = $('prompt-word');
    const promptMetaEl = $('prompt-meta');
    const choicesGrid = $('choices-grid');
    const spellingForm = $('spelling-form');
    const feedbackBox = $('feedback-box');
    const nextBtn = $('next-question-btn');

    feedbackBox.className = 'feedback-box';
    nextBtn.hidden = true;

    if (q.mode === 'en2zh') {
      promptWordEl.textContent = item.word;
      promptWordEl.classList.remove('is-zh');
      promptMetaEl.innerHTML = `
        <span class="pos-tag">${escapeHTML(item.pos)}</span>
        ${item.phonetic ? `<span class="phonetic-text">${escapeHTML(item.phonetic)}</span>` : ''}
        <button type="button" class="speak-btn" id="prompt-speak-btn">🔊 發音</button>
      `;
      $('prompt-speak-btn').addEventListener('click', () => speakWord(item.word));

      choicesGrid.hidden = false;
      spellingForm.hidden = true;
      $('shortcut-tip').textContent = '快捷鍵：按 1–4 作答，Enter 進入下一題';

      choicesGrid.innerHTML = current.options
        .map(
          (opt, i) => `
          <button type="button" class="choice-btn" data-index="${i}" data-word="${escapeHTML(opt.word)}">
            <span class="choice-key">${i + 1}</span>
            <span>${escapeHTML(opt.zh)}</span>
          </button>
        `
        )
        .join('');
    } else if (q.mode === 'zh2en') {
      promptWordEl.textContent = item.zh;
      promptWordEl.classList.add('is-zh');
      promptMetaEl.innerHTML = `<span class="pos-tag">${escapeHTML(item.pos)}</span>`;

      choicesGrid.hidden = false;
      spellingForm.hidden = true;
      $('shortcut-tip').textContent = '快捷鍵：按 1–4 作答，Enter 進入下一題';

      choicesGrid.innerHTML = current.options
        .map(
          (opt, i) => `
          <button type="button" class="choice-btn" data-index="${i}" data-word="${escapeHTML(opt.word)}">
            <span class="choice-key">${i + 1}</span>
            <span>${escapeHTML(opt.word)}</span>
          </button>
        `
        )
        .join('');
    } else {
      // spelling mode
      promptWordEl.textContent = item.zh;
      promptWordEl.classList.add('is-zh');
      promptMetaEl.innerHTML = `
        <span class="pos-tag">${escapeHTML(item.pos)}</span>
        ${item.phonetic ? `<span class="phonetic-text">${escapeHTML(item.phonetic)}</span>` : ''}
        <button type="button" class="speak-btn" id="prompt-speak-btn">🔊 聽發音</button>
      `;
      $('prompt-speak-btn').addEventListener('click', () => speakWord(item.word));

      choicesGrid.hidden = true;
      spellingForm.hidden = false;
      $('shortcut-tip').textContent = '輸入完整英文單字後按 Enter 送出';

      const w = item.word;
      let hintChars = '_';
      if (w.length === 2) {
        hintChars = `${w[0]} _`;
      } else if (w.length >= 3) {
        hintChars = `${w[0]} ${'_ '.repeat(w.length - 2).trim()} ${w[w.length - 1]}`;
      }
      $('spelling-hint').textContent = `提示（${w.length} 字元）：${hintChars}`;
      const input = $('spelling-input');
      input.value = '';
      input.disabled = false;
      $('spelling-submit-btn').disabled = false;
      setTimeout(() => input.focus(), 40);
    }
  }

  function submitChoiceAnswer(optionIndex) {
    const q = state.quiz;
    if (!q || q.answered) return;
    const current = q.questions[q.currentIndex];
    const selectedOpt = current.options[optionIndex];
    if (!selectedOpt) return;

    const item = current.item;
    const isCorrect = selectedOpt.word === item.word;
    q.answered = true;
    if (isCorrect) q.correctCount++;

    const buttons = $('choices-grid').querySelectorAll('.choice-btn');
    buttons.forEach((btn, i) => {
      btn.disabled = true;
      const optWord = current.options[i].word;
      if (optWord === item.word) {
        btn.classList.add('is-correct');
      } else if (i === optionIndex && !isCorrect) {
        btn.classList.add('is-wrong');
      }
    });

    q.details.push({
      word: item.word,
      phonetic: item.phonetic,
      pos: item.pos,
      zh: item.zh,
      userAnswer: q.mode === 'en2zh' ? selectedOpt.zh : selectedOpt.word,
      correctAnswer: q.mode === 'en2zh' ? item.zh : item.word,
      isCorrect
    });

    showQuestionFeedback(isCorrect, item);
  }

  function matchesSpelling(typed, target) {
    const t = typed.trim().toLowerCase();
    const w = target.trim().toLowerCase();
    if (t === w) return true;
    // Support slash-separated variants (e.g., airplane/plane, bicycle/bike) and parenthesized endings (e.g., backward(s))
    const variants = w.split('/').map((s) => s.trim()).filter(Boolean);
    for (const v of variants) {
      if (t === v) return true;
      if (v.includes('(') && v.includes(')')) {
        const withoutParen = v.replace(/\([^)]*\)/g, '').trim();
        const withInner = v.replace(/[()]/g, '').trim();
        if (t === withoutParen || t === withInner) return true;
      }
    }
    return false;
  }

  function submitSpellingAnswer(rawInput) {
    const q = state.quiz;
    if (!q || q.answered) return;
    const current = q.questions[q.currentIndex];
    const item = current.item;
    const typed = rawInput.trim();
    if (!typed) return;

    const isCorrect = matchesSpelling(typed, item.word);
    q.answered = true;
    if (isCorrect) q.correctCount++;

    $('spelling-input').disabled = true;
    $('spelling-submit-btn').disabled = true;

    q.details.push({
      word: item.word,
      phonetic: item.phonetic,
      pos: item.pos,
      zh: item.zh,
      userAnswer: typed,
      correctAnswer: item.word,
      isCorrect
    });

    showQuestionFeedback(isCorrect, item);
  }

  function showQuestionFeedback(isCorrect, item) {
    const q = state.quiz;
    $('live-score-text').textContent = `目前答對：${q.correctCount} 題`;

    const feedbackBox = $('feedback-box');
    feedbackBox.className = `feedback-box is-visible ${isCorrect ? 'is-correct' : 'is-wrong'}`;
    $('feedback-title').textContent = isCorrect
      ? `答對了！ ${item.word} (${item.pos}) — ${item.zh}`
      : `答錯了，正確答案是：${item.word} (${item.pos}) — ${item.zh}`;
    const exEl = $('feedback-example');
    const exZhEl = $('feedback-example-zh');
    exEl.textContent = item.example || '';
    exEl.hidden = !item.example;
    exZhEl.textContent = item.exampleZh || '';
    exZhEl.hidden = !item.exampleZh;

    const isLast = q.currentIndex >= q.questions.length - 1;
    const nextBtn = $('next-question-btn');
    nextBtn.textContent = isLast ? '查看測驗結果 →' : '下一題 →';
    nextBtn.hidden = false;
  }

  function goToNextQuestion() {
    const q = state.quiz;
    if (!q || !q.answered) return;

    if (q.currentIndex + 1 < q.questions.length) {
      q.currentIndex++;
      renderCurrentQuestion();
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    stopTimer();
    const q = state.quiz;
    const durationSec = Math.max(1, Math.round((Date.now() - q.startedAt) / 1000));
    const totalCount = q.questions.length;
    const score = Math.round((q.correctCount / totalCount) * 100);

    const record = window.QuizStorage.addRecord({
      name: q.name,
      category: q.category,
      categoryLabel: q.categoryLabel,
      mode: q.mode,
      modeLabel: q.modeLabel,
      score,
      correctCount: q.correctCount,
      totalCount,
      durationSec,
      details: q.details
    });

    state.lastRecord = record;
    state.quiz = null;
    renderResultView(record);
    switchView('result');
    showToast('已自動儲存本次測驗日期與成績！');
  }

  // ============================================================
  // Result View
  // ============================================================

  function renderResultView(record) {
    const tier = getScoreTier(record.score);
    const circle = $('result-score-circle');
    circle.className = `score-circle ${tier}`;
    $('result-score-num').textContent = String(record.score);

    let praise = '繼續加油，複習錯題會進步很快！';
    if (record.score === 100) praise = '滿分表現！詞彙掌握度非常優秀！';
    else if (record.score >= 80) praise = '表現出色！已熟練掌握大部分單字。';
    else if (record.score >= 60) praise = '順利及格！再複習一下錯題就更穩了。';

    $('result-title').textContent = `${record.name}，${praise}`;
    $('result-meta-list').innerHTML = `
      <span>測驗日期：<strong>${escapeHTML(record.dateDisplay)}</strong></span>
      <span>分類：<strong>${escapeHTML(record.categoryLabel)}</strong></span>
      <span>模式：<strong>${escapeHTML(record.modeLabel)}</strong></span>
      <span>答對：<strong>${record.correctCount} / ${record.totalCount} 題</strong></span>
      <span>耗時：<strong>${formatDuration(record.durationSec)}</strong></span>
    `;

    const wrongCount = (record.details || []).filter((d) => !d.isCorrect).length;
    const retryWrongBtn = $('retry-wrong-btn');
    retryWrongBtn.hidden = wrongCount === 0;
    retryWrongBtn.textContent = `只重測錯題 (${wrongCount})`;

    $('filter-wrong-only').checked = false;
    renderReviewList($('result-review-list'), record.details || [], false);
  }

  function renderReviewList(container, details, wrongOnly) {
    const list = wrongOnly ? details.filter((d) => !d.isCorrect) : details;
    if (!list.length) {
      container.innerHTML = `<div class="empty-state" style="padding:20px;"><p style="margin:0;">本次測驗全部答對，沒有錯題！</p></div>`;
      return;
    }

    container.innerHTML = list
      .map(
        (d) => `
        <div class="review-item ${d.isCorrect ? '' : 'is-wrong'}">
          <span class="status-dot ${d.isCorrect ? 'is-ok' : 'is-err'}" aria-label="${d.isCorrect ? '答對' : '答錯'}">
            ${d.isCorrect ? '✓' : '✕'}
          </span>
          <div>
            <div class="review-word-row">
              <span class="review-word">${escapeHTML(d.word)}</span>
              <span class="pos-tag">${escapeHTML(d.pos)}</span>
              <span class="phonetic-text">${escapeHTML(d.phonetic || '')}</span>
              <span>${escapeHTML(d.zh)}</span>
            </div>
            ${
              d.isCorrect
                ? ''
                : `<div class="review-answer-note">你的作答：<span class="wrong-ans">${escapeHTML(d.userAnswer)}</span> 正確答案：<span class="right-ans">${escapeHTML(d.correctAnswer)}</span></div>`
            }
          </div>
          <button type="button" class="speak-btn" data-speak="${escapeHTML(d.word)}">🔊</button>
        </div>
      `
      )
      .join('');
  }

  // ============================================================
  // History Lookup View
  // ============================================================

  function getActiveHistoryFilters() {
    return {
      name: $('filter-name').value,
      category: $('filter-category').value,
      dateFrom: $('filter-date-from').value,
      dateTo: $('filter-date-to').value
    };
  }

  function renderHistoryView() {
    const records = window.QuizStorage.queryHistory(getActiveHistoryFilters());
    const stats = window.QuizStorage.computeStats(records);

    $('stat-sessions').textContent = String(stats.totalSessions);
    $('stat-avg').textContent = stats.totalSessions ? `${stats.avgScore} 分` : '—';
    $('stat-best').textContent = stats.totalSessions ? `${stats.bestScore} 分` : '—';
    $('stat-questions').textContent = String(stats.totalQuestions);

    const tbody = $('history-tbody');
    const tableWrap = $('history-table-wrap');
    const emptyEl = $('history-empty');

    if (!records.length) {
      tableWrap.hidden = true;
      emptyEl.hidden = false;
      tbody.innerHTML = '';
      return;
    }

    tableWrap.hidden = false;
    emptyEl.hidden = true;
    tbody.innerHTML = records
      .map((r) => {
        const tier = getScoreTier(r.score);
        return `
          <tr>
            <td class="mono-cell">${escapeHTML(r.dateDisplay)}</td>
            <td><strong>${escapeHTML(r.name)}</strong></td>
            <td><span class="cat-pill">${escapeHTML(r.categoryLabel)}</span></td>
            <td>${escapeHTML(r.modeLabel || MODE_LABELS[r.mode] || r.mode)}</td>
            <td><span class="score-pill ${tier}">${r.score} 分</span></td>
            <td class="mono-cell">${r.correctCount} / ${r.totalCount}</td>
            <td class="mono-cell">${formatDuration(r.durationSec)}</td>
            <td style="white-space:nowrap;">
              <button type="button" class="btn btn-secondary btn-sm" data-detail-id="${escapeHTML(r.id)}">明細</button>
              <button type="button" class="btn btn-danger-ghost" data-delete-id="${escapeHTML(r.id)}">刪除</button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function openDetailModal(recordId) {
    const record = window.QuizStorage.loadHistory().find((r) => r.id === recordId);
    if (!record) return;

    $('detail-modal-title').textContent = `${record.name} — ${record.categoryLabel}測驗明細（${record.dateDisplay}）`;
    const body = $('detail-modal-body');
    body.innerHTML = `
      <div class="result-meta-list" style="margin-bottom:14px;">
        <span>成績：<strong>${record.score} 分</strong></span>
        <span>答對：<strong>${record.correctCount} / ${record.totalCount} 題</strong></span>
        <span>模式：<strong>${escapeHTML(record.modeLabel || record.mode)}</strong></span>
        <span>耗時：<strong>${formatDuration(record.durationSec)}</strong></span>
      </div>
      <div class="review-list" id="modal-review-list"></div>
    `;
    renderReviewList($('modal-review-list'), record.details || [], false);
    $('detail-modal').classList.add('is-open');
  }

  function closeDetailModal() {
    $('detail-modal').classList.remove('is-open');
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ============================================================
  // Word Bank Browser View
  // ============================================================

  function renderWordBank() {
    const tabsEl = $('bank-category-tabs');
    tabsEl.innerHTML = window.VOCAB_CATEGORIES.map((cat) => {
      const count = window.QuizStorage.getMergedVocab(cat.id).length;
      return `
      <button type="button" class="segment-btn ${cat.id === state.bankCategory ? 'is-selected' : ''}" data-bank-cat="${cat.id}">
        ${escapeHTML(cat.label)} (${count})
      </button>
    `;
    }).join('');

    const words = window.QuizStorage.getMergedVocab(state.bankCategory);
    const customCount = words.filter((w) => w.isCustom).length;
    const q = state.bankQuery.trim().toLowerCase();
    const filtered = q
      ? words.filter((w) => w.word.toLowerCase().includes(q) || w.zh.toLowerCase().includes(q))
      : words;

    const shown = filtered.slice(0, state.bankLimit);

    $('bank-meta-bar').innerHTML = `
      <span>顯示 ${shown.length} / ${filtered.length} 個符合單字（本分類共 ${words.length} 字${customCount ? `，含 ${customCount} 個自訂單字` : ''}）</span>
    `;

    const grid = $('bank-grid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>找不到符合「${escapeHTML(state.bankQuery)}」的單字。</p></div>`;
      return;
    }

    const cardsHtml = shown
      .map(
        (item) => `
        <article class="word-card">
          <div class="word-card-head">
            <div class="word-card-title">
              <strong>${escapeHTML(item.word)}</strong>
              <span class="pos-tag">${escapeHTML(item.pos)}</span>
              ${item.phonetic ? `<span class="phonetic-text">${escapeHTML(item.phonetic)}</span>` : ''}
              ${item.isCustom ? '<span class="custom-badge">自訂</span>' : ''}
            </div>
            <div class="word-card-actions">
              <button type="button" class="speak-btn" data-speak="${escapeHTML(item.word)}">🔊 發音</button>
              ${item.isCustom ? `<button type="button" class="btn btn-danger-ghost" style="padding:3px 7px;font-size:0.78rem;" data-del-custom="${escapeHTML(item.word)}">刪除</button>` : ''}
            </div>
          </div>
          <div class="word-card-zh">${escapeHTML(item.zh)}</div>
          ${
            item.example
              ? `<p class="word-card-example">${escapeHTML(item.example)}${item.exampleZh ? `<br /><span style="color:var(--ink-muted);">${escapeHTML(item.exampleZh)}</span>` : ''}</p>`
              : ''
          }
        </article>
      `
      )
      .join('');

    const remaining = filtered.length - shown.length;
    const moreHtml =
      remaining > 0
        ? `<div style="grid-column:1/-1;display:flex;justify-content:center;gap:10px;padding-top:10px;flex-wrap:wrap;">
             <button type="button" class="btn btn-secondary btn-sm" data-bank-more="next">顯示更多（還有 ${remaining} 字）</button>
             <button type="button" class="btn btn-ghost btn-sm" data-bank-more="all">全部顯示</button>
           </div>`
        : '';

    grid.innerHTML = cardsHtml + moreHtml;
  }

  function openBatchModal() {
    $('batch-category-select').value = state.bankCategory;
    updateBatchModalState();
    $('batch-vocab-modal').classList.add('is-open');
    setTimeout(() => $('batch-textarea').focus(), 40);
  }

  function closeBatchModal() {
    $('batch-vocab-modal').classList.remove('is-open');
  }

  function updateBatchModalState() {
    const catId = $('batch-category-select').value;
    const customMap = window.QuizStorage.loadCustomVocab();
    const hasCustom = Array.isArray(customMap[catId]) && customMap[catId].length > 0;
    $('copy-custom-js-btn').hidden = !hasCustom;
    updateBatchPreview();
  }

  function updateBatchPreview() {
    const raw = $('batch-textarea').value;
    const previewEl = $('batch-preview-count');
    if (!raw.trim()) {
      previewEl.textContent = '尚未輸入內容';
      return;
    }
    try {
      const { items, invalid } = window.QuizStorage.parseBatchVocabText(raw);
      previewEl.textContent = invalid
        ? `偵測到 ${items.length} 筆有效單字（${invalid} 行格式不符將略過）`
        : `偵測到 ${items.length} 筆可匯入單字`;
    } catch {
      previewEl.textContent = 'JSON 格式錯誤，請檢查語法';
    }
  }

  // ============================================================
  // Event Binding & Init
  // ============================================================

  function bindEvents() {
    // Top navigation
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        if (state.currentView === 'quiz' && state.quiz) {
          if (!confirm('測驗正在進行中，確定要離開並放棄本次作答嗎？')) return;
          state.quiz = null;
        }
        switchView(tab.dataset.nav);
      });
    });

    $('brand-home-link').addEventListener('click', (e) => {
      e.preventDefault();
      if (state.currentView === 'quiz' && state.quiz) {
        if (!confirm('測驗正在進行中，確定要回到首頁嗎？')) return;
        state.quiz = null;
      }
      switchView('setup');
    });

    // Name input & recent chips
    const nameInput = $('learner-name-input');
    nameInput.addEventListener('input', () => {
      nameInput.classList.remove('has-error');
      $('name-error').textContent = '';
      updateStartSummary();
    });

    $('recent-names-list').addEventListener('click', (e) => {
      const chip = e.target.closest('.name-chip');
      if (!chip) return;
      nameInput.value = chip.dataset.name;
      nameInput.classList.remove('has-error');
      $('name-error').textContent = '';
      updateStartSummary();
    });

    // Category selection
    $('category-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.category-card');
      if (!card) return;
      state.selectedCategory = card.dataset.category;
      renderCategories();
      updateStartSummary();
    });

    // Mode selection
    $('mode-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.segment-btn');
      if (!btn) return;
      state.selectedMode = btn.dataset.mode;
      $('mode-selector').querySelectorAll('.segment-btn').forEach((b) => {
        b.classList.toggle('is-selected', b === btn);
      });
      updateStartSummary();
    });

    // Question count selection (presets + custom input)
    $('count-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.segment-btn');
      if (!btn) return;
      const count = Number(btn.dataset.count);
      state.selectedCount = count;
      const customInput = $('custom-count-input');
      if (customInput) {
        customInput.value = String(count);
        customInput.closest('.custom-count-box').classList.remove('has-error');
      }
      $('count-error').textContent = '';
      syncCountPresetHighlight();
      updateStartSummary();
    });

    $('custom-count-input').addEventListener('input', (e) => {
      const box = e.target.closest('.custom-count-box');
      const raw = e.target.value.trim();
      const maxCount = window.QuizStorage.getMergedVocab(state.selectedCategory).length;
      const parsed = Number(raw);

      if (!raw || !Number.isInteger(parsed) || parsed < 1) {
        state.selectedCount = 0;
        box.classList.add('has-error');
        $('count-error').textContent = '請輸入大於 0 的整數題數。';
      } else if (parsed > maxCount) {
        state.selectedCount = parsed;
        box.classList.add('has-error');
        $('count-error').textContent = `目前分類共有 ${maxCount} 字，請輸入 1 至 ${maxCount} 之間的題數。`;
      } else {
        state.selectedCount = parsed;
        box.classList.remove('has-error');
        $('count-error').textContent = '';
      }
      syncCountPresetHighlight();
      updateStartSummary();
    });

    // Start quiz
    $('start-quiz-btn').addEventListener('click', () => startQuiz());

    // Quiz choices & spelling
    $('choices-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-btn');
      if (!btn || btn.disabled) return;
      submitChoiceAnswer(Number(btn.dataset.index));
    });

    $('spelling-form').addEventListener('submit', (e) => {
      e.preventDefault();
      submitSpellingAnswer($('spelling-input').value);
    });

    $('next-question-btn').addEventListener('click', goToNextQuestion);

    $('quit-quiz-btn').addEventListener('click', () => {
      if (confirm('確定要放棄本次測驗嗎？作答紀錄將不會保存。')) {
        state.quiz = null;
        switchView('setup');
      }
    });

    // Keyboard shortcuts during quiz
    document.addEventListener('keydown', (e) => {
      if (state.currentView !== 'quiz' || !state.quiz || e.isComposing) return;
      if (e.key === 'Enter' && state.quiz.answered) {
        e.preventDefault();
        goToNextQuestion();
        return;
      }
      if (state.quiz.mode !== 'spelling' && !state.quiz.answered) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          submitChoiceAnswer(Number(e.key) - 1);
        }
      }
    });

    // Result actions
    $('filter-wrong-only').addEventListener('change', (e) => {
      if (!state.lastRecord) return;
      renderReviewList($('result-review-list'), state.lastRecord.details || [], e.target.checked);
    });

    $('retry-same-btn').addEventListener('click', () => startQuiz());

    $('retry-wrong-btn').addEventListener('click', () => {
      if (!state.lastRecord) return;
      const wrongSet = new Set(
        (state.lastRecord.details || []).filter((d) => !d.isCorrect).map((d) => d.word)
      );
      const pool = window.QuizStorage.getMergedVocab(state.lastRecord.category);
      const wrongWords = pool.filter((w) => wrongSet.has(w.word));
      if (wrongWords.length) {
        state.selectedCategory = state.lastRecord.category;
        startQuiz(wrongWords);
      }
    });

    $('goto-history-btn').addEventListener('click', () => switchView('history'));
    $('back-setup-btn').addEventListener('click', () => switchView('setup'));

    // Global speak buttons inside review lists / word bank / modal
    document.addEventListener('click', (e) => {
      const speakBtn = e.target.closest('[data-speak]');
      if (speakBtn) {
        speakWord(speakBtn.dataset.speak);
      }
    });

    // History filters
    ['filter-name', 'filter-category', 'filter-date-from', 'filter-date-to'].forEach((id) => {
      $(id).addEventListener('input', renderHistoryView);
      $(id).addEventListener('change', renderHistoryView);
    });

    $('reset-filters-btn').addEventListener('click', () => {
      $('filter-name').value = '';
      $('filter-category').value = 'all';
      $('filter-date-from').value = '';
      $('filter-date-to').value = '';
      renderHistoryView();
    });

    $('empty-start-btn').addEventListener('click', () => switchView('setup'));

    $('history-tbody').addEventListener('click', (e) => {
      const detailBtn = e.target.closest('[data-detail-id]');
      if (detailBtn) {
        openDetailModal(detailBtn.dataset.detailId);
        return;
      }
      const delBtn = e.target.closest('[data-delete-id]');
      if (delBtn) {
        if (confirm('確定要刪除這筆測驗紀錄嗎？')) {
          window.QuizStorage.deleteRecord(delBtn.dataset.deleteId);
          renderHistoryView();
          updateHistoryBadge();
          showToast('已刪除該筆紀錄');
        }
      }
    });

    $('export-csv-btn').addEventListener('click', () => {
      const records = window.QuizStorage.queryHistory(getActiveHistoryFilters());
      if (!records.length) {
        showToast('沒有可匯出的紀錄');
        return;
      }
      const csv = window.QuizStorage.exportCSV(records);
      const today = new Date().toISOString().slice(0, 10);
      downloadFile(`vocab-quiz-records-${today}.csv`, csv, 'text/csv;charset=utf-8');
      showToast(`已匯出 ${records.length} 筆 CSV 報表`);
    });

    $('export-json-btn').addEventListener('click', () => {
      const records = window.QuizStorage.loadHistory();
      if (!records.length) {
        showToast('沒有可備份的紀錄');
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      downloadFile(`vocab-quiz-backup-${today}.json`, window.QuizStorage.exportJSON(), 'application/json');
      showToast('已下載 JSON 備份檔');
    });

    $('import-json-btn').addEventListener('click', () => $('import-json-input').click());
    $('import-json-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const added = window.QuizStorage.importJSON(String(reader.result));
          renderHistoryView();
          updateHistoryBadge();
          showToast(`成功匯入 ${added} 筆測驗紀錄`);
        } catch (err) {
          showToast(err.message || '匯入失敗，請確認檔案格式');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    $('clear-history-btn').addEventListener('click', () => {
      if (!window.QuizStorage.loadHistory().length) {
        showToast('目前沒有任何紀錄');
        return;
      }
      if (confirm('確定要清空所有歷史測驗紀錄嗎？此動作無法復原。')) {
        window.QuizStorage.clearHistory();
        renderHistoryView();
        updateHistoryBadge();
        showToast('已清空所有紀錄');
      }
    });

    // Modal close (detail + batch vocab)
    $('close-modal-btn').addEventListener('click', closeDetailModal);
    $('detail-modal').addEventListener('click', (e) => {
      if (e.target === $('detail-modal')) closeDetailModal();
    });
    $('close-batch-modal-btn').addEventListener('click', closeBatchModal);
    $('batch-vocab-modal').addEventListener('click', (e) => {
      if (e.target === $('batch-vocab-modal')) closeBatchModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDetailModal();
        closeBatchModal();
      }
    });

    // Word bank browser & Batch Add Vocabulary
    $('bank-category-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bank-cat]');
      if (!btn) return;
      state.bankCategory = btn.dataset.bankCat;
      state.bankLimit = 80;
      renderWordBank();
    });

    $('bank-search-input').addEventListener('input', (e) => {
      state.bankQuery = e.target.value;
      state.bankLimit = 80;
      renderWordBank();
    });

    $('bank-grid').addEventListener('click', (e) => {
      const moreBtn = e.target.closest('[data-bank-more]');
      if (moreBtn) {
        state.bankLimit = moreBtn.dataset.bankMore === 'all' ? Infinity : state.bankLimit + 120;
        renderWordBank();
        return;
      }
      const delBtn = e.target.closest('[data-del-custom]');
      if (!delBtn) return;
      const word = delBtn.dataset.delCustom;
      if (confirm(`確定要刪除自訂單字「${word}」嗎？`)) {
        window.QuizStorage.deleteCustomWord(state.bankCategory, word);
        renderCategories();
        renderWordBank();
        showToast(`已刪除自訂單字「${word}」`);
      }
    });

    $('open-batch-modal-btn').addEventListener('click', openBatchModal);

    $('download-vocab-template-btn').addEventListener('click', () => {
      const csv = window.QuizStorage.exportVocabTemplateCSV();
      downloadFile('vocab-import-template.csv', csv, 'text/csv;charset=utf-8');
      showToast('已下載單字匯入範本 CSV');
    });

    $('batch-category-select').addEventListener('change', updateBatchModalState);
    $('batch-textarea').addEventListener('input', updateBatchPreview);

    $('batch-file-btn').addEventListener('click', () => $('batch-file-input').click());
    $('batch-file-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $('batch-textarea').value = String(reader.result || '');
        updateBatchPreview();
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    $('batch-submit-btn').addEventListener('click', () => {
      const raw = $('batch-textarea').value;
      const catId = $('batch-category-select').value;
      try {
        const { items, invalid } = window.QuizStorage.parseBatchVocabText(raw);
        if (!items.length) {
          showToast('沒有偵測到有效單字，請確認每行至少有「單字,中文解釋」');
          return;
        }
        const { added, skipped } = window.QuizStorage.addBatchVocab(catId, items);
        state.bankCategory = catId;
        renderCategories();
        renderWordBank();
        $('batch-textarea').value = '';
        updateBatchModalState();
        closeBatchModal();
        const extra = skipped ? `（略過 ${skipped} 筆重複${invalid ? `、${invalid} 行格式不符` : ''}）` : '';
        showToast(`已加入 ${added} 個單字至「${getCategoryInfo(catId).label}」${extra}`);
      } catch (err) {
        showToast(err.message || '解析失敗，請確認格式');
      }
    });

    $('copy-custom-js-btn').addEventListener('click', async () => {
      const catId = $('batch-category-select').value;
      const snippet = window.QuizStorage.exportCustomVocabAsJS(catId);
      if (!snippet) {
        showToast('此分類目前沒有自訂單字');
        return;
      }
      try {
        await navigator.clipboard.writeText(snippet);
        showToast('已複製為 vocab.js 格式，可直接貼入 GitHub 永久保存');
      } catch {
        downloadFile(`custom-${catId}-vocab.txt`, snippet, 'text/plain;charset=utf-8');
        showToast('已下載 vocab.js 格式文字檔');
      }
    });
  }

  function init() {
    const savedName = window.QuizStorage.getLastUserName();
    if (savedName) {
      $('learner-name-input').value = savedName;
    }
    renderCategories();
    renderRecentNames();
    updateStartSummary();
    updateHistoryBadge();
    bindEvents();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
