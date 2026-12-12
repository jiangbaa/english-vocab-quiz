# LexiTrack 英文單詞測驗系統

專為英語學習者設計的網頁版英文單詞測驗系統，免安裝、免後端，支援直接部署至 GitHub Pages 使用。

## 功能特色

- **應試者姓名記錄**：支援自由輸入名字，並提供近期使用者的快速選取標籤，適合個人長期追蹤或班級／家庭多人共用。
- **五大程度分類（共 200 個精選核心單字）**：
  - **國小**（CEFR A1）— 40 字
  - **國中**（CEFR A2–B1）— 40 字
  - **高中**（CEFR B1–B2）— 40 字
  - **大學**（CEFR B2–C1）— 40 字
  - **雅思 IELTS**（Band 7.0–8.5）— 40 字
- **三種測驗模式**：英翻中選擇、中翻英選擇、拼字測驗，並支援 Web Speech API 英文語音發音與鍵盤快捷鍵（`1–4`、`Enter`）。
- **測驗日期與結果查詢**：
  - 自動記錄每次測驗的**日期時間、姓名、程度分類、模式、分數、答對題數、耗時**與**逐題作答明細**。
  - 支援依**姓名關鍵字、分類、起始／結束日期**篩選查詢，即時統計平均分、最高分與累計作答題數。
  - 支援一鍵**重測錯題**、**匯出 CSV 成績報表**（Excel 可直接開啟繁體中文）與 **JSON 備份／還原**。
- **分級單字庫預習**：完整檢視各程度單字、音標、詞性、中文解釋與中英雙語例句。

## 專案結構

```text
english-vocab-quiz/
├── index.html                  # 主頁面結構
├── styles.css                  # Vanilla CSS 樣式系統（支援桌機與手機）
├── data/
│   └── vocab.js                # 五大分類單字庫（國小、國中、高中、大學、雅思）
├── js/
│   ├── storage.js              # localStorage 儲存、篩選查詢、CSV/JSON 匯出匯入
│   └── app.js                  # 測驗引擎、語音發音、歷史查詢與單字庫介面
└── .github/workflows/pages.yml # GitHub Pages 自動部署設定
```

## 本機執行方式

本專案為純靜態網頁，可直接用瀏覽器開啟 `index.html`，或透過簡易本機伺服器啟動：

```bash
python3 -m http.server 8000
```

接著在瀏覽器開啟 `http://localhost:8000`。

## 部署至 GitHub Pages

1. 將此專案推送至 GitHub Repository 的 `main` 分支。
2. 前往 Repository 的 **Settings → Pages**。
3. 將 **Source** 選擇為 **GitHub Actions**，推送後即會自動部署完成。
