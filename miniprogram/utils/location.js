/**
 * 定位能力封装（基于 wx.getFuzzyLocation 模糊定位）
 *
 * - 申请 scope.userFuzzyLocation 授权并获取模糊坐标（gcj02）
 * - 结果缓存 10 分钟，避免每次进页面都调用
 * - 用户拒绝过授权时，引导去设置页打开，而不是直接失败
 * - Haversine 距离计算
 */
const config = require('../config')

const KEY = 'geo:cache'

function getCached(ignoreExpire) {
  const cache = wx.getStorageSync(KEY)
  if (!cache || !cache.latitude || !cache.longitude) return null
  if (!ignoreExpire && Date.now() - cache.ts > config.locationTTL) return null
  return cache
}

function save(loc) {
  const cache = {
    latitude: loc.latitude,
    longitude: loc.longitude,
    ts: Date.now()
  }
  wx.setStorageSync(KEY, cache)
  return cache
}

function callGetLocation() {
  return new Promise((resolve, reject) => {
    wx.getFuzzyLocation({
      type: 'gcj02',
      success: (res) => resolve(save(res)),
      fail: reject
    })
  })
}

/**
 * 获取当前位置
 * @param {boolean} force 是否忽略缓存强制刷新
 */
function requestLocation(force) {
  if (!force) {
    const cached = getCached(false)
    if (cached) return Promise.resolve(cached)
  }

  return callGetLocation().catch((err) => {
    // 用户此前点过“拒绝”，需要引导到设置页
    return new Promise((resolve, reject) => {
      wx.getSetting({
        success: (setting) => {
          if (setting.authSetting['scope.userFuzzyLocation'] === false) {
            wx.showModal({
              title: '需要位置权限',
              content: '开启定位后，才能看到你附近的活动，也才能使用“附近可见”的筛选。',
              confirmText: '去设置',
              cancelText: '先不用',
              success: (modal) => {
                if (!modal.confirm) return reject(err)
                wx.openSetting({
                  success: (res) => {
                    if (res.authSetting['scope.userFuzzyLocation']) {
                      callGetLocation().then(resolve).catch(reject)
                    } else {
                      reject(err)
                    }
                  },
                  fail: () => reject(err)
                })
              }
            })
          } else {
            reject(err)
          }
        },
        fail: () => reject(err)
      })
    })
  })
}

/** 球面距离，单位米 */
function distance(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

function clear() {
  wx.removeStorageSync(KEY)
}

module.exports = {
  requestLocation,
  getCached,
  distance,
  clear
}
