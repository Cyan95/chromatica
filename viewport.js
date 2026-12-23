/* CHROMATICA · 横屏控制
 * 手机默认锁定横屏：竖屏视口下用 CSS 旋转成横屏；设备本身转到横屏时用原生横屏布局。
 * 顶栏横屏按钮切换「锁定横屏 / 跟随手机方向」：取消锁定后手机竖屏即竖排、横屏即横排。
 * 选择保存在 localStorage 的 chromatica:orientation 中；桌面浏览器不干预。
 */
(() => {
  const root = document.documentElement;
  const btn = document.getElementById('orientBtn');
  const KEY = 'chromatica:orientation';
  const ua = navigator.userAgent || '';
  const mqCoarse = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
  const mqPortrait = window.matchMedia ? window.matchMedia('(orientation: portrait)') : null;

  function isHandheld() {
    if (!mqCoarse || !mqCoarse.matches) {
      if (!/Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua)) return false;
      if (/WindowsWechat|MacWechat/i.test(ua)) return false;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    return Math.min(w, h) <= 860;
  }

  function isPortrait() {
    return window.innerHeight > window.innerWidth;
  }

  function readMode() {
    try {
      const stored = window.localStorage.getItem(KEY);
      if (stored === 'landscape' || stored === 'auto') return stored;
    } catch (err) { /* 隐私模式下走默认值 */ }
    // 手机默认横屏；桌面 / 大屏默认跟随窗口方向
    return isHandheld() ? 'landscape' : 'auto';
  }

  function writeMode(mode) {
    try { window.localStorage.setItem(KEY, mode); }
    catch (err) { /* 隐私模式或禁用存储时仅本次会话生效 */ }
  }

  let mode = readMode();
  let lastForce = null;

  function sync() {
    const locked = mode === 'landscape';
    // 只有「已锁定 + 当前视口是竖屏 + 手机/小屏设备」才需要 CSS 旋转；
    // 设备本身已横屏（或大屏设备）时直接用原生布局。
    const force = locked && isHandheld() && isPortrait();

    root.classList.toggle('force-landscape', force);
    root.classList.toggle('orient-locked', locked);

    if (btn) {
      btn.hidden = !isHandheld();
      btn.classList.toggle('is-active', locked);
      btn.setAttribute('aria-pressed', String(locked));
      const label = locked
        ? '已锁定横屏（点按恢复跟随手机方向）'
        : '锁定横屏（横屏显示）';
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }

    const changed = lastForce !== null && lastForce !== force;
    lastForce = force;
    // 旋转切换后布局尺寸变了，但 window 的 resize 不一定会触发：
    // 主动通知页面脚本（画布尺寸、读数缩放、说明页滚动提示）。
    if (changed) window.dispatchEvent(new Event('resize'));
  }

  function setMode(next) {
    mode = next;
    writeMode(mode);
    sync();
  }

  if (btn) {
    btn.addEventListener('click', () => {
      setMode(mode === 'landscape' ? 'auto' : 'landscape');
      btn.blur();
    });
  }

  window.addEventListener('resize', sync, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(sync, 120));
  if (mqPortrait) {
    if (mqPortrait.addEventListener) mqPortrait.addEventListener('change', sync);
    else if (mqPortrait.addListener) mqPortrait.addListener(sync);
  }
  window.addEventListener('storage', (event) => {
    if (event.key === KEY) { mode = readMode(); sync(); }
  });

  sync();
})();
