const KEY = 'profile'

/** 读取本地用户资料（昵称/头像仅用于展示，不会强制授权） */
function getProfile() {
  const app = getApp()
  if (app && app.globalData && app.globalData.profile) {
    return app.globalData.profile
  }
  const saved = wx.getStorageSync(KEY) || {}
  return {
    nickName: saved.nickName || '微信用户',
    avatarUrl: saved.avatarUrl || ''
  }
}

function saveProfile(profile) {
  const next = {
    nickName: (profile.nickName || '').trim() || '微信用户',
    avatarUrl: profile.avatarUrl || ''
  }
  wx.setStorageSync(KEY, next)
  const app = getApp()
  if (app && app.globalData) {
    app.globalData.profile = next
  }
  return next
}

module.exports = {
  getProfile,
  saveProfile
}
