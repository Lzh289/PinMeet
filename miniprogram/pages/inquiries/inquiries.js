const api = require('../../utils/api')
const { timeAgo } = require('../../utils/util')
const { getTheme, applyPageChrome } = require('../../utils/theme')

Page({
  data: {
    theme: 'pop',
    id: '',
    title: '',
    list: [],
    total: 0,
    unreadTotal: 0,
    loading: true
  },

  onLoad(options) {
    const theme = getTheme()
    applyPageChrome(theme, true)
    this.setData({ theme })

    if (!options || !options.id) {
      wx.showToast({ title: '缺少活动 ID', icon: 'none' })
      this.setData({ loading: false })
      return
    }
    this.setData({ id: options.id })
    this.load()
  },

  onShow() {
    const theme = getTheme()
    applyPageChrome(theme, true)
    if (theme !== this.data.theme) this.setData({ theme })
    if (this._loadedOnce && this.data.id) {
      this.load()
    }
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    try {
      const res = await api.myInquiries({ activityId: this.data.id })
      const list = (res.list || []).map((item) =>
        Object.assign({}, item, {
          initial: (item.peerName || '咨').slice(0, 1),
          timeText: item.lastTime ? timeAgo(item.lastTime) : ''
        })
      )

      this._loadedOnce = true
      this.setData({
        list,
        total: res.total || list.length,
        unreadTotal: res.unreadTotal || 0,
        title: res.activityTitle || '',
        loading: false
      })
    } catch (err) {
      this._loadedOnce = true
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  onAvatarError(e) {
    const index = e.currentTarget.dataset.index
    if (index === undefined) return
    this.setData({ ['list[' + index + '].peerAvatar']: '' })
  },

  goChat(e) {
    const inquiryId = e.currentTarget.dataset.id
    if (!inquiryId || !this.data.id) return
    wx.navigateTo({
      url: `/pages/chat/chat?id=${this.data.id}&mode=inquiry&inquiryId=${inquiryId}`
    })
  }
})
