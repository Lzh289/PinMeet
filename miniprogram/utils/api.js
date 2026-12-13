/**
 * 统一数据层
 *
 * 页面只调用这里的 api.xxx()，不关心数据来自云函数还是本地模拟。
 * 判断依据：config.envId 是否填写 && app.js 中云开发是否初始化成功。
 */
const config = require('../config')
const mock = require('./mock')

function isCloud() {
  const app = getApp()
  return !!(config.envId && app && app.globalData && app.globalData.cloudEnabled)
}

function call(action, data) {
  if (!isCloud()) {
    return mock.request(action, data || {})
  }

  return wx.cloud
    .callFunction({
      name: config.cloudFunctionName,
      data: Object.assign({ action }, data || {})
    })
    .then(
      (res) => {
        const result = (res && res.result) || {}
        if (result.code !== 0) {
          const err = new Error(result.message || '操作失败')
          err.code = result.code
          throw err
        }
        return result.data
      },
      (err) => {
        console.error('[api] 云函数调用失败', action, err)
        throw new Error('网络开小差了，请稍后重试')
      }
    )
}

module.exports = {
  isCloud,
  call,
  list: (params) => call('list', params),
  detail: (id) => call('detail', { id }),
  create: (activity) => call('create', { activity }),
  join: (payload) => call('join', payload),
  cancel: (id) => call('cancel', { id }),
  participants: (id) => call('participants', { id }),
  myCreated: () => call('myCreated'),
  myJoined: () => call('myJoined'),
  messages: (id, since) => call('messages', { id, since: since || 0 }),
  sendMessage: (payload) => call('sendMessage', payload),
  myInquiries: (params) => call('myInquiries', params || {}),
  inquiryMessages: (params) => call('inquiryMessages', params),
  sendInquiry: (payload) => call('sendInquiry', payload)
}
