# 活动集 · 微信小程序

基于 **原生微信小程序 + 微信云开发** 的轻量级活动发布与报名平台。围绕**「按地理位置发现附近活动」「报名前透明查看参与者」「报名前 1 对 1 预先沟通」**三大核心场景设计，支持本地模拟与云开发双模式运行。

---

## 核心特性

- **附近可见与距离排序**
  - 发布活动时可在地图选点并设置可见范围（`不限 / 1km / 3km / 5km / 10km / 20km`），超出范围的访客无法在广场列表看到该活动。
  - 首页基于 `wx.getFuzzyLocation` 模糊定位与 Haversine 球面距离计算，开启定位后优先展示附近活动并显示实时距离。
- **报名前 1 对 1 私信咨询**
  - 潜在参与者无需先报名，即可在活动详情页点击「咨询」直接向发起人私信提问。
  - 发起人可在「活动咨询」列表查看提问者是否已报名；双方均可在「我的 - 咨询消息」中找回历史会话与未读提醒。
- **参与者透明与隐私保护**
  - 详情页展示报名者头像墙，名单页可查看完整参与者列表；手机号与备注仅对活动发布者及本人下发，其余访客自动脱敏。
- **报名后社群连接**
  - 支持**活动内专属群聊**（仅报名者与发起人可进，支持增量拉取与滚动防打断）或**微信群二维码**（报名后解锁查看）。
- **双主题视觉与动效**
  - 内置**「波普海报」**（明黄印刷网点 + 黑框白底实体按压）与**「极光光感」**（暖白磨砂玻璃 + 深曜石）两套完整界面风格，支持顶栏与个人中心实时无刷新切换。
- **云开发与本地模拟双模式**
  - `miniprogram/config.js` 的 `envId` 留空时自动使用本地缓存模拟数据，导入微信开发者工具即可预览全流程；填入云环境 ID 并部署云函数后无缝切换为真实后端。

---

## 目录结构

```text
├── miniprogram/                    # 小程序前端
│   ├── app.js                      # 云开发初始化、全局状态与主题恢复
│   ├── app.json                    # 页面路由、自定义 tabBar、隐私接口声明
│   ├── app.wxss                    # 双主题设计变量与全局动效
│   ├── config.js                   # 云环境 ID、分类、可见范围、分页与缓存配置
│   ├── custom-tab-bar/             # 悬浮自定义底部导航栏（含未读消息红点）
│   ├── components/
│   │   ├── activity-card/          # 票券式活动卡片（含日期角标、距离、进度条）
│   │   └── empty-state/            # 空状态组件
│   ├── pages/
│   │   ├── index/                  # 活动广场：定位 / 搜索 / 分类 / 状态 / 分页
│   │   ├── detail/                 # 活动详情：海报 / Bento 信息 / 名单 / 报名抽屉
│   │   ├── create/                 # 发布活动：实时海报预览 / 地图选点 / 地理围栏
│   │   ├── participants/           # 报名名单（发布者可见手机号与备注）
│   │   ├── inquiries/              # 活动咨询列表（发起人查看与回复）
│   │   ├── chat/                   # 双模式聊天页（活动群聊 & 1v1 咨询）
│   │   └── mine/                   # 个人中心：资料 / 主题切换 / 发布 / 报名 / 咨询
│   └── utils/
│       ├── api.js                  # 统一数据层（云函数 / 本地模拟自动切换）
│       ├── mock.js                 # 本地模拟数据与完整业务逻辑
│       ├── location.js             # 模糊定位授权、TTL 缓存与距离计算
│       ├── model.js                # 活动状态机、双主题色板与展示字段加工
│       ├── nav.js                  # 自定义导航栏胶囊度量适配
│       ├── profile.js              # 本地用户资料读写
│       ├── theme.js                # 双主题状态管理与持久化
│       └── util.js                 # 日期时间与距离格式化
├── cloudfunctions/
│   └── activity/
│       ├── config.json             # 云调用权限声明（security.msgSecCheck）
│       ├── index.js                # 后端聚合云函数
│       └── package.json
└── project.config.json             # 小程序项目配置
```

---

## 快速开始

### 1. 获取项目与本地预览（无需后端）

1. 克隆仓库到本地：
   ```bash
   git clone https://github.com/Lzh289/---.git
   ```
