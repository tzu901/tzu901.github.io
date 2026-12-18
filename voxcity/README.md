# voxcity

中研院南港院區與周邊 1 公里的互動式體素模型，網址是 https://tzu901.github.io/voxcity/ 。

- `index.html`、`style.css`、`app.js`：頁面、樣式、3D 場景。直接改，不需要建置步驟。
- `i18n.js`：英文（預設）和繁體中文的所有文字。中文版直連網址是 https://tzu901.github.io/voxcity/?lang=zh-tw 。`index.html` 裡的英文要和這裡的 `en` 一致。
- `data/faces.bin`：體素表面，gzip 壓縮的 uint16，每面 8 個值（類別、軸向、朝向、層、u0、v0、u1、v1）。
- `data/roads.bin`、`data/water.bin`：1 公尺解析度的道路與水系圖層，gzip 壓縮的 uint8。
- `data/scene.json`：模型範圍（EPSG:3826）、體素大小和院區邊界。邊界的高度取自地表體素並沿線平滑，不含屋頂和樹冠，所以轉動視角時不會變形。
- `fonts/`：只包含頁面用到的字。改文字時要重新產生子集，否則新字會改用系統字體。
- `vendor/`：three.js 0.180 與 GSAP，各自打包成一個 ES module。

網址後面的 `?v=4` 是版本號。改了 `style.css`、`app.js`、`i18n.js` 或字體，就把 `index.html` 和 `style.css` 裡的 `?v=` 一起加 1，否則瀏覽器會有約 10 分鐘把新頁面配上舊檔案。

因為要載入資料檔，本機預覽需要伺服器，例如在 `site/` 執行 `python3 -m http.server`。

字體：[俐方體 11 號](https://github.com/ACh-K/Cubic-11)、[Chocolate Classical Sans](https://github.com/MoonlitOwen/ChocolateSans)，皆為 SIL Open Font License 1.1，授權全文在 `fonts/`。
