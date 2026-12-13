const { haptic } = require('../utils/util')
const { getTheme } = require('../utils/theme')

const TABS = [
  { index: 0, pagePath: '/pages/index/index', text: '探索' },
  { index: 1, pagePath: '/pages/create/create', text: '发起' },
  { index: 2, pagePath: '/pages/mine/mine', text: '我的' }
]

Component({
  data: {
    selected: 0,
    unread: 0,
    theme: 'pop'
  },

  lifetimes: {
    attached() {
      let selected = 0
      try {
        const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
        const cur = pages.length ? '/' + pages[pages.length - 1].route : ''
        const found = TABS.find((t) => t.pagePath === cur)
        if (found) selected = found.index
      } catch (e) {}
      const app = typeof getApp === 'function' ? getApp() : null
      this.setData({
        selected,
        theme: getTheme(),
        unread: (app && app.globalData && app.globalData.unreadCount) || 0
      })
    }
  },

  methods: {
    onSwitch(e) {
      const idx = Number(e.currentTarget.dataset.index)
      const tab = TABS[idx]
      if (!tab) return
      haptic()
      if (idx === this.data.selected) return
      wx.switchTab({ url: tab.pagePath })
    }
  }
})
