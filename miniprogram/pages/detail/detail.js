const api = require('../../utils/api')
const { decorate } = require('../../utils/model')
const { getProfile } = require('../../utils/profile')
const { getNavMetrics } = require('../../utils/nav')
const { haptic } = require('../../utils/util')
const { getTheme, applyPageChrome } = require('../../utils/theme')

Page({
  data: {
    nav: getNavMetrics(),
    theme: 'pop',
    canGoBack: true,
    id: '',
    activity: null,
    joined: false,
    isCreator: false,
    inquiryUnread: 0,
    inquiryCount: 0,
    participants: [],
    participantTotal: 0,
    loading: true,
    coverFailed: false,

    showForm: false,
    submitting: false,
    form: {
      name: '',
      phone: '',
      remark: ''
    }
  },

  onLoad(options) {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    const theme = getTheme()
    applyPageChrome(theme, false)
    this.setData({ canGoBack: pages.length > 1, theme })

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
    applyPageChrome(theme, false)
    if (theme !== this.data.theme) {
      this.setData({ theme })
    }
    if (this._loadedOnce && this.data.id) {
      this.load()
    }
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  onNavBack() {
    haptic()
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    if (pages.length > 1) {
      wx.navigateBack()
    } else {
      wx.switchTab({ url: '/pages/index/index' })
    }
  },

  /* ------------------------- 加载 ------------------------- */

  async load() {
    try {
      const res = await api.detail(this.data.id)
      const activity = decorate(res.activity, getTheme())
      const participants = (res.participants || []).map((p) =>
        Object.assign({}, p, { initial: (p.name || '微').slice(0, 1) })
      )

      this._loadedOnce = true
      this.setData({
        activity,
        joined: !!res.joined,
        isCreator: !!res.isCreator,
        inquiryUnread: res.inquiryUnread || 0,
        inquiryCount: res.inquiryCount || 0,
        participants,
        participantTotal: res.participantTotal || 0,
        loading: false
      })
    } catch (err) {
      this._loadedOnce = true
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  onCoverError() {
    this.setData({ coverFailed: true })
  },

  onParticipantAvatarError(e) {
    const index = e.currentTarget.dataset.index
    if (index === undefined) return
    this.setData({ ['participants[' + index + '].avatarUrl']: '' })
  },

  /* ------------------------- 报名 ------------------------- */

  openForm() {
    const act = this.data.activity
    if (!act) return
    haptic()

    if (!act.canJoin) {
      wx.showToast({ title: act.statusText, icon: 'none' })
      return
    }

    const profile = getProfile()
    const name = profile.nickName && profile.nickName !== '微信用户' ? profile.nickName : ''

    this.setData({
      showForm: true,
      form: Object.assign({}, this.data.form, { name: this.data.form.name || name })
    })
  },

  closeForm() {
    if (this.data.submitting) return
    this.setData({ showForm: false })
  },

  noop() {},

  onField(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  async submit() {
    const { name, phone } = this.data.form
    if (!name || !name.trim()) {
      wx.showToast({ title: '请填写姓名', icon: 'none' })
      return
    }
    if (phone && !/^1[3-9]\d{9}$/.test(phone.trim())) {
      wx.showToast({ title: '手机号格式不正确', icon: 'none' })
      return
    }

    haptic()
    this.setData({ submitting: true })
    try {
      const profile = getProfile()
      await api.join({
        id: this.data.id,
        name: name.trim(),
        phone: (phone || '').trim(),
        remark: (this.data.form.remark || '').trim(),
        avatarUrl: profile.avatarUrl || ''
      })

      getApp().globalData.dirty = true
      this.setData({ showForm: false, submitting: false })
      wx.showToast({ title: '报名成功', icon: 'success' })
      this.load()
    } catch (err) {
      this.setData({ submitting: false })
      wx.showToast({ title: err.message || '报名失败', icon: 'none' })
    }
  },

  /* ------------------------- 取消报名 ------------------------- */

  cancelJoin() {
    haptic()
    wx.showModal({
      title: '取消报名',
      content: '确定要取消这次活动的报名吗？名额会释放给其他人。',
      confirmColor: '#EF4444',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.cancel(this.data.id)
          getApp().globalData.dirty = true
          wx.showToast({ title: '已取消报名', icon: 'none' })
          this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '操作失败', icon: 'none' })
        }
      }
    })
  },

  /* ------------------------- 群 ------------------------- */

  goChat() {
    haptic()
    wx.navigateTo({ url: `/pages/chat/chat?id=${this.data.id}` })
  },

  previewQrcode() {
    const act = this.data.activity
    if (!act || !act.groupQrcode) {
      wx.showToast({ title: '群二维码还没上传', icon: 'none' })
      return
    }
    haptic()

    if (!api.isCloud()) {
      wx.previewImage({ urls: [act.groupQrcode] })
      return
    }

    wx.showLoading({ title: '加载中', mask: true })
    wx.cloud
      .getTempFileURL({ fileList: [act.groupQrcode] })
      .then((res) => {
        wx.hideLoading()
        const item = res.fileList && res.fileList[0]
        if (item && item.tempFileURL) {
          wx.previewImage({ urls: [item.tempFileURL] })
        } else {
          wx.showToast({ title: '二维码加载失败', icon: 'none' })
        }
      })
      .catch(() => {
        wx.hideLoading()
        wx.showToast({ title: '二维码加载失败', icon: 'none' })
      })
  },

  /* ------------------------- 跳转 / 分享 ------------------------- */

  goParticipants() {
    haptic()
    wx.navigateTo({ url: `/pages/participants/participants?id=${this.data.id}` })
  },

  goInquiry() {
    if (!this.data.id) return
    haptic()
    if (this.data.isCreator) {
      wx.navigateTo({ url: `/pages/inquiries/inquiries?id=${this.data.id}` })
    } else {
      wx.navigateTo({ url: `/pages/chat/chat?id=${this.data.id}&mode=inquiry` })
    }
  },

  onShareAppMessage() {
    const act = this.data.activity
    return {
      title: act ? act.title : '来看看这个活动',
      path: `/pages/detail/detail?id=${this.data.id}`
    }
  }
})
