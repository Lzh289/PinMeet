const config = require('./config')

App({
  globalData: {
    envId: config.envId,
    // 是否已成功初始化云开发（false 时全部走本地模拟数据）
    cloudEnabled: false,
    // 当前用户资料
    profile: null,
    // 发布/报名/取消后置为 true，首页与“我的”页在 onShow 时据此刷新
    dirty: false,
    // 未读咨询消息总数，用于同步自定义底栏红点
    unreadCount: 0,
    // 界面主题：'pop'（波普海报） | 'aurora'（极光光感）
    theme: 'pop'
  },

  onLaunch() {
    if (config.envId && wx.cloud) {
      wx.cloud.init({
        env: config.envId,
        traceUser: true
      })
      this.globalData.cloudEnabled = true
      console.log('[app] 云开发已初始化，环境：', config.envId)
    } else {
      console.log('[app] 未配置云环境 ID，使用本地模拟数据')
    }

    const profile = wx.getStorageSync('profile')
    if (profile) {
      this.globalData.profile = profile
    }

    const savedTheme = wx.getStorageSync('app:theme')
    if (savedTheme === 'pop' || savedTheme === 'aurora') {
      this.globalData.theme = savedTheme
    }
  }
})
