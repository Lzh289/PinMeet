/**
 * 双主题管理模块
 * - 'pop'    ：波普海报（浓郁明黄底 + 黑框白底，默认）
 * - 'aurora' ：极光光感（暖白磨砂 + 曜石黑）
 */
const KEY = 'app:theme'
const VALID = ['pop', 'aurora']

function getTheme() {
  try {
    const app = typeof getApp === 'function' ? getApp() : null
    if (app && app.globalData && VALID.includes(app.globalData.theme)) {
      return app.globalData.theme
    }
  } catch (e) {}

  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(KEY)
      if (VALID.includes(saved)) return saved
    }
  } catch (e) {}

  return 'pop'
}

function setTheme(theme) {
  const next = VALID.includes(theme) ? theme : 'pop'
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(KEY, next)
    }
  } catch (e) {}

  try {
    const app = typeof getApp === 'function' ? getApp() : null
    if (app && app.globalData) {
      app.globalData.theme = next
    }
  } catch (e) {}

  return next
}

function toggleTheme() {
  return setTheme(getTheme() === 'aurora' ? 'pop' : 'aurora')
}

/** 同步页面下拉背景色与原生导航栏颜色 */
function applyPageChrome(theme, hasNativeNav) {
  const isAurora = theme === 'aurora'
  const bg = isAurora ? '#F5F6F2' : '#FFE066'
  try {
    if (typeof wx !== 'undefined') {
      if (wx.setBackgroundColor) {
        wx.setBackgroundColor({
          backgroundColor: bg,
          backgroundColorTop: bg,
          backgroundColorBottom: bg,
          fail: () => {}
        })
      }
      if (hasNativeNav && wx.setNavigationBarColor) {
        wx.setNavigationBarColor({
          frontColor: '#000000',
          backgroundColor: bg,
          animation: { duration: 200, timingFunc: 'easeIn' },
          fail: () => {}
        })
      }
    }
  } catch (e) {}
}

module.exports = {
  getTheme,
  setTheme,
  toggleTheme,
  applyPageChrome
}
