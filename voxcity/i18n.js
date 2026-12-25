/* Page text in English (default) and Traditional Chinese. index.html holds the
 * English text; this file swaps it before the first paint when needed.
 * The language comes from ?lang=zh-tw or ?lang=en, then the visitor's last choice. */
(function () {
  'use strict';

  const TEXT = {
    en: {
      htmlLang: 'en',
      pageTitle: 'Academia Sinica, Nankang campus | 3D VoxCity',
      title: 'Academia <br>Sinica',
      intro: 'The Nankang campus and 1 km around it, built from 3 m voxels. 6.01 km² in all.',
      switchTo: '中文',
      switchLang: 'zh-Hant-TW',
      views: 'Views', overview: 'Overview', campusView: 'Campus', close: 'Close-up',
      stage: '3D model of Academia Sinica and its surroundings',
      canvas: '3D model. Drag to rotate, Shift-drag to pan, scroll to zoom, arrow keys to move.',
      loading: 'Loading model', failed: 'The model could not load. Reload the page, or try a browser with WebGL 2.',
      north: 'N', compass: 'North arrow, turns with the view',
      hint: 'Drag to rotate, Shift-drag to pan, scroll to zoom',
      zoom: 'Zoom', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
      reset: 'Reset<span>&nbsp;view</span>', resetLabel: 'Reset view',
      layers: 'Show or hide layers',
      buildings: 'Buildings', canopy: 'Tree canopy (2026)', roads: 'Roads', water: 'Rivers and water',
      campus: 'Campus boundary', grid: '3 m grid',
      credit: 'Some roads and waterways ©',
      metres: (n) => `${n} m`
    },
    zh: {
      htmlLang: 'zh-Hant-TW',
      pageTitle: '中研院南港院區｜3D VoxCity',
      title: '中研院<br>南港院區',
      intro: '院區與周邊 1 公里，用 3 公尺見方的體素堆成，共 6.01 平方公里。',
      switchTo: 'English',
      switchLang: 'en',
      views: '視角', overview: '全區', campusView: '院區', close: '近看',
      stage: '中研院與周邊的三維模型',
      canvas: '三維模型。拖曳旋轉，Shift 拖曳平移，滾輪縮放，方向鍵移動。',
      loading: '載入模型', failed: '模型載入失敗。請重新整理，或改用支援 WebGL 2 的瀏覽器。',
      north: '北', compass: '指北針，隨視角旋轉',
      hint: '拖曳旋轉，按住 Shift 拖曳平移，滾輪縮放',
      zoom: '縮放', zoomIn: '放大', zoomOut: '縮小',
      reset: '重設<span>視角</span>', resetLabel: '重設視角',
      layers: '點圖例開關圖層',
      buildings: '建物', canopy: '樹冠（2026）', roads: '道路', water: '河流與水體',
      campus: '院區邊界', grid: '3 公尺格線',
      credit: '部分道路及水系 ©',
      metres: (n) => `${n} 公尺`
    }
  };

  const KEY = 'voxcity-lang';
  const parse = (value) => (/^zh/i.test(value || '') ? 'zh' : /^en/i.test(value || '') ? 'en' : null);
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = (value) => { try { localStorage.setItem(KEY, value); } catch { /* storage blocked */ } };

  const i18n = {
    lang: parse(new URLSearchParams(location.search).get('lang')) || parse(saved()) || 'en',
    t(key, ...args) {
      const value = TEXT[this.lang][key];
      return typeof value === 'function' ? value(...args) : value;
    }
  };

  function apply() {
    document.documentElement.lang = i18n.t('htmlLang');
    document.title = i18n.t('pageTitle');
    for (const node of document.querySelectorAll('[data-i18n]')) node.innerHTML = i18n.t(node.dataset.i18n);
    for (const node of document.querySelectorAll('[data-i18n-label]')) node.setAttribute('aria-label', i18n.t(node.dataset.i18nLabel));
    document.getElementById('language').lang = i18n.t('switchLang');
  }

  document.getElementById('language').addEventListener('click', () => {
    i18n.lang = i18n.lang === 'en' ? 'zh' : 'en';
    save(i18n.lang);
    // Keep the address in step, so a copied link opens in the language on screen.
    const url = new URL(location.href);
    if (i18n.lang === 'zh') url.searchParams.set('lang', 'zh-tw'); else url.searchParams.delete('lang');
    history.replaceState(null, '', url);
    apply();
    document.dispatchEvent(new Event('voxcity:language'));
  });

  window.voxI18n = i18n;
  if (i18n.lang !== 'en') apply();
})();