2. 使用 **微信开发者工具** 导入项目根目录，并填写你自己的测试号或小程序 `AppID`。
3. 如需先在本地体验完整交互，可将 `miniprogram/config.js` 中的 `envId` 置为空字符串 `''`，编译后小程序会自动加载本地演示数据。

### 2. 接入微信云开发（生产环境）

1. 在微信开发者工具顶部点击「云开发」，开通并新建云环境，复制**环境 ID**（形如 `cloud1-xxxxxxxx`）。
2. 修改 `miniprogram/config.js` 中的 `envId` 为你的环境 ID：
   ```js
   module.exports = {
     envId: 'your-cloud-env-id',
     // ...
   }
   ```
3. 在 `cloudfunctions/activity` 目录上右键选择 **「上传并部署：云端安装依赖」**。
4. **（可选）初始化演示数据**：在云开发控制台 → 云函数 → `activity` → 环境变量中临时添加 `SEED_ENABLED=true`，随后在云端测试输入 `{ "action": "seed" }` 执行即可（仅在活动集合为空时生效，用完建议移除该环境变量）。

### 3. 数据库权限与索引建议

小程序端不直接读写云数据库，所有请求统一由云函数以管理员权限校验后处理，建议将以下集合权限均设为 **「所有用户不可读写」**（集合会在首次调用云函数时自动创建）：

| 集合 | 说明 | 推荐索引 |
| --- | --- | --- |
| `activities` | 活动主表 | `startTime` 升序；`creatorOpenid` 升序；`visibilityRadius` 升序 |
| `signups` | 报名记录（`_id` 为 `活动ID_OpenID` 防重） | `activityId` 升序 + `createdAt` 升序；`openid` 升序 |
| `messages` | 活动内群聊消息 | `activityId` 升序 + `createdAt` 升序 |
| `inquiries` | 1v1 咨询会话 | `activityId` 升序 + `lastTime` 降序；`userOpenid` 升序 + `lastTime` 降序；`creatorOpenid` 升序 + `lastTime` 降序 |
| `inquiry_messages` | 1v1 咨询消息 | `inquiryId` 升序 + `createdAt` 升序 |

---

## 云函数接口一览

所有接口通过云函数 `activity` 的 `event.action` 分发，统一返回 `{ code, data, message }`（`code === 0` 表示成功）：

| action | 入参 | 说明 |
| --- | --- | --- |
| `list` | `keyword` `category` `status` `page` `pageSize` `latitude` `longitude` | 活动列表与地理可见范围过滤 |
| `detail` | `id` | 活动详情、报名状态、前 6 位参与者与咨询未读数 |
| `create` | `activity` | 发布活动（含坐标、可见半径、群设置与内容安全校验） |
| `join` | `id` `name` `phone` `remark` `avatarUrl` | 报名（防重复报名与并发防超卖） |
| `cancel` | `id` | 取消报名并释放名额 |
| `participants` | `id` | 报名名单（手机号与备注仅对创建者与本人下发） |
| `myCreated` | — | 我发布的活动 |
| `myJoined` | — | 我报名的活动 |
| `messages` | `id` `since` | 拉取活动群聊消息（支持增量拉取） |
| `sendMessage` | `id` `content` `name` `avatarUrl` | 发送群聊消息（校验报名身份） |
| `myInquiries` | `activityId`（可选） | 咨询会话列表（单场活动咨询或全局“我的”咨询） |
| `inquiryMessages` | `activityId` `inquiryId` `since` | 拉取 1v1 咨询消息并清零当前查看方未读数 |
| `sendInquiry` | `activityId` `inquiryId` `content` `name` `avatarUrl` | 发送 1v1 咨询消息（支持报名前预先沟通） |
| `seed` | — | 初始化演示数据（需配置 `SEED_ENABLED=true`） |

---

## 隐私与上线配置说明

- **定位接口申请**：真机使用定位能力需在微信小程序管理后台「开发管理 → 接口设置」中申请开通 **「获取当前的模糊地理位置（`getFuzzyLocation`）」** 与 **「打开地图选择位置（`chooseLocation`）」**。
- **内容安全检测**：云函数在发布活动、填写报名信息及发送聊天/咨询消息时均接入了 `security.msgSecCheck` 文本内容安全校验。
- **隐私数据隔离**：群二维码仅在报名后或对发起人下发；参与者手机号、备注与 `openid` 在云函数侧完成权限过滤，不依赖前端隐藏。
