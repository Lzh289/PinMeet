const api = require('../../utils/api')
const config = require('../../config')
const { toTimestamp, dayOffsetStr, haptic } = require('../../utils/util')
const { getProfile } = require('../../utils/profile')
const { getGradients, CATEGORY_NAMES, CATEGORY_ACCENTS } = require('../../utils/model')
const { getTheme, applyPageChrome } = require('../../utils/theme')

const CATEGORY_OPTIONS = config.categories
  .filter((c) => c.key !== 'all')
  .map((c) => Object.assign({}, c, { accent: CATEGORY_ACCENTS[c.key] || '#0F172A' }))

function defaultForm() {
  return {
    title: '',
    category: 'lecture',
    location: '',
    latitude: 0,
    longitude: 0,
    cover: '',
    organizer: '',
    capacity: '',
    description: '',
    startDate: dayOffsetStr(1),
    startTime: '14:00',
    endDate: dayOffsetStr(1),
    endTime: '16:00',
    deadlineDate: dayOffsetStr(1),
    deadlineTime: '12:00',

    // 可见范围（米），0 = 不限
    visibilityRadius: 0,
    // 群形式：none / qrcode / chat
    groupType: 'none',
    groupQrcode: ''
  }
}

Page({
  data: {
    theme: 'pop',
    categories: CATEGORY_OPTIONS,
    visibilityOptions: config.visibilityOptions,
    groupOptions: config.groupOptions,
    visibilityHint: '所有用户都能在活动广场看到这场活动',
    previewGradient: getGradients('pop').lecture,
    previewCategoryName: CATEGORY_NAMES.lecture,
    radiusLevel: 0,
    form: defaultForm(),
    submitting: false
  },

  onShow() {
    const app = getApp()
    const theme = getTheme()
    applyPageChrome(theme, true)

    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 1,
        theme,
        unread: (app && app.globalData && app.globalData.unreadCount) || 0
      })
    }

    // 从「发布成功 -> 详情页」返回时清空表单，避免重复提交
    if (this.submitted) {
      this.submitted = false
      const grads = getGradients(theme)
      this.setData({
        theme,
        form: defaultForm(),
        visibilityHint: '所有用户都能在活动广场看到这场活动',
        previewGradient: grads.lecture,
        previewCategoryName: CATEGORY_NAMES.lecture,
        radiusLevel: 0,
        submitting: false
      })
      return
    }

    if (theme !== this.data.theme) {
      const grads = getGradients(theme)
      this.setData({
        theme,
        previewGradient: grads[this.data.form.category] || grads.other
      })
    }

    // Tab 页跨天驻留且尚未编辑时，若默认开始时间已过期则顺延到明天
    const f = this.data.form
    if (!f.title && !f.location && !f.description && toTimestamp(f.startDate, f.startTime) <= Date.now()) {
      const tomorrow = dayOffsetStr(1)
      this.setData({
        'form.startDate': tomorrow,
        'form.endDate': tomorrow,
        'form.deadlineDate': tomorrow
      })
    }
  },

  onField(e) {
    const field = e.currentTarget.dataset.field
    const value = e.detail.value
    const patch = { ['form.' + field]: value }
    if (field === 'location' && !String(value || '').trim() && (this.data.form.latitude || this.data.form.longitude)) {
      patch['form.latitude'] = 0
      patch['form.longitude'] = 0
    }
    this.setData(patch)
  },

  clearGeo() {
    haptic()
    this.setData({
      'form.latitude': 0,
      'form.longitude': 0
    })
  },

  onPicker(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onCategory(e) {
    const key = e.currentTarget.dataset.key
    const grads = getGradients(this.data.theme)
    haptic()
    this.setData({
      'form.category': key,
      previewGradient: grads[key] || grads.other,
      previewCategoryName: CATEGORY_NAMES[key] || '其他'
    })
  },

  onVisibility(e) {
    const value = Number(e.currentTarget.dataset.value) || 0
    const idx = config.visibilityOptions.findIndex((o) => o.value === value)
    const hint = value > 0
      ? `仅距离活动地点 ${value >= 1000 ? value / 1000 + ' 公里' : value + ' 米'} 内的用户可见`
      : '所有用户都能在活动广场看到这场活动'

    haptic()
    this.setData({
      'form.visibilityRadius': value,
      visibilityHint: hint,
      radiusLevel: idx > 0 ? idx : 0
    })
  },

  onGroupType(e) {
    const value = e.currentTarget.dataset.value
    haptic()
    const patch = { 'form.groupType': value }
    if (value !== 'qrcode') patch['form.groupQrcode'] = ''
    this.setData(patch)
  },

  /* ------------------------- 图片上传 ------------------------- */

  uploadImage(filePath, dir, onSuccess) {
    if (!api.isCloud()) {
      onSuccess(filePath)
      return
    }

    wx.showLoading({ title: '上传中', mask: true })
    wx.cloud
      .uploadFile({
        cloudPath: `${dir}/${Date.now()}-${Math.floor(Math.random() * 1000)}.jpg`,
        filePath
      })
      .then((up) => {
        wx.hideLoading()
        onSuccess(up.fileID)
      })
      .catch(() => {
        wx.hideLoading()
        wx.showToast({ title: '图片上传失败', icon: 'none' })
      })
  },

  chooseCover() {
    haptic()
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        this.uploadImage(res.tempFiles[0].tempFilePath, 'covers', (url) => {
          this.setData({ 'form.cover': url })
        })
      }
    })
  },

  removeCover() {
    haptic()
    this.setData({ 'form.cover': '' })
  },

  chooseGroupQrcode() {
    haptic()
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        this.uploadImage(res.tempFiles[0].tempFilePath, 'qrcodes', (url) => {
          this.setData({ 'form.groupQrcode': url })
        })
      }
    })
  },

  removeGroupQrcode() {
    haptic()
    this.setData({ 'form.groupQrcode': '' })
  },

  /* ------------------------- 地点 ------------------------- */

  chooseLocation() {
    haptic()
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          'form.location': res.name || res.address || '',
          'form.latitude': res.latitude || 0,
          'form.longitude': res.longitude || 0
        })
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') >= 0) return
        wx.showToast({ title: '暂时无法选点，可以直接手填地点', icon: 'none' })
      }
    })
  },

  /* ------------------------- 提交 ------------------------- */

  validate() {
    const f = this.data.form
    if (!f.title.trim()) return '请填写活动名称'

    const start = toTimestamp(f.startDate, f.startTime)
    const end = toTimestamp(f.endDate, f.endTime)
    const deadline = toTimestamp(f.deadlineDate, f.deadlineTime)

    if (!start) return '请选择活动开始时间'
    if (start <= Date.now()) return '活动开始时间要晚于现在'
    if (end <= start) return '结束时间要晚于开始时间'
    if (deadline > start) return '报名截止时间不能晚于活动开始时间'

    if (f.capacity !== '') {
      const cap = Number(f.capacity)
      if (!Number.isInteger(cap) || cap < 1) return '人数上限请填写大于 0 的整数，不限制请留空'
    }

    if (f.visibilityRadius > 0 && !f.latitude) {
      return '设置了可见范围，请先用「地图选点」定位活动地点'
    }

    if (f.groupType === 'qrcode' && !f.groupQrcode) {
      return '请上传微信群二维码'
    }

    return ''
  },

  async submit() {
    if (this.data.submitting) return

    const message = this.validate()
    if (message) {
      wx.showToast({ title: message, icon: 'none' })
      return
    }

    haptic()
    const f = this.data.form
    const profile = getProfile()
    this.setData({ submitting: true })
    wx.showLoading({ title: '正在生成票券', mask: true })

    try {
      const res = await api.create({
        title: f.title.trim(),
        category: f.category,
        location: f.location.trim(),
        cover: f.cover,
        organizer: f.organizer.trim(),
        creatorName: profile.nickName,
        capacity: f.capacity === '' ? 0 : Number(f.capacity),
        description: f.description.trim(),
        startTime: toTimestamp(f.startDate, f.startTime),
        endTime: toTimestamp(f.endDate, f.endTime),
        signupDeadline: toTimestamp(f.deadlineDate, f.deadlineTime),

        geo:
          f.latitude && f.longitude
            ? { latitude: f.latitude, longitude: f.longitude }
            : null,
        visibilityRadius: Number(f.visibilityRadius) || 0,
        groupType: f.groupType,
        groupQrcode: f.groupQrcode
      })

      wx.hideLoading()
      getApp().globalData.dirty = true
      this.submitted = true
      wx.showToast({ title: '发布成功', icon: 'success' })

      setTimeout(() => {
        wx.navigateTo({
          url: `/pages/detail/detail?id=${res.activity._id}`,
          fail: () => {
            this.submitted = false
            this.setData({ submitting: false })
            wx.switchTab({ url: '/pages/index/index' })
          }
        })
      }, 700)
    } catch (err) {
      wx.hideLoading()
      this.setData({ submitting: false })
      wx.showToast({ title: err.message || '发布失败', icon: 'none' })
    }
  }
})
