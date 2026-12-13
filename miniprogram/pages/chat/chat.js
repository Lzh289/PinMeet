const api = require('../../utils/api')
const { decorate: decorateActivity } = require('../../utils/model')
const { getProfile } = require('../../utils/profile')
const { formatClock } = require('../../utils/util')
const { getTheme, applyPageChrome } = require('../../utils/theme')

const POLL_INTERVAL = 3000

Page({
  data: {
    theme: 'pop',
    id: '',
    mode: 'group', // 'group' | 'inquiry'
    inquiryId: '',
    isCreator: false,
    userJoined: false,
    peerName: '',
    activity: null,

    list: [],
    input: '',
    sending: false,
    loading: true,
    error: '',
    myOpenid: '',
    scrollInto: ''
  },

  onLoad(options) {
    const theme = getTheme()
    applyPageChrome(theme, true)
    this.setData({ theme })

    if (!options || !options.id) {
      this.setData({ loading: false, error: '缺少活动 ID' })
      return
    }
    const mode = options.mode === 'inquiry' ? 'inquiry' : 'group'
    const inquiryId = options.inquiryId || ''

    if (mode === 'inquiry') {
      wx.setNavigationBarTitle({ title: '活动咨询' })
    }

    this.setData({ id: options.id, mode, inquiryId })
    this.initLoad()
  },

  onShow() {
    this._hidden = false
    const theme = getTheme()
    applyPageChrome(theme, true)
    if (theme !== this.data.theme) this.setData({ theme })
    if (this._inited && this.data.id && !this.data.error && !this.timer) {
      this.poll()
      this.startPolling()
    }
  },

  onHide() {
    this._hidden = true
    this.stopPolling()
  },

  onUnload() {
    this._hidden = true
    this.stopPolling()
  },

  /* ------------------------- 消息 ------------------------- */

  decorate(message, myOpenid) {
    const mine = typeof message.mine === 'boolean' ? message.mine : message.openid === myOpenid
    const roleTag =
      this.data.mode === 'inquiry' && !mine && message.senderRole === 'creator' ? '发起人' : ''
    return Object.assign({}, message, {
      mine,
      roleTag,
      initial: (message.name || '成').slice(0, 1),
      timeText: formatClock(message.createdAt)
    })
  },

  async initLoad() {
    await this.load()
    this._inited = true
    if (!this.data.error && !this._hidden) {
      this.startPolling()
    }
  },

  async load() {
    this.loadingInFlight = true
    try {
      const isInquiry = this.data.mode === 'inquiry'
      const res = isInquiry
        ? await api.inquiryMessages({
            activityId: this.data.id,
            inquiryId: this.data.inquiryId,
            since: 0
          })
        : await api.messages(this.data.id, 0)

      const myOpenid = res.openid || ''
      const rows = (res.list || []).map((m) => this.decorate(m, myOpenid))
      const last = rows[rows.length - 1]

      this.reading = false

      const patch = {
        list: rows,
        myOpenid,
        loading: false,
        error: '',
        scrollInto: last ? 'msg-' + last._id : ''
      }

      if (isInquiry) {
        patch.inquiryId = res.inquiryId || this.data.inquiryId
        patch.isCreator = !!res.isCreator
        patch.userJoined = !!res.userJoined
        patch.peerName = res.peerName || ''
        patch.activity = res.activity ? decorateActivity(res.activity, getTheme()) : null
        wx.setNavigationBarTitle({
          title: res.peerName ? '咨询 · ' + res.peerName : '活动咨询'
        })
      }

      this.setData(patch)
    } catch (err) {
      this.setData({
        loading: false,
        error: err.message || (this.data.mode === 'inquiry' ? '暂时无法进入咨询' : '暂时无法进入群聊')
      })
      this.stopPolling()
    } finally {
      this.loadingInFlight = false
    }
  },

  /** 轮询增量消息 */
  async poll() {
    if (this.polling || this.loadingInFlight || this.data.error) return
    this.polling = true

    try {
      const last = this.data.list[this.data.list.length - 1]
      const since = last ? last.createdAt : 0
      const isInquiry = this.data.mode === 'inquiry'

      const res = isInquiry
        ? await api.inquiryMessages({
            activityId: this.data.id,
            inquiryId: this.data.inquiryId,
            since
          })
        : await api.messages(this.data.id, since)

      const extra = {}
      if (isInquiry && typeof res.userJoined === 'boolean' && res.userJoined !== this.data.userJoined) {
        extra.userJoined = res.userJoined
      }

      if (res.list && res.list.length) {
        const myOpenid = res.openid || this.data.myOpenid
        const rows = res.list.map((m) => this.decorate(m, myOpenid))
        const tail = rows[rows.length - 1]

        extra.myOpenid = myOpenid
        // 用户正在往上翻历史时不要强行拽回底部
        if (!this.reading) extra.scrollInto = 'msg-' + tail._id
        this.appendMessages(rows, extra)
      } else if (Object.keys(extra).length) {
        this.setData(extra)
      }
    } catch (err) {
      // 轮询失败先静默，下一轮再试
    } finally {
      this.polling = false
    }
  },

  /** 记录用户是否正在往上翻历史（scrollTop 变小说明在往回翻） */
  onScroll(e) {
    const top = e.detail.scrollTop
    if (this.lastScrollTop != null && top < this.lastScrollTop - 8) {
      this.reading = true
    }
    this.lastScrollTop = top
  },

  onScrollToLower() {
    this.reading = false
  },

  /**
   * 追加消息（按 _id 去重，避免 send 与 poll 竞态导致同一条消息渲染两次）
   * 即使去重后无新增消息，也会照常应用 extra 状态（如清空输入框与复位 sending）
   */
  appendMessages(rows, extra) {
    const existingIds = new Set(this.data.list.map((m) => m._id))
    const unique = []
    ;(rows || []).forEach((row) => {
      if (row && row._id && !existingIds.has(row._id)) {
        existingIds.add(row._id)
        unique.push(row)
      }
    })

    const patch = Object.assign({}, extra || {})
    const base = this.data.list.length
    unique.forEach((row, i) => {
      patch['list[' + (base + i) + ']'] = row
    })

    if (Object.keys(patch).length) {
      this.setData(patch)
    }
  },

  onAvatarError(e) {
    const index = e.currentTarget.dataset.index
    if (index === undefined) return
    this.setData({ ['list[' + index + '].avatarUrl']: '' })
  },

  startPolling() {
    this.stopPolling()
    this.timer = setInterval(() => this.poll(), POLL_INTERVAL)
  },

  stopPolling() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  /* ------------------------- 发送 ------------------------- */

  onInput(e) {
    this.setData({ input: e.detail.value })
  },

  async send() {
    const content = (this.data.input || '').trim()
    if (!content || this.data.sending) return

    const profile = getProfile()
    const isInquiry = this.data.mode === 'inquiry'
    this.setData({ sending: true })

    try {
      const res = isInquiry
        ? await api.sendInquiry({
            activityId: this.data.id,
            inquiryId: this.data.inquiryId,
            content,
            name: profile.nickName,
            avatarUrl: profile.avatarUrl
          })
        : await api.sendMessage({
            id: this.data.id,
            content,
            name: profile.nickName,
            avatarUrl: profile.avatarUrl
          })

      const message = Object.assign({}, res.message, {
        mine: true,
        roleTag: '',
        initial: (res.message.name || '我').slice(0, 1),
        timeText: formatClock(res.message.createdAt)
      })

      const extra = {
        input: '',
        sending: false,
        scrollInto: 'msg-' + message._id
      }
      if (isInquiry && res.inquiryId) {
        extra.inquiryId = res.inquiryId
        const app = getApp()
        if (app && app.globalData) app.globalData.dirty = true
      }

      this.appendMessages([message], extra)
    } catch (err) {
      this.setData({ sending: false })
      wx.showToast({ title: err.message || '发送失败', icon: 'none' })
    }
  },

  /* ------------------------- 跳转 ------------------------- */

  goActivity() {
    if (!this.data.id) return
    const pages = getCurrentPages()
    const prev = pages.length >= 2 ? pages[pages.length - 2] : null
    if (prev && prev.route === 'pages/detail/detail' && prev.data && prev.data.id === this.data.id) {
      wx.navigateBack()
      return
    }
    wx.navigateTo({ url: `/pages/detail/detail?id=${this.data.id}` })
  }
})
