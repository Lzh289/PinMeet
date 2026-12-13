/**
 * 活动小程序 · 聚合云函数
 *
 * 所有业务接口都走这一个云函数，通过 event.action 分发：
 *   list / detail / create / join / cancel / participants / myCreated / myJoined /
 *   messages / sendMessage / myInquiries / inquiryMessages / sendInquiry / seed
 *
 * 身份：cloud.getWXContext().OPENID 由微信链路上自动注入，前端无法伪造。
 */
const crypto = require('crypto')
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const COL_ACTIVITIES = 'activities'
const COL_SIGNUPS = 'signups'
const COL_MESSAGES = 'messages'
const COL_INQUIRIES = 'inquiries'
const COL_INQUIRY_MESSAGES = 'inquiry_messages'

const MAX_BATCH = 100

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */

function escapeReg(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 首次调用时自动建集合，省去手动在控制台创建 */
let collectionsEnsured = false
async function ensureCollections() {
  if (collectionsEnsured) return
  const cols = [COL_ACTIVITIES, COL_SIGNUPS, COL_MESSAGES, COL_INQUIRIES, COL_INQUIRY_MESSAGES]
  for (const name of cols) {
    try {
      await db.createCollection(name)
    } catch (err) {
      // -501001 集合已存在，忽略即可
    }
  }
  collectionsEnsured = true
}

/** 过滤非法的微信本地临时路径，避免污染云端数据 */
function cleanAvatarUrl(url) {
  const s = String(url || '').trim()
  if (!s) return ''
  if (/^(wxfile:\/\/|https?:\/\/tmp\/)/i.test(s)) return ''
  return s
}

/** 分批拉取数据，突破 wx-server-sdk 单次 get 100 条上限 */
async function fetchAll(query, maxTotal = 500) {
  const rows = []
  let offset = 0
  while (rows.length < maxTotal) {
    const batch = Math.min(MAX_BATCH, maxTotal - rows.length)
    const res = await query.skip(offset).limit(batch).get()
    const list = (res && res.data) || []
    rows.push(...list)
    if (list.length < batch) break
    offset += list.length
  }
  return rows
}

/** 微信文本内容安全检测（仅拦截明确风险内容，不阻塞本地调试） */
async function checkTextSafe(openid, ...parts) {
  const content = parts
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join('\n')
  if (!content) return
  if (!cloud.openapi || !cloud.openapi.security || !cloud.openapi.security.msgSecCheck) return

  try {
    const res = await cloud.openapi.security.msgSecCheck({
      openid,
      scene: 2,
      version: 2,
      content: content.slice(0, 2500)
    })
    if (res && res.result && res.result.suggest === 'risky') {
      throw new Error('内容包含敏感信息，请修改后重试')
    }
  } catch (err) {
    if (err && err.message === '内容包含敏感信息，请修改后重试') throw err
    const code = err && (err.errCode || err.code)
    const msg = String((err && (err.errMsg || err.message)) || '')
    if (code === 87014 || /87014|risky/i.test(msg)) {
      throw new Error('内容包含敏感信息，请修改后重试')
    }
    console.warn('[msgSecCheck] skipped:', msg)
  }
}

/** 球面距离，单位米 */
function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

async function getActivity(id) {
  if (!id) throw new Error('缺少活动 ID')
  try {
    const res = await db.collection(COL_ACTIVITIES).doc(id).get()
    if (!res || !res.data) throw new Error('empty')
    return res.data
  } catch (err) {
    throw new Error('活动不存在或已被删除')
  }
}

async function getInquiryDoc(id) {
  if (!id) return null
  try {
    const res = await db.collection(COL_INQUIRIES).doc(id).get()
    return (res && res.data) || null
  } catch (err) {
    return null
  }
}

/** 报名记录用 activityId_openid 作为 _id，天然防重复 */
function signupDocId(activityId, openid) {
  return `${activityId}_${openid}`
}

/** 1v1 咨询会话确定性 _id，既防并发重复建会话，又不在 ID 中泄露 openid */
function inquiryDocId(activityId, userOpenid) {
  const hash = crypto
    .createHash('md5')
    .update(`${activityId}_${userOpenid}`)
    .digest('hex')
    .slice(0, 20)
  return `inq_${hash}`
}

function combineConds(conds) {
  if (!conds.length) return {}
  if (conds.length === 1) return conds[0]
  return _.and(conds)
}

/**
 * 对外下发的活动字段。
 * - 群二维码只给创建者和已报名的人，未报名者拿不到 fileID
 * - creatorOpenid 前端用不到，不下发
 */
function toPublicActivity(activity, allowGroupQrcode) {
  const act = Object.assign({}, activity)
  delete act.creatorOpenid
  if (!allowGroupQrcode) delete act.groupQrcode
  return act
}

function checkJoinable(activity) {
  const now = Date.now()
  const end = activity.endTime || activity.startTime
  const deadline = activity.signupDeadline || activity.startTime

  if (end && now > end) throw new Error('活动已结束')
  if (deadline && now > deadline) throw new Error('报名已截止')
  if (activity.capacity > 0 && (activity.joinCount || 0) >= activity.capacity) {
    throw new Error('名额已满')
  }
}

/* ------------------------------------------------------------------ */
/* 接口实现                                                            */
/* ------------------------------------------------------------------ */

/** 活动列表：关键词 / 分类 / 状态 / 分页 */
async function list(event) {
  const { OPENID } = cloud.getWXContext()
  const keyword = String(event.keyword || '').trim()
  const category = event.category || 'all'
  const status = event.status || 'ongoing'
  const page = Math.max(0, Number(event.page) || 0)
  const pageSize = Math.min(50, Math.max(1, Number(event.pageSize) || 10))
  const latitude = Number(event.latitude) || 0
  const longitude = Number(event.longitude) || 0
  const hasGeo = !!(latitude && longitude)
  const now = Date.now()

  const baseConds = []
  if (category !== 'all') baseConds.push({ category })
  if (keyword) {
    const reg = db.RegExp({ regexp: escapeReg(keyword), options: 'i' })
    baseConds.push(_.or([{ title: reg }, { location: reg }]))
  }
  // 没有定位时只能看到“不限范围”的活动，以及自己发布的活动
  if (!hasGeo) {
    baseConds.push(
      _.or([
        { visibilityRadius: _.lte(0) },
        { visibilityRadius: _.exists(false) },
        { creatorOpenid: OPENID }
      ])
    )
  }

  /* ---------- 未定位：走数据库分页，性能更好 ---------- */
  if (!hasGeo) {
    if (status === 'all') {
      const ongoingWhere = combineConds(baseConds.concat([{ endTime: _.gt(now) }]))
      const endedWhere = combineConds(baseConds.concat([{ endTime: _.lte(now) }]))

      const [ongoingCountRes, endedCountRes] = await Promise.all([
        db.collection(COL_ACTIVITIES).where(ongoingWhere).count(),
        db.collection(COL_ACTIVITIES).where(endedWhere).count()
      ])

      const ongoingTotal = ongoingCountRes.total || 0
      const endedTotal = endedCountRes.total || 0
      const total = ongoingTotal + endedTotal
      const start = page * pageSize

      let rows = []
      if (start < ongoingTotal) {
        const res = await db
          .collection(COL_ACTIVITIES)
          .where(ongoingWhere)
          .orderBy('startTime', 'asc')
          .skip(start)
          .limit(pageSize)
          .get()
        rows = rows.concat(res.data || [])
      }

      const need = pageSize - rows.length
      if (need > 0 && endedTotal > 0) {
        const endedSkip = Math.max(0, start - ongoingTotal)
        if (endedSkip < endedTotal) {
          const res = await db
            .collection(COL_ACTIVITIES)
            .where(endedWhere)
            .orderBy('startTime', 'desc')
            .skip(endedSkip)
            .limit(need)
            .get()
          rows = rows.concat(res.data || [])
        }
      }

      return {
        list: rows.map((act) => toPublicActivity(act, false)),
        total,
        hasMore: start + rows.length < total
      }
    }

    const conds = baseConds.slice()
    if (status === 'ongoing') conds.push({ endTime: _.gt(now) })
    if (status === 'ended') conds.push({ endTime: _.lte(now) })
    const where = combineConds(conds)

    const buildQuery = () => db.collection(COL_ACTIVITIES).where(where)
    const [countRes, listRes] = await Promise.all([
      buildQuery().count(),
      buildQuery()
        .orderBy('startTime', status === 'ended' ? 'desc' : 'asc')
        .skip(page * pageSize)
        .limit(pageSize)
        .get()
    ])

    const rows = listRes.data || []
    return {
      // 列表里任何人都不需要群二维码，统一去掉
      list: rows.map((act) => toPublicActivity(act, false)),
      total: countRes.total,
      hasMore: page * pageSize + rows.length < countRes.total
    }
  }

  /* ---------- 已定位：先算距离再按可见半径过滤 ---------- */
  const conds = baseConds.slice()
  if (status === 'ongoing') conds.push({ endTime: _.gt(now) })
  if (status === 'ended') conds.push({ endTime: _.lte(now) })
  const where = combineConds(conds)

  const rawRows = await fetchAll(
    db
      .collection(COL_ACTIVITIES)
      .where(where)
      .orderBy('startTime', status === 'ended' ? 'desc' : 'asc'),
    300
  )

  const rows = rawRows
    .map((act) => {
      if (!act.geo || !act.geo.latitude) {
        return Object.assign({}, act, { distance: null })
      }
      const d = distanceMeters(latitude, longitude, act.geo.latitude, act.geo.longitude)
      return Object.assign({}, act, { distance: Math.round(d) })
    })
    .filter((act) => {
      if (act.creatorOpenid === OPENID) return true
      const radius = act.visibilityRadius || 0
      if (!radius) return true
      return act.distance !== null && act.distance <= radius
    })
    .sort((a, b) => {
      const aEnded = (a.endTime || a.startTime) <= now
      const bEnded = (b.endTime || b.startTime) <= now
      if (aEnded !== bEnded) return aEnded ? 1 : -1

      const ad = a.distance === null ? Infinity : a.distance
      const bd = b.distance === null ? Infinity : b.distance
      if (ad !== bd) return ad - bd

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

/** 活动详情 + 我是否已报名 + 前 6 位参与者 + 咨询未读数 */
async function detail(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const activity = await getActivity(id)
  const isCreator = activity.creatorOpenid === OPENID

  const signQuery = () => db.collection(COL_SIGNUPS).where({ activityId: id })

  const inquiryTask = isCreator
    ? fetchAll(db.collection(COL_INQUIRIES).where({ activityId: id }), 200).then((docs) => ({
        count: docs.length,
        unread: docs.reduce((sum, r) => sum + (r.creatorUnread || 0), 0)
      }))
    : getInquiryDoc(inquiryDocId(id, OPENID)).then((doc) => ({
        count: doc ? 1 : 0,
        unread: doc ? doc.userUnread || 0 : 0
      }))

  const [myCount, totalCount, partRes, inqStats] = await Promise.all([
    db.collection(COL_SIGNUPS).where({ activityId: id, openid: OPENID }).count(),
    signQuery().count(),
    signQuery().orderBy('createdAt', 'asc').limit(6).get(),
    inquiryTask
  ])

  const joined = myCount.total > 0

  return {
    // 群二维码只对创建者和已报名者下发
    activity: toPublicActivity(activity, joined || isCreator),
    joined,
    isCreator,
    inquiryUnread: inqStats.unread,
    inquiryCount: inqStats.count,
    // 头像墙只需要这几个字段；phone / remark / openid 一律不下发
    participants: (partRes.data || []).map((item) => ({
      _id: item._id,
      name: item.name,
      avatarUrl: item.avatarUrl
    })),
    participantTotal: totalCount.total
  }
}

/** 发布活动 */
async function create(event) {
  const { OPENID } = cloud.getWXContext()
  const input = event.activity || {}
  const now = Date.now()

  const title = String(input.title || '').trim()
  const startTime = Number(input.startTime) || 0
  if (!title) throw new Error('请填写活动名称')
  if (!startTime) throw new Error('请选择活动开始时间')
  if (startTime <= now) throw new Error('活动开始时间要晚于现在')

  const endTime = Number(input.endTime) || startTime
  const signupDeadline = Number(input.signupDeadline) || startTime
  if (endTime <= startTime) throw new Error('结束时间要晚于开始时间')
  if (signupDeadline > startTime) throw new Error('报名截止时间不能晚于活动开始时间')

  let capacity = 0
  if (input.capacity !== '' && input.capacity !== null && input.capacity !== undefined) {
    const capNum = Number(input.capacity)
    if (!Number.isInteger(capNum) || capNum < 0) {
      throw new Error('人数上限请填写正整数')
    }
    capacity = capNum
  }

  // 位置与可见范围
  const geo =
    input.geo && input.geo.latitude && input.geo.longitude
      ? { latitude: Number(input.geo.latitude), longitude: Number(input.geo.longitude) }
      : null
  const visibilityRadius = Math.max(0, Number(input.visibilityRadius) || 0)
  if (visibilityRadius > 0 && !geo) {
    throw new Error('设置了可见范围，需要先选择活动地点')
  }

  // 群形式：none / qrcode / chat
  const groupType = ['none', 'qrcode', 'chat'].indexOf(input.groupType) >= 0 ? input.groupType : 'none'
  const groupQrcode = String(input.groupQrcode || '')
  if (groupType === 'qrcode' && !groupQrcode) {
    throw new Error('请上传微信群二维码')
  }

  const location = String(input.location || '').trim()
  const description = String(input.description || '').trim()
  const organizer = String(input.organizer || '').trim()

  await checkTextSafe(OPENID, title, location, organizer, description)

  const doc = {
    title,
    category: input.category || 'other',
    cover: input.cover || '',
    location,
    startTime,
    endTime,
    signupDeadline,
    capacity,
    description,
    organizer,

    geo,
    visibilityRadius,
    groupType,
    groupQrcode,

    creatorOpenid: OPENID,
    creatorName: String(input.creatorName || '匿名用户').trim(),
    joinCount: 0,
    createdAt: now,
    updatedAt: now
  }

  const res = await db.collection(COL_ACTIVITIES).add({ data: doc })
  return { activity: toPublicActivity(Object.assign({ _id: res._id }, doc), true) }
}

/** 报名 */
async function join(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const name = String(event.name || '').trim()
  if (!id) throw new Error('缺少活动 ID')
  if (!name) throw new Error('请填写姓名')

  const phone = String(event.phone || '').trim()
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) throw new Error('手机号格式不正确')

  const remark = String(event.remark || '').trim()
  await checkTextSafe(OPENID, name, remark)

  const activity = await getActivity(id)
  checkJoinable(activity)

  const docId = signupDocId(id, OPENID)
  const now = Date.now()

  // 用固定 _id + add：同一用户并发报名时第二次会因主键冲突失败
  try {
    await db.collection(COL_SIGNUPS).add({
      data: {
        _id: docId,
        activityId: id,
        openid: OPENID,
        name,
        phone,
        remark,
        avatarUrl: cleanAvatarUrl(event.avatarUrl),
        createdAt: now
      }
    })
  } catch (err) {
    const msg = String((err && (err.errMsg || err.message)) || '')
    if (/exist|duplicate|已存在|重复/i.test(msg)) throw new Error('你已经报名过啦')
    throw err
  }

  // 带容量条件的原子自增，防止并发抢名额超卖；失败则回滚报名记录
  if (activity.capacity > 0) {
    const upRes = await db
      .collection(COL_ACTIVITIES)
      .where({ _id: id, joinCount: _.lt(activity.capacity) })
      .update({
        data: {
          joinCount: _.inc(1),
          updatedAt: now
        }
      })
    if (!upRes.stats || !upRes.stats.updated) {
      await db.collection(COL_SIGNUPS).doc(docId).remove().catch(() => {})
      throw new Error('名额已满')
    }
  } else {
    await db.collection(COL_ACTIVITIES).doc(id).update({
      data: {
        joinCount: _.inc(1),
        updatedAt: now
      }
    })
  }

  return {
    activity: toPublicActivity(
      Object.assign({}, activity, { joinCount: (activity.joinCount || 0) + 1 }),
      true
    )
  }
}

/** 取消报名 */
async function cancel(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const activity = await getActivity(id)
  const now = Date.now()

  if ((activity.endTime || activity.startTime) <= now) {
    throw new Error('活动已结束，无法取消')
  }

  const docId = signupDocId(id, OPENID)
  let rmRes
  try {
    rmRes = await db.collection(COL_SIGNUPS).doc(docId).remove()
  } catch (err) {
    throw new Error('你还没有报名这个活动')
  }
  if (!rmRes || !rmRes.stats || !rmRes.stats.removed) {
    throw new Error('你还没有报名这个活动')
  }

  // 带下界保护的原子自减，避免并发取消或异常数据导致 joinCount 变负数
  await db
    .collection(COL_ACTIVITIES)
    .where({ _id: id, joinCount: _.gt(0) })
    .update({
      data: {
        joinCount: _.inc(-1),
        updatedAt: now
      }
    })

  return {
    activity: toPublicActivity(
      Object.assign({}, activity, { joinCount: Math.max(0, (activity.joinCount || 0) - 1) }),
      activity.creatorOpenid === OPENID
    )
  }
}

/** 报名名单（参与者可见；手机号与备注只下发给创建者与本人，不下发 openid） */
async function participants(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const activity = await getActivity(id)
  const isCreator = activity.creatorOpenid === OPENID

  const signQuery = () => db.collection(COL_SIGNUPS).where({ activityId: id })

  const [listData, countRes] = await Promise.all([
    fetchAll(signQuery().orderBy('createdAt', 'asc'), 500),
    signQuery().count()
  ])

  const rows = listData.map((item) => {
    const isMe = item.openid === OPENID
    const row = Object.assign({}, item, { isMe })
    delete row.openid
    if (!isCreator && !isMe) {
      delete row.phone
      delete row.remark
    }
    return row
  })

  return {
    list: rows,
    total: countRes.total,
    activity: { _id: activity._id, title: activity.title },
    isCreator
  }
}

/** 我发布的 */
async function myCreated() {
  const { OPENID } = cloud.getWXContext()
  const res = await db
    .collection(COL_ACTIVITIES)
    .where({ creatorOpenid: OPENID })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()

  // 自己发布的活动，群二维码当然可见
  return {
    list: (res.data || []).map((act) => toPublicActivity(act, true)),
    total: (res.data || []).length
  }
}

/** 我报名的 */
async function myJoined() {
  const { OPENID } = cloud.getWXContext()

  const signRes = await db
    .collection(COL_SIGNUPS)
    .where({ openid: OPENID })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()

  const signups = signRes.data || []
  if (!signups.length) return { list: [], total: 0 }

  const ids = signups.map((s) => s.activityId)
  const actRes = await db
    .collection(COL_ACTIVITIES)
    .where({ _id: _.in(ids) })
    .limit(50)
    .get()

  const timeMap = {}
  signups.forEach((s) => {
    timeMap[s.activityId] = s.createdAt
  })

  const rows = (actRes.data || [])
    .map((a) => toPublicActivity(Object.assign({}, a, { mySignupAt: timeMap[a._id] || 0 }), true))
    .sort((a, b) => b.mySignupAt - a.mySignupAt)

  return { list: rows, total: rows.length }
}

/* ---------------- 活动内群聊 ---------------- */

/** 只有活动创建者或已报名的用户才能读写群聊 */
async function assertMember(activityId, openid) {
  const activity = await getActivity(activityId)
  if (activity.groupType !== 'chat') throw new Error('该活动没有开启群聊')

  if (activity.creatorOpenid === openid) return activity

  const res = await db
    .collection(COL_SIGNUPS)
    .where({ activityId, openid })
    .count()

  if (!res.total) throw new Error('报名后才能进入群聊')
  return activity
}

/** 拉取群聊消息，since=0 取最新 50 条，since>0 取增量消息 */
async function messages(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const since = Number(event.since) || 0
  if (!id) throw new Error('缺少活动 ID')

  await assertMember(id, OPENID)

  if (!since) {
    const res = await db
      .collection(COL_MESSAGES)
      .where({ activityId: id })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()
    return { list: (res.data || []).reverse(), openid: OPENID }
  }

  const res = await db
    .collection(COL_MESSAGES)
    .where({ activityId: id, createdAt: _.gt(since) })
    .orderBy('createdAt', 'asc')
    .limit(50)
    .get()

  return { list: res.data || [], openid: OPENID }
}

/** 发送群聊消息 */
async function sendMessage(event) {
  const { OPENID } = cloud.getWXContext()
  const id = event.id
  const content = String(event.content || '').trim()

  if (!id) throw new Error('缺少活动 ID')
  if (!content) throw new Error('消息不能为空')
  if (content.length > 500) throw new Error('消息最多 500 字')

  await assertMember(id, OPENID)
  await checkTextSafe(OPENID, content)

  const message = {
    activityId: id,
    openid: OPENID,
    name: String(event.name || '活动成员').slice(0, 20),
    avatarUrl: cleanAvatarUrl(event.avatarUrl),
    content,
    type: 'text',
    createdAt: Date.now()
  }

  const res = await db.collection(COL_MESSAGES).add({ data: message })
  return { message: Object.assign({ _id: res._id }, message) }
}

/* ---------------- 报名前 1 对 1 私信咨询 ---------------- */

/**
 * 咨询会话列表：
 * - 传 activityId：发起人查看该场活动下的所有咨询会话（含报名状态）
 * - 不传 activityId：查看“我的”全部咨询会话（我发起的咨询 + 别人向我咨询的）
 */
async function myInquiries(event) {
  const { OPENID } = cloud.getWXContext()
  const activityId = event.activityId || ''

  if (activityId) {
    const activity = await getActivity(activityId)
    if (activity.creatorOpenid !== OPENID) {
      throw new Error('只有活动发起人可以查看咨询列表')
    }

    const [docs, signups] = await Promise.all([
      fetchAll(
        db.collection(COL_INQUIRIES).where({ activityId }).orderBy('lastTime', 'desc'),
        200
      ),
      fetchAll(db.collection(COL_SIGNUPS).where({ activityId }), 500)
    ])

    const joinedSet = new Set(signups.map((s) => s.openid))
    let unreadTotal = 0

    const list = docs.map((doc) => {
      const unread = doc.creatorUnread || 0
      unreadTotal += unread
      const userJoined = joinedSet.has(doc.userOpenid)
      return {
        _id: doc._id,
        activityId: doc.activityId,
        activityTitle: doc.activityTitle || activity.title,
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

    return {
      list,
      total: list.length,
      unreadTotal,
      activityTitle: activity.title
    }
  }

  const docs = await fetchAll(
    db
      .collection(COL_INQUIRIES)
      .where(_.or([{ userOpenid: OPENID }, { creatorOpenid: OPENID }]))
      .orderBy('lastTime', 'desc'),
    200
  )

  let unreadTotal = 0
  const list = docs.map((doc) => {
    const isCreator = doc.creatorOpenid === OPENID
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

  return {
    list,
    total: list.length,
    unreadTotal
  }
}

/** 解析并校验 1v1 咨询会话访问权限 */
async function resolveInquiryContext(activityId, inquiryId, openid) {
  const activity = await getActivity(activityId)
  const isCreator = activity.creatorOpenid === openid

  if (isCreator) {
    if (!inquiryId) throw new Error('缺少咨询会话 ID')
    const inq = await getInquiryDoc(inquiryId)
    if (!inq || inq.activityId !== activityId || inq.creatorOpenid !== openid) {
      throw new Error('咨询会话不存在或无权访问')
    }
    return { activity, isCreator: true, inq, inqId: inq._id, targetUserOpenid: inq.userOpenid }
  }

  const expectedId = inquiryDocId(activityId, openid)
  if (inquiryId && inquiryId !== expectedId) {
    throw new Error('无权访问该咨询会话')
  }
  const inq = await getInquiryDoc(expectedId)
  return { activity, isCreator: false, inq, inqId: expectedId, targetUserOpenid: openid }
}

/** 拉取 1v1 咨询消息并清零当前查看方未读数 */
async function inquiryMessages(event) {
  const { OPENID } = cloud.getWXContext()
  const activityId = event.activityId || event.id
  const inquiryId = event.inquiryId || ''
  const since = Number(event.since) || 0

  const { activity, isCreator, inq, inqId, targetUserOpenid } = await resolveInquiryContext(
    activityId,
    inquiryId,
    OPENID
  )

  const [joinCountRes, msgRes] = await Promise.all([
    db.collection(COL_SIGNUPS).where({ activityId, openid: targetUserOpenid }).count(),
    !since
      ? db
          .collection(COL_INQUIRY_MESSAGES)
          .where({ inquiryId: inqId })
          .orderBy('createdAt', 'desc')
          .limit(50)
          .get()
      : db
          .collection(COL_INQUIRY_MESSAGES)
          .where({ inquiryId: inqId, createdAt: _.gt(since) })
          .orderBy('createdAt', 'asc')
          .limit(50)
          .get()
  ])

  const userJoined = (joinCountRes.total || 0) > 0
  const rawList = !since ? (msgRes.data || []).reverse() : msgRes.data || []

  if (inq) {
    if (isCreator && (inq.creatorUnread > 0 || (since > 0 && rawList.length > 0))) {
      await db.collection(COL_INQUIRIES).doc(inqId).update({ data: { creatorUnread: 0 } })
    } else if (!isCreator && (inq.userUnread > 0 || (since > 0 && rawList.length > 0))) {
      await db.collection(COL_INQUIRIES).doc(inqId).update({ data: { userUnread: 0 } })
    }
  }

  const safeList = rawList.map((m) => ({
    _id: m._id,
    inquiryId: m.inquiryId,
    activityId: m.activityId,
    name: m.name,
    avatarUrl: m.avatarUrl || '',
    content: m.content,
    type: m.type || 'text',
    createdAt: m.createdAt,
    mine: m.senderOpenid === OPENID,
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

/** 发送 1v1 咨询消息 */
async function sendInquiry(event) {
  const { OPENID } = cloud.getWXContext()
  const activityId = event.activityId || event.id
  const inquiryId = event.inquiryId || ''
  const content = String(event.content || '').trim()

  if (!content) throw new Error('消息不能为空')
  if (content.length > 500) throw new Error('消息最多 500 字')

  const { activity, isCreator, inq, inqId, targetUserOpenid } = await resolveInquiryContext(
    activityId,
    inquiryId,
    OPENID
  )

  await checkTextSafe(OPENID, content)

  const now = Date.now()
  const cleanAvatar = cleanAvatarUrl(event.avatarUrl)
  const senderRole = isCreator ? 'creator' : 'user'
  const senderName = isCreator
    ? String(event.name || activity.organizer || activity.creatorName || '发起人')
        .trim()
        .slice(0, 20)
    : String(event.name || '咨询用户')
        .trim()
        .slice(0, 20)

  const msgDoc = {
    inquiryId: inqId,
    activityId,
    senderOpenid: OPENID,
    senderRole,
    name: senderName,
    avatarUrl: cleanAvatar,
    content,
    type: 'text',
    createdAt: now
  }

  const msgRes = await db.collection(COL_INQUIRY_MESSAGES).add({ data: msgDoc })

  const preview = content.length > 60 ? content.slice(0, 60) + '…' : content
  const creatorDisplayName = activity.organizer || activity.creatorName || '活动发起人'

  const buildUpdateData = () => {
    const data = {
      activityTitle: activity.title,
      creatorName: creatorDisplayName,
      lastMessage: preview,
      lastTime: now,
      updatedAt: now
    }
    if (isCreator) {
      data.userUnread = _.inc(1)
      data.creatorUnread = 0
    } else {
      data.creatorUnread = _.inc(1)
      data.userUnread = 0
      data.userName = senderName
      if (cleanAvatar) data.userAvatar = cleanAvatar
    }
    return data
  }

  if (inq) {
    await db.collection(COL_INQUIRIES).doc(inqId).update({ data: buildUpdateData() })
  } else {
    try {
      await db.collection(COL_INQUIRIES).add({
        data: {
          _id: inqId,
          activityId,
          activityTitle: activity.title,
          creatorOpenid: activity.creatorOpenid,
          creatorName: creatorDisplayName,
          userOpenid: targetUserOpenid,
          userName: isCreator ? '咨询用户' : senderName,
          userAvatar: isCreator ? '' : cleanAvatar,
          lastMessage: preview,
          lastTime: now,
          creatorUnread: isCreator ? 0 : 1,
          userUnread: isCreator ? 1 : 0,
          createdAt: now,
          updatedAt: now
        }
      })
    } catch (err) {
      const msg = String((err && (err.errMsg || err.message)) || '')
      if (/exist|duplicate|已存在|重复/i.test(msg)) {
        await db.collection(COL_INQUIRIES).doc(inqId).update({ data: buildUpdateData() })
      } else {
        throw err
      }
    }
  }

  return {
    inquiryId: inqId,
    message: {
      _id: msgRes._id,
      inquiryId: inqId,
      activityId,
      name: senderName,
      avatarUrl: cleanAvatar,
      content,
      type: 'text',
      createdAt: now,
      mine: true,
      senderRole
    }
  }
}

/** 初始化演示数据（仅当活动表为空时执行，可重复调用） */
async function seed() {
  // 写演示数据属于破坏性操作，默认关闭。
  // 需要时在云函数「环境变量」里临时设置 SEED_ENABLED=true，用完记得删掉。
  if (String(process.env.SEED_ENABLED || '').toLowerCase() !== 'true') {
    throw new Error('演示数据初始化已关闭')
  }

  const exist = await db.collection(COL_ACTIVITIES).count()
  if (exist.total > 0) return { skipped: true, count: exist.total }

  const now = Date.now()
  const DAY = 86400000
  const HOUR = 3600000

  const presets = [
    {
      title: '草坪音乐节 · 冬夜开唱',
      category: 'art',
      location: '东校区 · 中心大草坪',
      start: now + 3 * DAY + 2 * HOUR,
      end: now + 3 * DAY + 6 * HOUR,
      deadline: now + 2 * DAY + 22 * HOUR,
      capacity: 200,
      organizer: '校学生会文艺部',
      description: '十组校园乐队接力开唱，民谣、摇滚、后摇一次听够。现场设有热饮与荧光棒领取点，欢迎带上野餐垫来草坪坐一整晚。',
      joiners: 8,
      geo: { latitude: 23.058, longitude: 113.395 },
      radius: 3000,
      groupType: 'chat'
    },
    {
      title: '人工智能前沿讲座：从大模型到智能体',
      category: 'lecture',
      location: '图书馆报告厅 · 三楼',
      start: now + 2 * DAY + 9 * HOUR,
      end: now + 2 * DAY + 11 * HOUR,
      deadline: now + 1 * DAY + 20 * HOUR,
      capacity: 120,
      organizer: '计算机学院 · 学术部',
      description: '围绕大语言模型的训练范式、推理能力与智能体落地展开，结合真实工业案例讲解从基座模型到业务系统的完整链路。',
      joiners: 5,
      geo: { latitude: 23.0602, longitude: 113.3932 },
      radius: 0,
      groupType: 'none'
    },
    {
      title: '周末羽毛球友谊赛',
      category: 'sports',
      location: '体育馆 · 二层 3 号场',
      start: now + 5 * DAY + 5 * HOUR,
      end: now + 5 * DAY + 8 * HOUR,
      deadline: now + 4 * DAY + 12 * HOUR,
      capacity: 32,
      organizer: '羽毛球协会',
      description: '男女混合双打，现场抽签组队。球拍可现场借用，请自备运动鞋与饮用水。',
      joiners: 6,
      geo: { latitude: 23.0571, longitude: 113.3988 },
      radius: 0,
      groupType: 'chat'
    }
  ]

  const names = ['林小满', '陈子昂', '苏晴', '周予安', '许知远', '李沐', '王砚', '赵清和']
  let musicId = ''

  for (const p of presets) {
    const doc = {
      title: p.title,
      category: p.category,
      cover: '',
      location: p.location,
      startTime: p.start,
      endTime: p.end,
      signupDeadline: p.deadline,
      capacity: p.capacity,
      description: p.description,
      organizer: p.organizer,

      geo: p.geo || null,
      visibilityRadius: p.radius || 0,
      groupType: p.groupType || 'none',
      groupQrcode: '',

      creatorOpenid: 'seed_creator',
      creatorName: p.organizer,
      joinCount: p.joiners,
      createdAt: now - DAY,
      updatedAt: now - DAY
    }

    const added = await db.collection(COL_ACTIVITIES).add({ data: doc })
    if (p.groupType === 'chat' && !musicId) musicId = added._id

    for (let i = 0; i < p.joiners; i++) {
      const sOpenid = `seed_${added._id}_${i}`
      await db.collection(COL_SIGNUPS).add({
        data: {
          _id: signupDocId(added._id, sOpenid),
          activityId: added._id,
          openid: sOpenid,
          name: names[i % names.length],
          phone: '',
          remark: '',
          avatarUrl: '',
          createdAt: now - DAY + i * 60000
        }
      })
    }
  }

  // 给第一个群聊活动灌几条演示消息
  if (musicId) {
    const demoMessages = [
      { name: '校学生会文艺部', content: '欢迎加入！演出当天 18:30 开始检票，记得带校园卡。' },
      { name: '林小满', content: '请问可以带野餐垫吗？' },
      { name: '校学生会文艺部', content: '可以的，草坪区域都能坐，晚上有点凉，记得带件外套。' }
    ]

    for (let i = 0; i < demoMessages.length; i++) {
      await db.collection(COL_MESSAGES).add({
        data: {
          activityId: musicId,
          openid: 'seed_creator',
          name: demoMessages[i].name,
          avatarUrl: '',
          content: demoMessages[i].content,
          type: 'text',
          createdAt: now - 2 * HOUR + i * 600000
        }
      })
    }
  }

  return { ok: true, count: presets.length }
}

/* ------------------------------------------------------------------ */
/* 入口                                                                */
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

exports.main = async (event) => {
  const action = event.action

  try {
    await ensureCollections()

    const handler = HANDLERS[action]
    if (!handler) {
      return { code: 1, message: '未知的接口：' + action }
    }

    const data = await handler(event)
    return { code: 0, data }
  } catch (err) {
    console.error('[activity]', action, err)
    return { code: 1, message: err.message || '服务开小差了，请稍后重试' }
  }
}
