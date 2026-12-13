/**
 * 全局配置
 *
 * 【第一次运行】
 *   envId 留空 -> 自动使用本地模拟数据，无需任何后端，直接就能预览全部页面和流程。
 *   数据存放在手机本地缓存（Storage），换设备/清缓存会重置。
 *
 * 【接上真实后端】
 *   1. 微信开发者工具左上角点「云开发」，开通并创建环境，复制「环境 ID」（形如 cloud1-9gxxxxxxxxxxx）
 *   2. 把下面的 envId 改成你的环境 ID
 *   3. 右键 cloudfunctions/activity 目录 ->「上传并部署：云端安装依赖」
 *   4. 重新编译，小程序就会自动改走云函数 + 云数据库
 */
module.exports = {
  // 云开发环境 ID，留空则使用本地模拟数据
  envId: 'cloud1-d1gqalb4o1007a180',

  // 云函数名称（与 cloudfunctions 下的目录名一致）
  cloudFunctionName: 'activity',

  // 单次列表拉取条数
  pageSize: 10,

  // 活动分类
  categories: [
    { key: 'all', name: '全部' },
    { key: 'lecture', name: '讲座' },
    { key: 'sports', name: '运动' },
    { key: 'art', name: '文艺' },
    { key: 'volunteer', name: '志愿' },
    { key: 'other', name: '其他' }
  ],

  // 活动可见范围（米），0 = 不限，所有登录用户都能看到
  // 适配 wx.getFuzzyLocation（约 1km 精度），最小档位设为 1km
  visibilityOptions: [
    { value: 0, name: '不限' },
    { value: 1000, name: '1km' },
    { value: 3000, name: '3km' },
    { value: 5000, name: '5km' },
    { value: 10000, name: '10km' },
    { value: 20000, name: '20km' }
  ],

  // 活动群形式
  // 微信没有开放自动建群/拉群接口，'qrcode' 为“报名后展示群二维码，长按识别入群”
  groupOptions: [
    { value: 'none', name: '不提供' },
    { value: 'qrcode', name: '微信群二维码' },
    { value: 'chat', name: '活动内群聊' }
  ],

  // 定位缓存有效期：10 分钟，过期后重新获取
  locationTTL: 10 * 60 * 1000
}
