/**
 * 本地模拟数据层
 *
 * 未配置云环境 ID 时，所有接口都走这里，数据存在本地缓存（Storage）。
 * 它的入参/出参与云函数 activity 完全一致，方便之后无缝切换。
 */
const profileUtil = require('./profile')
const { distance: geoDistance } = require('./location')

const KEY_ACT = 'mock:activities'
const KEY_SIGN = 'mock:signups'
const KEY_MSG = 'mock:messages'
const KEY_INQ = 'mock:inquiries'
const KEY_INQ_MSG = 'mock:inquiry_messages'
const KEY_OPENID = 'mock:openid'
const KEY_INITED = 'mock:inited'

const DAY = 86400000
const HOUR = 3600000

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

function getOpenid() {
  let openid = wx.getStorageSync(KEY_OPENID)
  if (!openid) {
    openid = 'mock_' + Math.random().toString(36).slice(2, 10)
    wx.setStorageSync(KEY_OPENID, openid)
  }
  return openid
}

/** 与云函数 toPublicActivity 保持一致：未报名者拿不到群二维码 */
function toPublicActivity(act, allowGroupQrcode) {
  const copy = Object.assign({}, act)
  delete copy.creatorOpenid
  if (!allowGroupQrcode) delete copy.groupQrcode
  return copy
}

function readActivities() {
  return wx.getStorageSync(KEY_ACT) || []
}

function writeActivities(list) {
  wx.setStorageSync(KEY_ACT, list)
}

function readSignups() {
  return wx.getStorageSync(KEY_SIGN) || []
}

function writeSignups(list) {
  wx.setStorageSync(KEY_SIGN, list)
}

function readMessages() {
  return wx.getStorageSync(KEY_MSG) || []
}

function writeMessages(list) {
  wx.setStorageSync(KEY_MSG, list)
}

function readInquiries() {
  return wx.getStorageSync(KEY_INQ) || []
}

function writeInquiries(list) {
  wx.setStorageSync(KEY_INQ, list)
}

function readInquiryMessages() {
  return wx.getStorageSync(KEY_INQ_MSG) || []
}

function writeInquiryMessages(list) {
  wx.setStorageSync(KEY_INQ_MSG, list)
}

function simpleHash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}

function inquiryDocId(activityId, userOpenid) {
  return `inq_${activityId}_${simpleHash(userOpenid)}`
}

