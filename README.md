# MangaShelf 漫畫書閣 v1.0.0

跨平台本地 PDF 漫畫圖書館與沉浸式閱讀器，同時支援 **Android（Capacitor 原生簽名 APK）** 與 **Apple iPad / iOS（離線獨立 PWA）**。

## 核心特色
- **雙風格擬真書架**：深色美術館書架（預設深色模式）與溫潤木紋書架（淺色模式），每本漫畫附 3D 書脊陰影、進度條、頁數與狀態徽章（未讀／閱讀中／已完結）。
- **大容量效能優化（50+ PDF 適用）**：IndexedDB 分離儲存書目與 PDF 檔案、封面自動壓縮為輕量 WebP/JPEG、閱讀器與縮圖選擇器延遲載入並即時釋放 Canvas 記憶體。
- **自訂分類與多選批次歸類**：自由建立／重命名／刪除分類，支援多選一次歸入指定分類，並提供多條件排序與即時搜尋。
- **沉浸式漫畫閱讀器**：支援日漫右至左、左至右、上下連續長捲動，平板／摺機展開自動啟用雙頁跨頁併排、縮圖滑桿跳頁、雙指縮放與亮度調整。
- **隱私安全與 JSON 備份**：4–6 位數 PIN 碼、Android 原生生物辨識 / iPad WebAuthn（Face ID / Touch ID）、背景防偷窺遮罩，以及書架資料 JSON 匯出與還原。

## iPad / iOS 離線 PWA 安裝步驟
1. 使用 iPad Safari 開啟 GitHub Pages 網址。
2. 點擊網址列旁的「分享」圖示 → 選擇「加入主畫面」。
3. 從主畫面開啟即可無網址列全螢幕離線使用。

## GitHub Actions Keystore Secrets 設定（Android APK 自動簽名）
於 GitHub Repo `Settings → Secrets and variables → Actions` 設定以下 4 個 Secrets：
- `KEYSTORE_BASE64`：`.jks` / `.keystore` 轉 Base64 字串
- `KEYSTORE_PASSWORD`：Keystore 密碼
- `KEY_ALIAS`：金鑰別名
- `KEY_PASSWORD`：金鑰密碼

推送 `v*` 標籤（例如 `git tag v1.0.0 && git push origin v1.0.0`）即自動編譯已簽名 APK 並發佈至 GitHub Releases。
