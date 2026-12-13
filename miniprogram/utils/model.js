const { formatDay, formatClock, formatDateTime, formatDistance, toDateStr } = require('./util')
const { getTheme } = require('./theme')

/** 分类 -> 高饱和波普海报色板（pop 主题） */
const GRADIENTS = {
  lecture:
    'radial-gradient(circle at 86% 20%, #60A5FA 0%, transparent 46%), linear-gradient(135deg, #2B59FF 0%, #1D4ED8 100%)',
  sports:
    'radial-gradient(circle at 86% 20%, #A3E635 0%, transparent 46%), linear-gradient(135deg, #00B86B 0%, #059669 100%)',
  art:
    'radial-gradient(circle at 86% 20%, #FDE047 0%, transparent 44%), linear-gradient(135deg, #F02888 0%, #FF4D2E 100%)',
  volunteer:
    'radial-gradient(circle at 86% 20%, #FDE047 0%, transparent 48%), linear-gradient(135deg, #FF5C1C 0%, #F59E0B 100%)',
  other:
    'radial-gradient(circle at 86% 20%, #38BDF8 0%, transparent 46%), linear-gradient(135deg, #7C3AED 0%, #2B59FF 100%)'
}

/** 分类 -> 极光光感海报色板（aurora 主题） */
const GRADIENTS_AURORA = {
  lecture:
    'radial-gradient(circle at 85% 18%, rgba(56, 189, 248, 0.78) 0%, transparent 52%), linear-gradient(135deg, #0F172A 0%, #1E3A8A 55%, #2563EB 100%)',
  sports:
    'radial-gradient(circle at 84% 18%, rgba(190, 242, 100, 0.75) 0%, transparent 52%), linear-gradient(135deg, #064E3B 0%, #059669 55%, #10B981 100%)',
  art:
    'radial-gradient(circle at 84% 18%, rgba(253, 224, 71, 0.68) 0%, transparent 50%), linear-gradient(135deg, #4C1D95 0%, #C026D3 54%, #FB7185 100%)',
  volunteer:
    'radial-gradient(circle at 84% 20%, rgba(254, 240, 138, 0.72) 0%, transparent 52%), linear-gradient(135deg, #7C2D12 0%, #EA580C 54%, #F59E0B 100%)',
  other:
    'radial-gradient(circle at 84% 18%, rgba(94, 234, 212, 0.7) 0%, transparent 52%), linear-gradient(135deg, #1E1B4B 0%, #4338CA 54%, #0D9488 100%)'
}

const CATEGORY_NAMES = {
  lecture: '讲座',
  sports: '运动',
  art: '文艺',
  volunteer: '志愿',
  other: '其他'
}

const CATEGORY_CODES = {
  lecture: 'TALK',
  sports: 'SPORT',
  art: 'ART',
  volunteer: 'CARE',
  other: 'LIVE'
}

const CATEGORY_ACCENTS = {
  lecture: '#2B59FF',
  sports: '#00B86B',
  art: '#F02888',
  volunteer: '#FF5C1C',
  other: '#7C3AED'
}

const CATEGORY_ACCENTS_AURORA = {
  lecture: '#2563EB',
  sports: '#059669',
  art: '#C026D3',
  volunteer: '#EA580C',
  other: '#4338CA'
}

function getGradients(theme) {
  return (theme || getTheme()) === 'aurora' ? GRADIENTS_AURORA : GRADIENTS
}

function getAccents(theme) {
  return (theme || getTheme()) === 'aurora' ? CATEGORY_ACCENTS_AURORA : CATEGORY_ACCENTS
}

/**
 * 把后端返回的原始活动数据加工成页面可直接渲染的字段
 * 状态优先级：已结束 > 报名截止 > 已满 > 报名中
 */
function decorate(activity, theme) {
  const activeTheme = theme || getTheme()
  const gradMap = getGradients(activeTheme)
  const accentMap = getAccents(activeTheme)
  const now = Date.now()
  const joinCount = activity.joinCount || 0
  const capacity = activity.capacity || 0
  const start = activity.startTime || 0
  const end = activity.endTime || start
  const deadline = activity.signupDeadline || start

  let status = 'signup'
  let statusText = '报名中'
  if (end && now > end) {
    status = 'ended'
    statusText = '已结束'
  } else if (deadline && now > deadline) {
    status = 'closed'
    statusText = '报名截止'
  } else if (capacity > 0 && joinCount >= capacity) {
    status = 'full'
    statusText = '已满'
  }

  const percent = capacity > 0
    ? Math.min(100, Math.round((joinCount / capacity) * 100))
    : 0

  const radius = activity.visibilityRadius || 0
  const hasDistance = activity.distance !== null && activity.distance !== undefined
  const sameDay = !start || !end || toDateStr(start) === toDateStr(end)
  const clockText = sameDay
    ? `${formatClock(start)} - ${formatClock(end)}`
    : `${formatClock(start)} 至 ${formatDay(end)} ${formatClock(end)}`

  const startDateObj = start ? new Date(start) : null
  const monthShort = startDateObj ? `${startDateObj.getMonth() + 1}月` : ''
  const dayNum = startDateObj ? String(startDateObj.getDate()).padStart(2, '0') : '--'
  const remaining = capacity > 0 ? Math.max(0, capacity - joinCount) : -1
  const remainingText =
    capacity > 0 ? (remaining > 0 ? `余 ${remaining} 席` : '席位已满') : '席位不限'

  return Object.assign({}, activity, {
    gradient: gradMap[activity.category] || gradMap.other,
    categoryName: CATEGORY_NAMES[activity.category] || '其他',
    categoryCode: CATEGORY_CODES[activity.category] || 'LIVE',
    accentColor: accentMap[activity.category] || accentMap.other,
    initial: (activity.title || '活').slice(0, 1),
    status,
    statusText,
    statusClass: 'tag-' + status,
    canJoin: status === 'signup',
    canCancel: status !== 'ended',
    joinCount,
    percent,
    remaining,
    remainingText,
    capacityText: capacity > 0 ? `${joinCount}/${capacity}` : '不限人数',
    monthShort,
    dayNum,
    startText: formatDay(start),
    clockText,
    timeText: `${formatDay(start)} ${formatClock(start)}`,
    deadlineText: deadline ? `${formatDateTime(deadline)} 截止` : '不限',
    createdText: activity.createdAt ? formatDateTime(activity.createdAt) : '',

    // 位置
    distanceText: hasDistance ? formatDistance(activity.distance) : '',
    visibilityText: radius > 0 ? `仅 ${formatDistance(radius)} 内可见` : '',

    // 群
    groupType: activity.groupType || 'none',
    groupLabel: activity.groupType === 'qrcode' ? '微信群' : activity.groupType === 'chat' ? '活动群聊' : ''
  })
}

module.exports = {
  GRADIENTS,
  GRADIENTS_AURORA,
  CATEGORY_NAMES,
  CATEGORY_CODES,
  CATEGORY_ACCENTS,
  CATEGORY_ACCENTS_AURORA,
  getGradients,
  getAccents,
  decorate
}
