const api = require('../../utils/api')
const { formatDateTime } = require('../../utils/util')
const { getTheme, applyPageChrome } = require('../../utils/theme')

Page({
  data: {
    theme: 'pop',
    id: '',
    title: '',
    list: [],
    total: 0,
    isCreator: false,
    loading: true
  },

  onLoad(options) {
    const theme = getTheme()
    applyPageChrome(theme, true)
    this.setData({ theme })

    if (!options || !options.id) {
      wx.showToast({ title: '缺少活动 ID', icon: 'none' })
      return
    }
    this.setData({ id: options.id })
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    try {
      const res = await api.participants(this.data.id)

      const list = (res.list || []).map((item, index) => ({
        ...item,
        index: index + 1,
        initial: (item.name || '微').slice(0, 1),
        timeText: formatDateTime(item.createdAt),
        isMe: !!item.isMe
      }))

      this.setData({
        list,
        total: res.total || list.length,
        isCreator: !!res.isCreator,
        title: (res.activity && res.activity.title) || '',
        loading: false
      })
    } catch (err) {
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  onAvatarError(e) {
    const index = e.currentTarget.dataset.index
    if (index === undefined) return
    this.setData({ ['list[' + index + '].avatarUrl']: '' })
  }
})