function countOf(signups, activityId) {
  return signups.filter((s) => s.activityId === activityId).length
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/* ------------------------------------------------------------------ */
/* 演示数据                                                            */
/* ------------------------------------------------------------------ */

const SURNAMES = ['林', '陈', '苏', '周', '许', '李', '王', '赵', '沈', '吴', '郑', '黄', '徐', '孙', '马']
const GIVEN = ['小满', '子昂', '晴', '予安', '知远', '沐', '砚', '清和', '亦然', '念念', '嘉树', '以北', '初见', '向晚']

function randomName(i) {
  return SURNAMES[i % SURNAMES.length] + GIVEN[(i * 3 + 1) % GIVEN.length]
}

function buildParticipants(activityId, count, baseTs) {
  const list = []
  for (let i = 0; i < count; i++) {
    list.push({
      _id: `${activityId}_p${i}`,
      activityId,
      openid: `mock_u_${activityId}_${i}`,
      name: randomName(i),
      avatarUrl: '',
      phone: '',
      remark: '',
      createdAt: baseTs - (count - i) * 60000
    })
  }
  return list
}

function buildSeed() {
  const t = Date.now()
  const at = (days, hour) => t + days * DAY + (hour || 0) * HOUR
  const yesterday = -1

  const activities = [
    {
      _id: 'act_music',
      title: '草坪音乐节 · 冬夜开唱',
      category: 'art',
      cover: '',
      location: '东校区 · 中心大草坪',
      startTime: at(3, 2),
      endTime: at(3, 6),
      signupDeadline: at(2, 22),
      capacity: 200,
      description: '十组校园乐队接力开唱，民谣、摇滚、后摇一次听够。现场设有热饮与荧光棒领取点，欢迎带上野餐垫来草坪坐一整晚。\n\n演出曲目以各乐队原创为主，压轴时段将有全场大合唱环节。',
      organizer: '校学生会文艺部',
      creatorOpenid: 'mock_creator_1',
      creatorName: '校学生会文艺部',
      joinCount: 0,
      createdAt: t - 5 * DAY
    },
    {
      _id: 'act_ai',
      title: '人工智能前沿讲座：从大模型到智能体',
      category: 'lecture',
      cover: '',
      location: '图书馆报告厅 · 三楼',
      startTime: at(2, 9),
      endTime: at(2, 11),
      signupDeadline: at(1, 20),
      capacity: 120,
      description: '本次讲座围绕大语言模型的训练范式、推理能力与智能体（Agent）落地展开，结合真实工业案例讲解从基座模型到业务系统的完整链路。\n\n讲座后设 20 分钟自由提问，欢迎带着自己的项目来交流。',
      organizer: '计算机学院 · 学术部',
      creatorOpenid: 'mock_creator_2',
      creatorName: '计算机学院学术部',
      joinCount: 0,
      createdAt: t - 8 * DAY
    },
    {
      _id: 'act_badminton',
      title: '周末羽毛球友谊赛',
      category: 'sports',
      cover: '',
      location: '体育馆 · 二层 3 号场',
      startTime: at(5, 5),
      endTime: at(5, 8),
      signupDeadline: at(4, 12),
      capacity: 32,
      description: '男女混合双打，现场抽签组队。球拍可现场借用，请自备运动鞋与饮用水。\n\n赛制为小组循环 + 淘汰赛，前三名队伍有小礼品。',
      organizer: '羽毛球协会',
      creatorOpenid: 'mock_creator_3',
      creatorName: '羽毛球协会',
      joinCount: 0,
      createdAt: t - 3 * DAY
    },
    {
      _id: 'act_volunteer',
      title: '社区图书馆志愿导读',
      category: 'volunteer',
      cover: '',
      location: '南门社区图书馆',
      startTime: at(7, 1),
      endTime: at(7, 4),
      signupDeadline: at(6, 18),
      capacity: 20,
      description: '为社区小朋友提供绘本共读与作业辅导，每次服务约 3 小时，可开具志愿服务证明。\n\n报名后会有一次简短的线上培训，请留意通知。',
      organizer: '青年志愿者协会',
      creatorOpenid: 'mock_creator_4',
      creatorName: '青年志愿者协会',
      joinCount: 0,
      createdAt: t - 10 * DAY
    },
    {
      _id: 'act_photo',
      title: '摄影入门工作坊：用手机拍出好照片',
      category: 'art',
      cover: '',
      location: '艺术楼 · 204 教室',
      startTime: at(yesterday, 2),
      endTime: at(yesterday, 5),
      signupDeadline: at(-2, 12),
      capacity: 40,
      description: '从构图、用光到后期调色，两小时带你重新认识手里的手机镜头。\n\n课程包含户外实拍环节，请穿着舒适的鞋。',
      organizer: '摄影社',
      creatorOpenid: 'mock_creator_5',
      creatorName: '摄影社',
      joinCount: 0,
      createdAt: t - 12 * DAY
    },
    {
      _id: 'act_run',
      title: '冬季夜跑打卡 · 第 3 期',
      category: 'sports',
      cover: '',
      location: '西区操场',
      startTime: at(1, 11),
      endTime: at(1, 12),
      signupDeadline: at(1, 9),
      capacity: 0,
      description: '每周三晚 19:00 集合，5 公里轻松跑，配速不设门槛，跑完一起拉伸。\n\n本期由田径队同学领跑，累计参与三次可兑换运动毛巾。',
      organizer: '跑步俱乐部',
      creatorOpenid: 'mock_creator_6',
      creatorName: '跑步俱乐部',
      joinCount: 0,
      createdAt: t - 2 * DAY
    }
  ]

  const seedCounts = {
    act_music: 87,
    act_ai: 64,
    act_badminton: 32,
    act_volunteer: 9,
    act_photo: 26,
    act_run: 15
  }

  // 广州大学城（中山大学东校园）一带的演示坐标
  const GEO = {
    act_music: { latitude: 23.0580, longitude: 113.3950 },
    act_ai: { latitude: 23.0602, longitude: 113.3932 },
    act_badminton: { latitude: 23.0571, longitude: 113.3988 },
    act_volunteer: { latitude: 23.0540, longitude: 113.3900 },
    act_photo: { latitude: 23.0568, longitude: 113.3965 },
    act_run: { latitude: 23.0610, longitude: 113.3910 }
  }

  // 可见半径：0 = 不限
  const RADIUS = {
    act_music: 3000,
    act_ai: 0,
    act_badminton: 1000,
    act_volunteer: 0,
    act_photo: 0,
    act_run: 0
  }

  const GROUP = {
    act_music: 'chat',
    act_ai: 'none',
    act_badminton: 'chat'
  }

  activities.forEach((act) => {
    act.geo = GEO[act._id] || null
    act.visibilityRadius = RADIUS[act._id] || 0
    act.groupType = GROUP[act._id] || 'none'
    act.groupQrcode = ''
  })

  const messages = [
    {
      _id: 'msg_seed_1',
      activityId: 'act_music',
      openid: 'mock_creator_1',
      name: '校学生会文艺部',
      avatarUrl: '',
      content: '欢迎加入！演出当天 18:30 开始检票，记得带校园卡。',
      type: 'text',
      createdAt: t - 2 * DAY
    },
    {
      _id: 'msg_seed_2',
      activityId: 'act_music',
      openid: 'mock_u_act_music_0',
      name: '林小满',
      avatarUrl: '',
      content: '请问可以带野餐垫吗？',
      type: 'text',
      createdAt: t - DAY
    },
    {
      _id: 'msg_seed_3',
      activityId: 'act_music',
      openid: 'mock_creator_1',
      name: '校学生会文艺部',
      avatarUrl: '',
      content: '可以的，草坪区域都能坐，记得带件外套，晚上有点凉。',
      type: 'text',
      createdAt: t - DAY + HOUR
    }
  ]

  let signups = []
  activities.forEach((act) => {
    const rows = buildParticipants(act._id, seedCounts[act._id] || 0, act.createdAt + DAY)
    act.joinCount = rows.length
    signups = signups.concat(rows)
  })

  return { activities, signups, messages }
}

function ensureSeed() {
  const inited = wx.getStorageSync(KEY_INITED)
  if (inited && readActivities().length) return
  const { activities, signups, messages } = buildSeed()
  writeActivities(activities)
  writeSignups(signups)
  writeMessages(messages)
  wx.setStorageSync(KEY_INITED, true)
}

/* ------------------------------------------------------------------ */
/* 业务实现                                                            */
/* ------------------------------------------------------------------ */

function normalizeStatus(act, now) {
  const start = act.startTime || 0
  const end = act.endTime || start
  const deadline = act.signupDeadline || start
  if (end && now > end) return 'ended'
  if (deadline && now > deadline) return 'closed'
  if (act.capacity > 0 && (act.joinCount || 0) >= act.capacity) return 'full'
  return 'signup'
}

function list(params) {
  const {
    keyword = '',
    category = 'all',
    status = 'ongoing',
    page = 0,
    pageSize = 10,
    latitude = 0,
    longitude = 0
  } = params || {}

  let rows = readActivities()
  const now = Date.now()
  const openid = getOpenid()
  const hasGeo = !!(latitude && longitude)

  if (category !== 'all') {
    rows = rows.filter((a) => a.category === category)
  }

  const kw = String(keyword).trim().toLowerCase()
  if (kw) {
    rows = rows.filter((a) =>
      (a.title || '').toLowerCase().indexOf(kw) >= 0 ||
      (a.location || '').toLowerCase().indexOf(kw) >= 0
    )
  }

  if (status === 'ongoing') {
    rows = rows.filter((a) => (a.endTime || a.startTime) > now)
  } else if (status === 'ended') {
    rows = rows.filter((a) => (a.endTime || a.startTime) <= now)
  }

  // 位置可见性：有坐标 -> 计算距离并按半径过滤；无坐标 -> 只看“不限范围”的活动；发起人本人豁免
  if (hasGeo) {
    rows = rows
      .map((act) => {
        if (!act.geo || !act.geo.latitude) {
          return Object.assign({}, act, { distance: null })
        }
        const d = geoDistance(latitude, longitude, act.geo.latitude, act.geo.longitude)
        return Object.assign({}, act, { distance: Math.round(d) })
      })
      .filter((act) => {
        if (act.creatorOpenid === openid) return true
        const radius = act.visibilityRadius || 0
        if (!radius) return true
        return act.distance !== null && act.distance <= radius
      })
  } else {
    rows = rows.filter((act) => !(act.visibilityRadius > 0) || act.creatorOpenid === openid)
  }

  rows.sort((a, b) => {
    const aEnded = (a.endTime || a.startTime) <= now
    const bEnded = (b.endTime || b.startTime) <= now
    if (aEnded !== bEnded) return aEnded ? 1 : -1

    // 已定位时，附近的活动优先
    if (hasGeo && a.distance !== b.distance) {
      const ad = a.distance === null ? Infinity : a.distance
      const bd = b.distance === null ? Infinity : b.distance
      if (ad !== bd) return ad - bd
    }

    return aEnded ? b.startTime - a.startTime : a.startTime - b.startTime
  })

  const total = rows.length
  const start = page * pageSize
  return {
    list: rows.slice(start, start + pageSize).map((act) => toPublicActivity(act, false)),
    total,
    hasMore: start + pageSize < total
  }
}

function detail(params) {
  const { id } = params || {}
  const act = readActivities().find((a) => a._id === id)
  if (!act) throw new Error('活动不存在或已被删除')

  const openid = getOpenid()
  const rows = readSignups()
    .filter((s) => s.activityId === id)
    .sort((a, b) => a.createdAt - b.createdAt)

  const joined = rows.some((s) => s.openid === openid)
  const isCreator = act.creatorOpenid === openid

  const allInqs = readInquiries()
  let inquiryUnread = 0
  let inquiryCount = 0
  if (isCreator) {
    const actInqs = allInqs.filter((q) => q.activityId === id)
    inquiryCount = actInqs.length
    inquiryUnread = actInqs.reduce((sum, q) => sum + (q.creatorUnread || 0), 0)
  } else {
    const mine = allInqs.find((q) => q._id === inquiryDocId(id, openid))
    inquiryCount = mine ? 1 : 0
    inquiryUnread = mine ? mine.userUnread || 0 : 0
  }

  return {
    activity: toPublicActivity(act, joined || isCreator),
    joined,
    isCreator,
    inquiryUnread,
    inquiryCount,
    // 与云函数一致：头像墙只下发这三个字段，phone / remark / openid 不外泄
    participants: rows.slice(0, 6).map((s) => ({
      _id: s._id,
      name: s.name,
      avatarUrl: s.avatarUrl
    })),
    participantTotal: rows.length
  }
}

function create(params) {
  const input = (params && params.activity) || {}
  if (!input.title) throw new Error('请填写活动名称')
  if (!input.startTime) throw new Error('请选择活动开始时间')

  const profile = profileUtil.getProfile()
  const openid = getOpenid()
  const now = Date.now()
  const radius = Number(input.visibilityRadius) || 0

  if (radius > 0 && !(input.geo && input.geo.latitude)) {
    throw new Error('设置了可见范围，需要先选择活动地点')
  }
  if (input.groupType === 'qrcode' && !input.groupQrcode) {
    throw new Error('请上传微信群二维码')
  }

  let capacity = 0
  if (input.capacity !== '' && input.capacity !== null && input.capacity !== undefined) {
    const capNum = Number(input.capacity)
    if (!Number.isInteger(capNum) || capNum < 0) {
      throw new Error('人数上限请填写正整数')
    }
    capacity = capNum
  }

  const activity = Object.assign(
    {
      category: 'other',
      cover: '',
      location: '',
      endTime: input.startTime,
      signupDeadline: input.startTime,
      capacity: 0,
      description: '',
      organizer: '',

      geo: null,
      visibilityRadius: 0,
      groupType: 'none',
      groupQrcode: ''
    },
    input,
    {
      _id: uid('act'),
      capacity,
      creatorOpenid: openid,
      creatorName: input.creatorName || profile.nickName,
      joinCount: 0,
      createdAt: now,
      updatedAt: now
    }
  )

  const rows = readActivities()
  rows.unshift(activity)
  writeActivities(rows)
  return { activity }
}

function join(params) {
  const { id, name, phone = '', remark = '', avatarUrl = '' } = params || {}
  if (!name || !name.trim()) throw new Error('请填写姓名')

  const openid = getOpenid()
  const now = Date.now()
  const rows = readActivities()
  const act = rows.find((a) => a._id === id)
  if (!act) throw new Error('活动不存在或已被删除')

  const status = normalizeStatus(act, now)
  if (status === 'ended') throw new Error('活动已结束')
  if (status === 'closed') throw new Error('报名已截止')
  if (status === 'full') throw new Error('名额已满')

  const signups = readSignups()
  if (signups.some((s) => s.activityId === id && s.openid === openid)) {
    throw new Error('你已经报名过啦')
  }

  const current = countOf(signups, id)
  if (act.capacity > 0 && current >= act.capacity) throw new Error('名额已满')

  const profile = profileUtil.getProfile()
  signups.push({
    _id: uid('sign'),
    activityId: id,
    openid,
    name: name.trim(),
    phone: phone.trim(),
    remark: String(remark).trim(),
    avatarUrl: avatarUrl || profile.avatarUrl,
    createdAt: now
  })
  writeSignups(signups)

  act.joinCount = current + 1
  act.updatedAt = now
  writeActivities(rows)

  return { activity: toPublicActivity(act, true) }
}

function cancel(params) {
  const { id } = params || {}
  const openid = getOpenid()
  const now = Date.now()
  const rows = readActivities()
  const act = rows.find((a) => a._id === id)
  if (!act) throw new Error('活动不存在或已被删除')

  if ((act.endTime || act.startTime) <= now) throw new Error('活动已结束，无法取消')

  let signups = readSignups()
  const before = signups.length
  signups = signups.filter((s) => !(s.activityId === id && s.openid === openid))
  if (signups.length === before) throw new Error('你还没有报名这个活动')

  writeSignups(signups)
  act.joinCount = countOf(signups, id)
  act.updatedAt = now
  writeActivities(rows)

  return { activity: toPublicActivity(act, true) }
}

function participants(params) {
  const { id } = params || {}
  const rows = readSignups()
    .filter((s) => s.activityId === id)
    .sort((a, b) => a.createdAt - b.createdAt)
  const act = readActivities().find((a) => a._id === id) || {}
  const openid = getOpenid()
  const isCreator = act.creatorOpenid === openid
  // 与云函数一致：手机号与备注只下发给创建者与本人，不下发 openid
  const list = rows.map((s) => {
    const isMe = s.openid === openid
    const row = Object.assign({}, s, { isMe })
    delete row.openid
    if (!isCreator && !isMe) {
      delete row.phone
      delete row.remark
    }
    return row
  })
  return {
    list,
    total: rows.length,
    activity: { _id: act._id, title: act.title },
    isCreator
  }
}

function myCreated() {
  const openid = getOpenid()
  const rows = readActivities()
    .filter((a) => a.creatorOpenid === openid)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((a) => toPublicActivity(a, true))
  return { list: rows, total: rows.length }
}

function myJoined() {
  const openid = getOpenid()
  const acts = readActivities()
  const mySignups = readSignups().filter((s) => s.openid === openid)
  const map = {}
  mySignups.forEach((s) => { map[s.activityId] = s })
  const rows = acts
    .filter((a) => map[a._id])
    .map((a) => toPublicActivity(Object.assign({}, a, { mySignupAt: map[a._id].createdAt }), true))
    .sort((a, b) => b.mySignupAt - a.mySignupAt)
  return { list: rows, total: rows.length }
}

/* ------------------------- 活动内群聊 ------------------------- */

function assertMember(activityId, openid) {
  const act = readActivities().find((a) => a._id === activityId)
  if (!act) throw new Error('活动不存在或已被删除')
  if (act.groupType !== 'chat') throw new Error('该活动没有开启群聊')
  if (act.creatorOpenid === openid) return act

  const joined = readSignups().some(
    (s) => s.activityId === activityId && s.openid === openid
  )
  if (!joined) throw new Error('报名后才能进入群聊')
  return act
}

function messages(params) {
  const { id, since = 0 } = params || {}
  const openid = getOpenid()
  assertMember(id, openid)

  const rows = readMessages()
    .filter((m) => m.activityId === id && m.createdAt > since)
    .sort((a, b) => a.createdAt - b.createdAt)

  return { list: rows.slice(-50), openid }
}

function sendMessage(params) {
  const { id, content, name = '成员', avatarUrl = '' } = params || {}
  const text = String(content || '').trim()
  if (!text) throw new Error('消息不能为空')
  if (text.length > 500) throw new Error('消息最多 500 字')

  const openid = getOpenid()
  assertMember(id, openid)

  const message = {
    _id: uid('msg'),
    activityId: id,
    openid,
    name,
    avatarUrl,
    content: text,
    type: 'text',
    createdAt: Date.now()
  }

  const rows = readMessages()
  rows.push(message)
  writeMessages(rows)

  return { message }
}

/* ------------------------- 报名前 1 对 1 私信咨询 ------------------------- */

function resolveInquiryContext(activityId, inquiryId, openid) {
  const act = readActivities().find((a) => a._id === activityId)
  if (!act) throw new Error('活动不存在或已被删除')
  const isCreator = act.creatorOpenid === openid
  const allInqs = readInquiries()

  if (isCreator) {
    if (!inquiryId) throw new Error('缺少咨询会话 ID')
    const inq = allInqs.find((q) => q._id === inquiryId)
    if (!inq || inq.activityId !== activityId || inq.creatorOpenid !== openid) {
      throw new Error('咨询会话不存在或无权访问')
    }
    return { activity: act, isCreator: true, inq, inqId: inq._id, targetUserOpenid: inq.userOpenid }
  }

  const expectedId = inquiryDocId(activityId, openid)
  if (inquiryId && inquiryId !== expectedId) {
    throw new Error('无权访问该咨询会话')
  }
  const inq = allInqs.find((q) => q._id === expectedId) || null
  return { activity: act, isCreator: false, inq, inqId: expectedId, targetUserOpenid: openid }
}

function myInquiries(params) {
  const { activityId = '' } = params || {}
  const openid = getOpenid()
  const allInqs = readInquiries()

  if (activityId) {
    const act = readActivities().find((a) => a._id === activityId)
    if (!act) throw new Error('活动不存在或已被删除')
    if (act.creatorOpenid !== openid) {
      throw new Error('只有活动发起人可以查看咨询列表')
    }

    const joinedSet = new Set(
      readSignups()
        .filter((s) => s.activityId === activityId)
        .map((s) => s.openid)
    )

    let unreadTotal = 0
    const list = allInqs
      .filter((q) => q.activityId === activityId)
      .sort((a, b) => (b.lastTime || 0) - (a.lastTime || 0))
      .map((doc) => {
        const unread = doc.creatorUnread || 0
        unreadTotal += unread
        const userJoined = joinedSet.has(doc.userOpenid)
        return {
          _id: doc._id,
          activityId: doc.activityId,
          activityTitle: doc.activityTitle || act.title,
          isCreator: true,
          peerName: doc.userName || '咨询用户',
          peerAvatar: doc.userAvatar || '',
          peerBadge: userJoined ? '已报名' : '未报名',
          userJoined,
          lastMessage: doc.lastMessage || '',
          lastTime: doc.lastTime || doc.updatedAt || doc.createdAt,
          unread
        }
      })

    return { list, total: list.length, unreadTotal, activityTitle: act.title }
  }

  let unreadTotal = 0
  const list = allInqs
    .filter((q) => q.userOpenid === openid || q.creatorOpenid === openid)
    .sort((a, b) => (b.lastTime || 0) - (a.lastTime || 0))
    .map((doc) => {
      const isCreator = doc.creatorOpenid === openid
      const unread = isCreator ? doc.creatorUnread || 0 : doc.userUnread || 0
      unreadTotal += unread
      return {
        _id: doc._id,
        activityId: doc.activityId,
        activityTitle: doc.activityTitle || '',
        isCreator,
        peerName: isCreator ? doc.userName || '咨询用户' : doc.creatorName || '活动发起人',
        peerAvatar: isCreator ? doc.userAvatar || '' : '',
        peerBadge: isCreator ? '咨询者' : '发起人',
        lastMessage: doc.lastMessage || '',
        lastTime: doc.lastTime || doc.updatedAt || doc.createdAt,
        unread
      }
    })

  return { list, total: list.length, unreadTotal }
}

function inquiryMessages(params) {
  const { activityId, id, inquiryId = '', since = 0 } = params || {}
  const actId = activityId || id
  const openid = getOpenid()
  const { activity, isCreator, inq, inqId, targetUserOpenid } = resolveInquiryContext(
    actId,
    inquiryId,
    openid
  )

  const userJoined = readSignups().some(
    (s) => s.activityId === actId && s.openid === targetUserOpenid
  )

  const rows = readInquiryMessages()
    .filter((m) => m.inquiryId === inqId && m.createdAt > since)
    .sort((a, b) => a.createdAt - b.createdAt)
  const slice = since ? rows.slice(0, 50) : rows.slice(-50)

  if (inq) {
    const allInqs = readInquiries()
    const target = allInqs.find((q) => q._id === inqId)
    if (target) {
      if (isCreator && (target.creatorUnread > 0 || (since > 0 && slice.length > 0))) {
        target.creatorUnread = 0
        writeInquiries(allInqs)
      } else if (!isCreator && (target.userUnread > 0 || (since > 0 && slice.length > 0))) {
        target.userUnread = 0
        writeInquiries(allInqs)
      }
    }
  }

  const safeList = slice.map((m) => ({
    _id: m._id,
    inquiryId: m.inquiryId,
    activityId: m.activityId,
    name: m.name,
    avatarUrl: m.avatarUrl || '',
    content: m.content,
    type: m.type || 'text',
    createdAt: m.createdAt,
    mine: m.senderOpenid === openid,
    senderRole: m.senderRole || (m.senderOpenid === activity.creatorOpenid ? 'creator' : 'user')
  }))

  const peerName = isCreator
    ? (inq && inq.userName) || '咨询用户'
    : activity.organizer || activity.creatorName || '活动发起人'

  return {
    inquiryId: inqId,
    list: safeList,
    isCreator,
    userJoined,
    peerName,
    activity: toPublicActivity(activity, isCreator || userJoined)
  }
}

function sendInquiry(params) {
  const { activityId, id, inquiryId = '', content, name = '', avatarUrl = '' } = params || {}
  const actId = activityId || id
  const text = String(content || '').trim()
  if (!text) throw new Error('消息不能为空')
  if (text.length > 500) throw new Error('消息最多 500 字')

  const openid = getOpenid()
  const { activity, isCreator, inqId, targetUserOpenid } = resolveInquiryContext(
    actId,
    inquiryId,
    openid
  )

  const now = Date.now()
  const senderRole = isCreator ? 'creator' : 'user'
  const senderName = isCreator
    ? String(name || activity.organizer || activity.creatorName || '发起人')
        .trim()
        .slice(0, 20)
    : String(name || '咨询用户')
        .trim()
        .slice(0, 20)

  const msg = {
    _id: uid('imsg'),
    inquiryId: inqId,
    activityId: actId,
    senderOpenid: openid,
    senderRole,
    name: senderName,
    avatarUrl: String(avatarUrl || ''),
    content: text,
    type: 'text',
    createdAt: now
  }

  const allMsgs = readInquiryMessages()
  allMsgs.push(msg)
  writeInquiryMessages(allMsgs)

  const preview = text.length > 60 ? text.slice(0, 60) + '…' : text
  const creatorDisplayName = activity.organizer || activity.creatorName || '活动发起人'
  const allInqs = readInquiries()
  const exist = allInqs.find((q) => q._id === inqId)

  if (exist) {
    exist.activityTitle = activity.title
    exist.creatorName = creatorDisplayName
    exist.lastMessage = preview
    exist.lastTime = now
    exist.updatedAt = now
    if (isCreator) {
      exist.userUnread = (exist.userUnread || 0) + 1
      exist.creatorUnread = 0
    } else {
      exist.creatorUnread = (exist.creatorUnread || 0) + 1
      exist.userUnread = 0
      exist.userName = senderName
      if (avatarUrl) exist.userAvatar = avatarUrl
    }
  } else {
    allInqs.push({
      _id: inqId,
      activityId: actId,
      activityTitle: activity.title,
      creatorOpenid: activity.creatorOpenid,
      creatorName: creatorDisplayName,
      userOpenid: targetUserOpenid,
      userName: isCreator ? '咨询用户' : senderName,
      userAvatar: isCreator ? '' : String(avatarUrl || ''),
      lastMessage: preview,
      lastTime: now,
      creatorUnread: isCreator ? 0 : 1,
      userUnread: isCreator ? 1 : 0,
      createdAt: now,
      updatedAt: now
    })
  }
  writeInquiries(allInqs)

  return {
    inquiryId: inqId,
    message: {
      _id: msg._id,
      inquiryId: inqId,
      activityId: actId,
      name: senderName,
      avatarUrl: msg.avatarUrl,
      content: text,
      type: 'text',
      createdAt: now,
      mine: true,
      senderRole
    }
  }
}

function seed() {
  const { activities, signups, messages: seedMessages } = buildSeed()
  writeActivities(activities)
  writeSignups(signups)
  writeMessages(seedMessages)
  wx.setStorageSync(KEY_INITED, true)
  return { ok: true }
}

/* ------------------------------------------------------------------ */
/* 分发                                                                */
/* ------------------------------------------------------------------ */

const HANDLERS = {
  list,
  detail,
  create,
  join,
  cancel,
  participants,
  myCreated,
  myJoined,
  messages,
  sendMessage,
  myInquiries,
  inquiryMessages,
  sendInquiry,
  seed
}

function request(action, data) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        ensureSeed()
        const handler = HANDLERS[action]
        if (!handler) throw new Error('未知的接口：' + action)
        resolve(handler(data || {}))
      } catch (err) {
        reject(err)
      }
    }, 220)
  })
}

module.exports = {
  request,
  getOpenid
}
