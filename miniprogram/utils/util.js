const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

/**
 * 统一把各种时间输入转成时间戳
 * 支持：时间戳 / Date / '2026-12-20' / '2026-12-20 14:00'
 */
function toTimestamp(value, timeStr) {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  let str = String(value).trim()
  if (timeStr) str += ' ' + timeStr
  if (!/[:]/.test(str)) str += ' 00:00'
  // iOS 不认 '2026-12-20 14:00'，必须换成斜杠
  return new Date(str.replace(/-/g, '/')).getTime() || 0
}

function formatDay(ts) {
  const d = new Date(ts)
  const year = d.getFullYear()
  const prefix = year !== new Date().getFullYear() ? `${year}年` : ''
  return `${prefix}${d.getMonth() + 1}月${d.getDate()}日 ${WEEK[d.getDay()]}`
}

function formatClock(ts) {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateTime(ts) {
  if (!ts) return ''
  return `${formatDay(ts)} ${formatClock(ts)}`
}

/** '2026-12-20' 形式的日期串，用于 picker */
function toDateStr(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** '14:00' 形式的时刻串，用于 picker */
function toTimeStr(ts) {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 今天往后 n 天的日期串 */
function dayOffsetStr(n) {
  return toDateStr(Date.now() + n * 86400000)
}

/** 相对时间：刚刚 / 3 分钟前 / 昨天 */
function timeAgo(ts) {
  const diff = Date.now() - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前'
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前'
  if (diff < 86400000 * 7) return Math.floor(diff / 86400000) + ' 天前'
  return formatDay(ts)
}

/** 距离格式化：350m / 1.2km */
function formatDistance(m) {
  if (m === null || m === undefined || m === '') return ''
  const num = Number(m)
  if (isNaN(num)) return ''
  if (num < 1000) return Math.round(num) + 'm'
  if (num < 10000) return (num / 1000).toFixed(1) + 'km'
  return Math.round(num / 1000) + 'km'
}

/** 触觉反馈（已关闭，避免真机误触或开发者工具抖屏） */
function haptic() {}

module.exports = {
  toTimestamp,
  formatDay,
  formatClock,
  formatDateTime,
  toDateStr,
  toTimeStr,
  dayOffsetStr,
  timeAgo,
  formatDistance,
  haptic
}
