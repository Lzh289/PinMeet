# 活动集 · 微信小程序（云开发版）

活动发布 + 报名的小程序框架，覆盖：**发布活动 → 活动概览 → 活动详情 → 查看参加的人 → 报名 / 取消报名 → 我发布的 / 我报名的**，并支持**定位授权与「附近可见」范围限制**、**微信群二维码 / 活动内群聊**。

- 前端：原生小程序（WXML / WXSS / JS），零第三方 UI 库
- 后端：微信云开发（云函数 + 云数据库），不需要服务器、域名和备案
- 双模式：没开通云开发时自动走本地模拟数据，导入开发者工具即可预览全部流程

---

## 一、先跑起来（约 1 分钟）

1. 打开微信开发者工具 → 导入项目 → 选择 `D:\WeChat tool\微信小程序开发`
2. AppID 已填好（`wxc4cdbf806f8f1094`），直接点确定
3. 编译

此时 `miniprogram/config.js` 里的 `envId` 为空，小程序会**自动使用本地模拟数据**：首页有 6 场演示活动，发布 / 报名 / 取消 / 名单都能完整走通，数据存在手机本地缓存里。

---

## 二、接入云开发（真实数据）

### 1. 开通云开发

开发者工具顶部工具栏 →「云开发」→ 开通 → 新建环境（有免费额度）→ 复制**环境 ID**（形如 `cloud1-9gxxxxxxxxxxx`）。

### 2. 填环境 ID

打开 `miniprogram/config.js`，把 `envId` 改成你的环境 ID：

```js
module.exports = {
  envId: 'cloud1-9gxxxxxxxxxxx',
  // ...
}
```

### 3. 上传云函数

在 `cloudfunctions/activity` 目录上右键 →「上传并部署：云端安装依赖」，等提示上传成功。

### 4. 初始化演示数据（可选）

云开发控制台 → 云函数 → `activity` → 环境变量，临时新增 `SEED_ENABLED=true`；再进入「云端测试」输入：

```json
{ "action": "seed" }
```

会插入 3 场演示活动和报名记录（其中一场带群聊和几条演示消息），用完建议删除 `SEED_ENABLED`。也可以跳过，直接在小程序里发布第一场活动。

### 5. 数据库权限与索引

小程序端**不直接读写数据库**，所有请求都经过云函数（管理员权限），因此集合权限建议设为最严格：

- 云开发控制台 → 数据库 → `activities` / `signups` / `messages` / `inquiries` / `inquiry_messages` → 权限设置 →「所有用户不可读写」

建议加索引（数据库 → 索引管理），数据量大时明显更快：

| 集合 | 索引字段 |
| --- | --- |
| activities | `startTime` 升序；`creatorOpenid` 升序；`visibilityRadius` 升序 |
| signups | `activityId` 升序 + `createdAt` 升序（组合）；`openid` 升序 |
| messages | `activityId` 升序 + `createdAt` 升序（组合） |
| inquiries | `activityId` 升序 + `lastTime` 降序（组合）；`userOpenid` 升序 + `lastTime` 降序；`creatorOpenid` 升序 + `lastTime` 降序 |
| inquiry_messages | `inquiryId` 升序 + `createdAt` 升序（组合） |

> 集合第一次调用云函数时会**自动创建**，不用手动建。

---

## 三、目录结构

```
微信小程序开发/
├── miniprogram/                  # 小程序前端
│   ├── app.js                    # 云开发初始化、全局状态
│   ├── app.json                  # 页面、tabBar、窗口配置
│   ├── app.wxss                  # 全局样式与设计变量
│   ├── config.js                 # ★ 云环境 ID、分类、分页大小
│   ├── pages/
│   │   ├── index/                # 活动概览：定位 / 搜索 / 分类 / 状态 / 分页
│   │   ├── detail/               # 活动详情 + 报名弹层 + 群入口
│   │   ├── create/               # 发布活动（含可见范围、群设置）
│   │   ├── participants/         # 报名名单
│   │   ├── chat/                 # 活动内群聊
│   │   └── mine/                 # 我的：资料 / 我发布的 / 我报名的
│   ├── components/
│   │   ├── activity-card/        # 活动卡片（含距离）
│   │   └── empty-state/          # 空状态
│   └── utils/
│       ├── api.js                # ★ 统一数据层（云函数 / 本地模拟自动切换）
│       ├── mock.js               # 本地模拟数据与业务逻辑
│       ├── location.js           # ★ 定位授权、缓存、距离计算
│       ├── model.js              # 活动状态、时间、进度、距离等展示字段加工
│       ├── profile.js            # 本地用户资料
│       └── util.js               # 日期时间 / 距离格式化
├── cloudfunctions/
│   └── activity/
│       ├── index.js              # ★ 聚合云函数（9 个 action）
│       └── package.json
├── project.config.json
└── project.private.config.json
```

