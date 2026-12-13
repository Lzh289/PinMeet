const api = require('../../utils/api')
const config = require('../../config')
const { decorate } = require('../../utils/model')
const locationUtil = require('../../utils/location')
const { getNavMetrics } = require('../../utils/nav')
const { haptic } = require('../../utils/util')
const { getTheme, toggleTheme, applyPageChrome } = require('../../utils/theme')

const STATUS_TABS = [
  { key: 'ongoing', name: '未结束' },
  { key: 'ended', name: '已结束' },
  { key: 'all', name: '全部' }
]

Page({
  data: {
    nav: getNavMetrics(),
    theme: 'pop',
    categories: config.categories,
    category: 'all',
    statusTabs: STATUS_TABS,
    status: 'ongoing',
    statusIndex: 0,
    keyword: '',
    list: [],
    total: 0,
    page: 0,
    pageSize: config.pageSize,
    hasMore: true,
    loading: false,
    loaded: false,

    // 定位
    located: false,
    locating: false,
    latitude: 0,
    longitude: 0
  },

  onLoad() {
    const theme = getTheme()
    this.setData({ theme })
    applyPageChrome(theme, false)

    const cached = locationUtil.getCached(false)
    if (cached) {
      this.setData({
        located: true,
        latitude: cached.latitude,
        longitude: cached.longitude
      })
      this.refresh()
      return
    }

    this.refresh()

    // 若之前已授权过定位但缓存过期，静默刷新坐标（不弹窗打扰）
    wx.getSetting({
      success: (setting) => {
        if (setting.authSetting && setting.authSetting['scope.userFuzzyLocation'] === true) {
          locationUtil
            .requestLocation(true)
            .then((loc) => {
              this.setData({
                located: true,
                latitude: loc.latitude,
                longitude: loc.longitude
              })
              this.refresh()
            })
            .catch(() => {})
        }
      }
    })
  },

  onShow() {
    const app = getApp()
    const theme = getTheme()
    applyPageChrome(theme, false)

    if (theme !== this.data.theme) {
      const list = (this.data.list || []).map((item) => decorate(item, theme))
      this.setData({ theme, list })
    }

    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 0,
        theme,
        unread: (app && app.globalData && app.globalData.unreadCount) || 0
      })
    }
    if (app && app.globalData && app.globalData.dirty) {
      app.globalData.dirty = false
      this.refresh()
    }
  },

  onToggleTheme() {
    haptic()
    const next = toggleTheme()
    const list = (this.data.list || []).map((item) => decorate(item, next))
    this.setData({ theme: next, list })
    applyPageChrome(next, false)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ theme: next })
    }
    wx.showToast({
      title: next === 'aurora' ? '已切换：极光光感' : '已切换：波普海报',
      icon: 'none',
      duration: 1200
    })
  },

  onPullDownRefresh() {
    this.clearSearchTimer()
    this.refresh().then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    this.fetch(false)
  },

  onUnload() {
    this.clearSearchTimer()
  },

  clearSearchTimer() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer)
      this.searchTimer = null
    }
  },

  /* ------------------------- 列表 ------------------------- */

  refresh() {
    this.setData({ page: 0, hasMore: true })
    return this.fetch(true)
  },

  async fetch(reset) {
    // 加载更多时忽略重复触发；重置（切换筛选/下拉刷新）允许打断进行中的请求
    if (!reset && (this.data.loading || !this.data.hasMore)) return

    const seq = (this._reqSeq = (this._reqSeq || 0) + 1)
    this.setData({ loading: true })
    const page = reset ? 0 : this.data.page

    try {
      const res = await api.list({
        keyword: this.data.keyword,
        category: this.data.category,
        status: this.data.status,
        page,
        pageSize: this.data.pageSize,
        latitude: this.data.located ? this.data.latitude : 0,
        longitude: this.data.located ? this.data.longitude : 0
      })

      if (seq !== this._reqSeq) return

      const rows = (res.list || []).map((item) => decorate(item, this.data.theme))
      const meta = {
        total: res.total || 0,
        page: page + 1,
        hasMore: !!res.hasMore,
        loaded: true
      }

      if (reset) {
        this.setData(Object.assign({ list: rows }, meta))
      } else if (rows.length) {
        const patch = Object.assign({}, meta)
        const base = this.data.list.length
        rows.forEach((row, i) => {
          patch['list[' + (base + i) + ']'] = row
        })
        this.setData(patch)
      } else {
        this.setData(meta)
      }
    } catch (err) {
      if (seq !== this._reqSeq) return
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
      this.setData({ loaded: true })
    } finally {
      if (seq === this._reqSeq) this.setData({ loading: false })
    }
  },

  /* ------------------------- 筛选 ------------------------- */

  onCategory(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.category) return
    haptic()
    this.setData({ category: key })
    this.refresh()
  },

  onStatus(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.status) return
    const idx = STATUS_TABS.findIndex((t) => t.key === key)
    haptic()
    this.setData({ status: key, statusIndex: idx >= 0 ? idx : 0 })
    this.refresh()
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value })
    this.clearSearchTimer()
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null
      this.refresh()
    }, 350)
  },

  clearKeyword() {
    haptic()
    this.clearSearchTimer()
    this.setData({ keyword: '' })
    this.refresh()
  },

  /* ------------------------- 定位 ------------------------- */

  onLocate() {
    if (this.data.locating) return
    haptic()
    this.setData({ locating: true })

    locationUtil
      .requestLocation(true)
      .then((loc) => {
        this.setData({
          located: true,
          locating: false,
          latitude: loc.latitude,
          longitude: loc.longitude
        })
        wx.showToast({ title: '已定位，优先显示附近活动', icon: 'none' })
        this.refresh()
      })
      .catch(() => {
        this.setData({ locating: false })
        wx.showToast({ title: '没有拿到位置权限', icon: 'none' })
      })
  },

  /* ------------------------- 跳转 ------------------------- */

  onCardTap(e) {
    const id = e && e.detail && e.detail.id
    if (!id) return
    haptic()
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  },

  goCreate() {
    haptic()
    wx.switchTab({ url: '/pages/create/create' })
  }
})
