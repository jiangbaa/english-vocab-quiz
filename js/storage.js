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
    importJSON
  };
})();