---

## 四、数据模型

### activities（活动）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 活动 ID |
| `title` | string | 活动名称 |
| `category` | string | `lecture` / `sports` / `art` / `volunteer` / `other` |
| `cover` | string | 封面（云存储 fileID），可为空 |
| `location` | string | 地点 |
| `startTime` / `endTime` | number | 开始 / 结束时间戳（毫秒） |
| `signupDeadline` | number | 报名截止时间戳 |
| `capacity` | number | 人数上限，`0` 表示不限 |
| `description` | string | 活动介绍 |
| `organizer` | string | 主办方 |
| `creatorOpenid` | string | 发起人 OpenID |
| `creatorName` | string | 发起人昵称（快照） |
| `joinCount` | number | 已报名人数（冗余计数） |
| `geo` | object \| null | 活动坐标 `{ latitude, longitude }` |
| `visibilityRadius` | number | 可见半径（米），`0` = 不限 |
| `groupType` | string | `none` / `qrcode`（微信群二维码）/ `chat`（内建群聊） |
| `groupQrcode` | string | 微信群二维码（云存储 fileID） |
| `createdAt` / `updatedAt` | number | 创建 / 更新时间戳 |

### signups（报名记录）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 固定为 `活动ID_OpenID`，天然防重复报名 |
| `activityId` | string | 活动 ID |
| `openid` | string | 报名者 OpenID（云函数注入，前端无法伪造） |
| `name` | string | 姓名 |
| `phone` | string | 手机号（只下发给活动创建者） |
| `remark` | string | 备注 |
| `avatarUrl` | string | 头像快照 |
| `createdAt` | number | 报名时间戳 |

### messages（活动内群聊）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `activityId` | string | 所属活动 |
| `openid` | string | 发送者 OpenID |
| `name` / `avatarUrl` | string | 发送者昵称、头像快照 |
| `content` | string | 文本内容（≤ 500 字） |
| `type` | string | 目前只有 `text` |
| `createdAt` | number | 发送时间戳 |

---

## 五、接口一览

所有接口都由云函数 `activity` 按 `event.action` 分发，返回 `{ code, data, message }`，`code === 0` 为成功。

| action | 入参 | 说明 |
| --- | --- | --- |
| `list` | `keyword` `category` `status` `page` `pageSize` `latitude` `longitude` | 活动列表，`status`: `ongoing` / `ended` / `all` |
| `detail` | `id` | 详情 + 我是否已报名 + 前 6 位参与者 |
| `create` | `activity` | 发布活动（含坐标、可见半径、群设置） |
| `join` | `id` `name` `phone` `remark` | 报名（校验截止时间、名额、重复报名） |
| `cancel` | `id` | 取消报名 |
| `participants` | `id` | 报名名单（非创建者看不到手机号） |
| `myCreated` | — | 我发布的活动 |
| `myJoined` | — | 我报名的活动 |
| `messages` | `id` `since` | 拉取群聊消息，`since` 为上次最后一条时间戳 |
| `sendMessage` | `id` `content` `name` `avatarUrl` | 发送群聊消息（校验报名身份） |
| `myInquiries` | `activityId`（可选） | 咨询会话列表（传 `activityId` 查单场活动，不传查“我的”全部咨询） |
| `inquiryMessages` | `activityId` `inquiryId` `since` | 拉取 1v1 咨询消息并清零当前查看方未读数 |
| `sendInquiry` | `activityId` `inquiryId` `content` `name` `avatarUrl` | 发送 1v1 咨询消息（支持报名前预先沟通） |
| `seed` | — | 初始化演示数据（需设置环境变量 `SEED_ENABLED=true`，表为空时才执行） |

---

## 六、已实现 / 可以继续加

已实现：

