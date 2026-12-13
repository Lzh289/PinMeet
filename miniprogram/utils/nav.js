/**
 * 自定义导航栏度量工具
 * 自动对齐微信右上角原生胶囊按钮，兼容真机、开发者工具与无 wx 环境的单测。
 */
function getNavMetrics() {
  let statusBarHeight = 44
  let windowWidth = 375

  try {
    if (typeof wx !== 'undefined') {
      if (wx.getWindowInfo) {
        const win = wx.getWindowInfo()
        if (win && win.statusBarHeight) statusBarHeight = win.statusBarHeight
        if (win && win.windowWidth) windowWidth = win.windowWidth
      } else if (wx.getSystemInfoSync) {
        const sys = wx.getSystemInfoSync()
        if (sys && sys.statusBarHeight) statusBarHeight = sys.statusBarHeight
        if (sys && sys.windowWidth) windowWidth = sys.windowWidth
      }
    }
  } catch (e) {}

  let navBarHeight = 44
  let capsuleRightPadding = 96

  try {
    if (typeof wx !== 'undefined' && wx.getMenuButtonBoundingClientRect) {
      const rect = wx.getMenuButtonBoundingClientRect()
      if (rect && rect.height && rect.top >= statusBarHeight) {
        navBarHeight = (rect.top - statusBarHeight) * 2 + rect.height
        capsuleRightPadding = Math.max(92, windowWidth - rect.left + 12)
      }
    }
  } catch (e) {}

  return {
    statusBarHeight,
    navBarHeight,
    totalNavHeight: statusBarHeight + navBarHeight,
    capsuleRightPadding
  }
}

module.exports = {
  getNavMetrics
}
