const api = require('../../utils/api')
const { decorate } = require('../../utils/model')
const { getProfile, saveProfile } = require('../../utils/profile')
const { timeAgo, haptic } = require('../../utils/util')
const { getNavMetrics } = require('../../utils/nav')
const { getTheme, setTheme, applyPageChrome } = require('../../utils/theme')

const TAB_KEYS = ['joined', 'created', 'inquiries']

Page({
  data: {
    nav: getNavMetrics(),
    theme: 'pop',
    profile: { nickName: '微信用户', avatarUrl: '' },
    initial: '微',
    tab: 'joined',
    tabIndex: 0,
    current: [],
    created: [],
    joined: [],
    inquiries: [],
    inquiryUnread: 0,
    counts: { created: 0, joined: 0, inquiries: 0 },
    loading: true
  },

  onShow() {
    const theme = getTheme()
    applyPageChrome(theme, false)
    if (theme !== this.data.theme) {
      this.setData({ theme })
    }
    this.syncTabBar(undefined, theme)
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  syncTabBar(unreadOverride, themeOverride) {
    const app = getApp()
    const unread =
      typeof unreadOverride === 'number'
        ? unreadOverride
        : (app && app.globalData && app.globalData.unreadCount) || 0
    const theme = themeOverride || this.data.theme || getTheme()
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2, unread, theme })
    }
  },

  onSelectTheme(e) {
    const target = e.currentTarget.dataset.theme
    if (!target || target === this.data.theme) return
    haptic()
    const next = setTheme(target)
    const created = (this.data.created || []).map((item) => decorate(item, next))
    const joined = (this.data.joined || []).map((item) => decorate(item, next))
    const current = this.pickCurrent(this.data.tab, created, joined, this.data.inquiries)
    this.setData({ theme: next, created, joined, current })
    applyPageChrome(next, false)
    this.syncTabBar(undefined, next)
    wx.showToast({
      title: next === 'aurora' ? '已切换：极光光感' : '已切换：波普海报',
      icon: 'none',
      duration: 1200
    })
  },

  pickCurrent(tab, created, joined, inquiries) {
    if (tab === 'created') return created
    if (tab === 'inquiries') return inquiries
    return joined
  },

  async load() {
    const profile = getProfile()
    const initial = (profile.nickName || '微').slice(0, 1)

    try {
      const [createdRes, joinedRes, inqRes] = await Promise.all([
        api.myCreated(),
        api.myJoined(),
        api.myInquiries()
      ])
      const activeTheme = getTheme()
      const created = (createdRes.list || []).map((item) => decorate(item, activeTheme))
      const joined = (joinedRes.list || []).map((item) => decorate(item, activeTheme))
      const inquiries = (inqRes.list || []).map((item) =>
        Object.assign({}, item, {
          initial: (item.peerName || '咨').slice(0, 1),
          timeText: item.lastTime ? timeAgo(item.lastTime) : ''
        })
      )
      const unreadTotal = inqRes.unreadTotal || 0
      const current = this.pickCurrent(this.data.tab, created, joined, inquiries)

      const app = getApp()
      if (app && app.globalData) {
        app.globalData.unreadCount = unreadTotal
      }
      this.syncTabBar(unreadTotal, activeTheme)

      this.setData({
        profile,
        initial,
        created,
        joined,
        inquiries,
        current,
        inquiryUnread: unreadTotal,
        counts: {
          created: createdRes.total || created.length,
          joined: joinedRes.total || joined.length,
          inquiries: inqRes.total || inquiries.length
        },
        loading: false
      })
    } catch (err) {
      this.setData({ profile, initial, loading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (!tab || tab === this.data.tab) return
    const idx = TAB_KEYS.indexOf(tab)
    haptic()
    const current = this.pickCurrent(tab, this.data.created, this.data.joined, this.data.inquiries)
    this.setData({ tab, tabIndex: idx >= 0 ? idx : 0, current })
  },

  /* ------------------------- 资料 ------------------------- */

  onChooseAvatar(e) {
    const tempPath = e.detail.avatarUrl
    if (!tempPath) return

    if (!api.isCloud()) {
      this.updateProfile({ avatarUrl: tempPath })
      return
    }

    wx.showLoading({ title: '上传中', mask: true })
    wx.cloud
      .uploadFile({
        cloudPath: `avatars/${Date.now()}-${Math.floor(Math.random() * 1000)}.jpg`,
        filePath: tempPath
      })
      .then((res) => {
        wx.hideLoading()
        this.updateProfile({ avatarUrl: res.fileID })
      })
      .catch(() => {
        wx.hideLoading()
        wx.showToast({ title: '头像上传失败，请重试', icon: 'none' })
      })
  },

  onProfileAvatarError() {
    this.setData({ 'profile.avatarUrl': '' })
  },

  onPeerAvatarError(e) {
    const index = e.currentTarget.dataset.index
    if (index === undefined) return
    this.setData({
      ['inquiries[' + index + '].peerAvatar']: '',
      ['current[' + index + '].peerAvatar']: ''
    })
  },

  onNickChange(e) {
    const nickName = (e.detail.value || '').trim()
    if (!nickName || nickName === this.data.profile.nickName) return
    this.updateProfile({ nickName })
  },

  updateProfile(patch) {
    const next = saveProfile(Object.assign({}, this.data.profile, patch))
    this.setData({
      profile: next,
      initial: (next.nickName || '微').slice(0, 1)
    })
    wx.showToast({ title: '已保存', icon: 'none' })
  },

  /* ------------------------- 跳转 ------------------------- */

  goDetail(e) {
    haptic()
    wx.navigateTo({
      url: `/pages/detail/detail?id=${e.currentTarget.dataset.id}`
    })
  },

  goInquiryChat(e) {
    const { id, activityId } = e.currentTarget.dataset
    if (!activityId) return
    haptic()
    wx.navigateTo({
      url: `/pages/chat/chat?id=${activityId}&mode=inquiry&inquiryId=${id || ''}`
    })
  },

  goIndex() {
    haptic()
    wx.switchTab({ url: '/pages/index/index' })
  }
})
