/**
 * 測驗歷史紀錄與姓名儲存管理模組 (localStorage)
 * 支援：新增測驗紀錄、依姓名／分類／日期區間查詢、統計彙整、JSON 備份還原、CSV 匯出
 */

(function () {
  const HISTORY_KEY = 'english_vocab_quiz_history_v1';
  const PROFILE_KEY = 'english_vocab_quiz_last_name_v1';

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error('Failed to load quiz history:', err);
      return [];
    }
  }

  function saveHistory(records) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(records));
      return true;
    } catch (err) {
      console.error('Failed to save quiz history:', err);
      return false;
    }
  }

  function formatDateParts(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    const hh = String(dateObj.getHours()).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    return {
      dateKey: `${y}-${m}-${d}`,
      dateDisplay: `${y}/${m}/${d} ${hh}:${mm}`,
      dateISO: dateObj.toISOString()
    };
  }

  function addRecord(entry) {
    const now = new Date();
    const parts = formatDateParts(now);
    const record = {
      id: `quiz_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
      name: (entry.name || '未命名').trim(),
      category: entry.category,
      categoryLabel: entry.categoryLabel,
      mode: entry.mode,
      modeLabel: entry.modeLabel,
      score: entry.score,
      correctCount: entry.correctCount,
      totalCount: entry.totalCount,
      durationSec: entry.durationSec,
      dateISO: parts.dateISO,
      dateKey: parts.dateKey,
      dateDisplay: parts.dateDisplay,
      details: entry.details || []
    };

    const records = loadHistory();
    records.unshift(record);
    saveHistory(records);
    setLastUserName(record.name);
    return record;
  }

  function deleteRecord(id) {
    const records = loadHistory().filter((r) => r.id !== id);
    saveHistory(records);
    return records;
  }

  function clearHistory() {
    saveHistory([]);
  }

  function getLastUserName() {
    try {
      return localStorage.getItem(PROFILE_KEY) || '';
    } catch {
      return '';
    }
  }

  function setLastUserName(name) {
    try {
      if (name && name.trim()) {
        localStorage.setItem(PROFILE_KEY, name.trim());
      }
    } catch {
      // ignore storage errors
    }
  }

  function getRecentNames(limit = 6) {
    const records = loadHistory();
    const seen = new Set();
    const names = [];
    for (const r of records) {
      if (r.name && !seen.has(r.name)) {
        seen.add(r.name);
        names.push(r.name);
        if (names.length >= limit) break;
      }
    }
    return names;
  }

  function queryHistory({ name = '', category = 'all', dateFrom = '', dateTo = '' } = {}) {
    const queryName = name.trim().toLowerCase();
    return loadHistory().filter((r) => {
      if (queryName && !r.name.toLowerCase().includes(queryName)) return false;
      if (category && category !== 'all' && r.category !== category) return false;
      if (dateFrom && r.dateKey < dateFrom) return false;
      if (dateTo && r.dateKey > dateTo) return false;
      return true;
    });
  }

  function computeStats(records) {
    if (!records.length) {
      return {
        totalSessions: 0,
        avgScore: 0,
        bestScore: 0,
        totalQuestions: 0
      };
    }
    let scoreSum = 0;
    let bestScore = 0;
    let totalQuestions = 0;
    for (const r of records) {
      scoreSum += r.score;
      if (r.score > bestScore) bestScore = r.score;
      totalQuestions += r.totalCount;
    }
    return {
      totalSessions: records.length,
      avgScore: Math.round(scoreSum / records.length),
      bestScore,
      totalQuestions
    };
  }

  function escapeCsvCell(value) {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportCSV(records) {
    const header = ['測驗日期', '姓名', '分類', '測驗模式', '分數', '答對題數', '總題數', '耗時(秒)', '錯題單字'];
    const rows = records.map((r) => {
      const wrongWords = (r.details || [])
        .filter((d) => !d.isCorrect)
        .map((d) => `${d.word}(${d.zh})`)
        .join('; ');
      return [
        r.dateDisplay,
        r.name,
        r.categoryLabel,
        r.modeLabel || r.mode,
        r.score,
        r.correctCount,
        r.totalCount,
        r.durationSec,
        wrongWords
      ].map(escapeCsvCell).join(',');
    });
    // BOM ensures Traditional Chinese opens cleanly in Excel
    return '\uFEFF' + [header.join(','), ...rows].join('\r\n');
  }

  function exportJSON() {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        records: loadHistory()
      },
      null,
      2
    );
  }

  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    const incoming = Array.isArray(parsed) ? parsed : parsed.records;
    if (!Array.isArray(incoming)) {
      throw new Error('無效的備份檔案格式');
    }
    const existing = loadHistory();
    const existingIds = new Set(existing.map((r) => r.id));
    let added = 0;
    for (const item of incoming) {
      if (!item || !item.name || !item.category || typeof item.score !== 'number') continue;
      const id = item.id || `imported_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (!existingIds.has(id)) {
        existing.push({ ...item, id });
        existingIds.add(id);
        added++;
      }
    }
    existing.sort((a, b) => (b.dateISO || '').localeCompare(a.dateISO || ''));
    saveHistory(existing);
    return added;
  }

  // ============================================================
  // 自訂單字庫與批次匯入管理 (Custom Vocabulary Batch Import)
  // ============================================================

  const CUSTOM_VOCAB_KEY = 'english_vocab_quiz_custom_vocab_v1';

  function loadCustomVocab() {
    try {
      const raw = localStorage.getItem(CUSTOM_VOCAB_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCustomVocab(map) {
    try {
      localStorage.setItem(CUSTOM_VOCAB_KEY, JSON.stringify(map));
      return true;
    } catch (err) {
      console.error('Failed to save custom vocab:', err);
      return false;
    }
  }

  function getMergedVocab(categoryId) {
    const base = (window.VOCAB_BANK && window.VOCAB_BANK[categoryId]) || [];
    const customMap = loadCustomVocab();
    const custom = Array.isArray(customMap[categoryId]) ? customMap[categoryId] : [];
    return [
      ...base,
      ...custom.map((item) => ({ ...item, isCustom: true }))
    ];
  }

  function getTotalVocabCount() {
    if (!window.VOCAB_CATEGORIES) return 0;
    return window.VOCAB_CATEGORIES.reduce((sum, cat) => sum + getMergedVocab(cat.id).length, 0);
  }

  function parseCsvRow(line, delimiter) {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  }

  function parseBatchVocabText(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!text) return { items: [], invalid: 0 };

    // 1. JSON array support
    if (text.startsWith('[')) {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('JSON 格式必須為陣列 [...]');
      const items = [];
      let invalid = 0;
      for (const row of parsed) {
        if (!row || !row.word || !row.zh) {
          invalid++;
          continue;
        }
        items.push({
          word: String(row.word).trim(),
          pos: String(row.pos || 'n.').trim(),
          phonetic: String(row.phonetic || '').trim(),
          zh: String(row.zh).trim(),
          example: String(row.example || '').trim(),
          exampleZh: String(row.exampleZh || '').trim()
        });
      }
      return { items, invalid };
    }

    // 2. Line-by-line CSV / TSV / pipe format
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items = [];
    let invalid = 0;

    lines.forEach((line, idx) => {
      let delimiter = ',';
      if (line.includes('\t')) delimiter = '\t';
      else if (line.includes('|')) delimiter = '|';
      else if (!line.includes(',') && line.includes('，')) delimiter = '，';

      const cols = parseCsvRow(line, delimiter);
      if (cols.length < 2) {
        invalid++;
        return;
      }

      // Skip common header row
      const firstLower = cols[0].toLowerCase();
      if (idx === 0 && (firstLower === 'word' || firstLower === 'english' || cols[0] === '單字' || cols[0] === '英文')) {
        return;
      }

      let word = cols[0];
      let pos = 'n.';
      let phonetic = '';
      let zh = '';
      let example = '';
      let exampleZh = '';

      if (cols.length === 2) {
        zh = cols[1];
      } else if (cols.length === 3) {
        pos = cols[1] || 'n.';
        zh = cols[2];
      } else if (cols.length === 4) {
        pos = cols[1] || 'n.';
        phonetic = cols[2] || '';
        zh = cols[3];
      } else {
        pos = cols[1] || 'n.';
        phonetic = cols[2] || '';
        zh = cols[3];
        example = cols[4] || '';
        exampleZh = cols[5] || '';
      }

      if (!word || !zh) {
        invalid++;
        return;
      }

      items.push({ word, pos, phonetic, zh, example, exampleZh });
    });

    return { items, invalid };
  }

  function addBatchVocab(categoryId, items) {
    const customMap = loadCustomVocab();
    const existingCustom = Array.isArray(customMap[categoryId]) ? customMap[categoryId] : [];
    const existingSet = new Set(
      getMergedVocab(categoryId).map((w) => w.word.toLowerCase())
    );

    let added = 0;
    let skipped = 0;
    for (const item of items) {
      const key = item.word.toLowerCase();
      if (existingSet.has(key)) {
        skipped++;
        continue;
      }
      existingSet.add(key);
      existingCustom.push({
        word: item.word,
        pos: item.pos || 'n.',
        phonetic: item.phonetic || '',
        zh: item.zh,
        example: item.example || `Try using "${item.word}" in a sentence today.`,
        exampleZh: item.exampleZh || `試著在今天的對話中使用「${item.word}」。`
      });
      added++;
    }

    customMap[categoryId] = existingCustom;
    saveCustomVocab(customMap);
    return { added, skipped };
  }

  function deleteCustomWord(categoryId, word) {
    const customMap = loadCustomVocab();
    const list = Array.isArray(customMap[categoryId]) ? customMap[categoryId] : [];
    const target = word.toLowerCase();
    customMap[categoryId] = list.filter((w) => w.word.toLowerCase() !== target);
    saveCustomVocab(customMap);
  }

  function exportVocabTemplateCSV() {
    const rows = [
      ['單字', '詞性', '音標', '中文解釋', '英文例句', '中文例句'],
      ['takeout', 'n.', '/ˈteɪk.aʊt/', '外帶餐點', 'Let’s grab some takeout on the way home.', '我們回家路上順便買點外帶吧。'],
      ['umbrella stand', 'n.', '/ʌmˈbrel.ə stænd/', '傘架', 'Please leave wet umbrellas in the umbrella stand.', '請把濕雨傘放在傘架裡。']
    ];
    return '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  }

  function exportCustomVocabAsJS(categoryId) {
    const customMap = loadCustomVocab();
    const list = Array.isArray(customMap[categoryId]) ? customMap[categoryId] : [];
    return list
      .map(
        (w) =>
          `    { word: ${JSON.stringify(w.word)}, phonetic: ${JSON.stringify(w.phonetic || '')}, pos: ${JSON.stringify(w.pos || 'n.')}, zh: ${JSON.stringify(w.zh)}, example: ${JSON.stringify(w.example || '')}, exampleZh: ${JSON.stringify(w.exampleZh || '')} }`
      )
      .join(',\n');
  }

  window.QuizStorage = {
    loadHistory,
    addRecord,
    deleteRecord,
    clearHistory,
    getLastUserName,
    setLastUserName,
    getRecentNames,
    queryHistory,
    computeStats,
    exportCSV,
    exportJSON,
    importJSON,
    loadCustomVocab,
    getMergedVocab,
    getTotalVocabCount,
    parseBatchVocabText,
    addBatchVocab,
    deleteCustomWord,
    exportVocabTemplateCSV,
    exportCustomVocabAsJS
  };
})();