- 活动概览：关键词搜索、分类筛选、未结束 / 已结束 / 全部切换、下拉刷新、触底加载
- 定位：授权后按距离优先排序，卡片显示「350m / 1.2km」
- 附近可见：发布时可设 500m / 1km / 3km / 5km / 10km / 不限，超出范围的人看不到该活动
- 活动详情：封面、报名进度条、时间地点、报名截止、可见范围、活动介绍、参与者头像墙
- 报名：姓名 / 手机号 / 备注表单、重复报名拦截、名额与截止时间校验、取消报名
- 发布：分类、开始 / 结束 / 截止时间、人数上限、封面（云存储）、地图选点
- 活动群：微信群二维码（报名后可查看、长按识别）/ 内建群聊（仅报名者可进，3 秒轮询）
- 我的：微信头像昵称填写、我发布的 / 我报名的双列表
- 名单：参与者列表，创建者可查看手机号，自己会标记「我」
- 分享：详情页可直接转发给好友

下一步建议：

1. **报名审核**：`signups` 加 `status`（待审核 / 通过 / 拒绝），创建者在名单页操作
2. **活动管理**：活动编辑、提前截止、下架
3. **消息提醒**：用订阅消息在活动开始前提醒报名者
4. **导出名单**：创建者一键导出 Excel（云函数生成后走云存储下载）
5. **管理员后台**：用云开发 CMS 或单独的管理端页面做活动审核

---

## 七、位置与群，这两个功能的边界

**关于「一键拉微信群」**：微信没有开放「自动建群 / 批量拉人进微信群」的接口，任何小程序都做不到。这里实现的是最接近的合规方案：

- 发布者上传微信群二维码 → 报名成功后，详情页才展示二维码 → 用户点击预览、长按识别入群
- 二维码只在报名后可见，云函数会校验身份，避免未报名的人直接拿到二维码
- 群二维码 7 天会过期，建议发布者用「群活码」（企业微信）或定期更换

**关于位置认证**：

- 定位走 `wx.getFuzzyLocation({ type: 'gcj02' })`，用户在首页点「开启」才触发授权，不强制弹窗
- 定位结果缓存 10 分钟（`config.js` 的 `locationTTL`），过期自动重新获取
- 没有定位权限的用户只能看到「不限范围」的活动；有定位的用户按 Haversine 距离过滤
- 可见范围只约束**列表可见性**，拿到分享链接仍可直接打开详情页（这是分享场景需要的行为）

**关于群聊实时性**：当前用 3 秒轮询（`pages/chat/chat.js` 的 `POLL_INTERVAL`），稳定、权限可控。想升级成真·实时可以改用云数据库 `watch` 监听，但要把 `messages` 集合的读权限放开到所有用户，只适合对隐私要求不高的场景。

---

## 八、几个注意点

- **切换模式的唯一开关**是 `miniprogram/config.js` 的 `envId`：留空 = 本地模拟，填了 = 云函数。`utils/api.js` 里 `isCloud()` 负责判断。
- **手机号隐私**：名单接口在云函数里对非创建者执行了 `delete row.phone`，前端也做了隐藏，不要只靠前端。
- **并发报名**：用 `活动ID_OpenID` 作为报名记录的 `_id`，同一个用户不可能产生两条记录；`joinCount` 是冗余计数，极端并发下可能有 1 的误差，需要强一致可以改成事务或实时 `count()`。
- **关键词搜索**用的是云数据库正则，数据量大时建议改用云开发搜索或给标题加分词字段。
- **定位接口需要申请**：`getFuzzyLocation` 属于隐私接口，除了在 `app.json` 的 `requiredPrivateInfos` 里声明，还要在小程序管理后台「开发管理 → 接口设置」申请「获取当前的模糊地理位置」，审核通过后才在真机生效（开发者工具里可以直接模拟）。
- **距离过滤的性能**：云函数里最多取 200 条做内存过滤，活动量大了要改成云数据库的 `geoNear` 聚合 + 地理位置索引。
- **群二维码上传**：本地模拟模式下存的是临时文件路径，重启小程序会失效；切到云开发后存云存储 fileID，长期有效。
- **tabBar 目前是纯文字**，想加图标把 81×81 的 PNG 放进 `miniprogram/images/`，再在 `app.json` 的 `tabBar.list` 里补 `iconPath` / `selectedIconPath`。
