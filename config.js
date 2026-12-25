/**
 * ============================================================
 *   《MERRY CHRISTMAS · 粒子圣诞树》 极简配置
 *   你可以在网页右下角点「卡片」->「设计我的话」实时编辑并导出。
 * ============================================================
 */
window.CHRISTMAS_CONFIG = {
  siteTitle: "MERRY CHRISTMAS",

  // 星光信箱仓库（用于管理员密码解锁后，在网页内直接向所有人追加群发新信件）
  mailboxRepo: "shuizhongjushi0910-eng/starry-christmas-tree",
  mailboxBranch: "main",
  mailboxPath: "mailbox.json",

  // 默认背景音乐：经典圣诞八音盒协奏（We Wish You a Merry Christmas + Jingle Bells）
  // 如需替换成自己的 MP3，放入 ./music/ 后填写 customBgmUrl 即可
  customBgmUrl: "",
  customBgmTitle: "自定义圣诞歌",
  defaultTrackId: "christmas-classic",

  // 简约液态玻璃圣诞卡片（可在网页内自由设计与传递分享）
  card: {
    theme: "pine",         // "pine" (松绿玻璃) | "frost" | "obsidian" | "champagne" | "velvet"
    emblem: "pine",        // "pine" | "star" | "snowflake" | "none"
    align: "center",       // "center" | "left"
    to: "To You",
    title: "Merry Christmas",
    body: "Merry Christmas\n\nAt Least Happy Today\n\n祝你一切都好\n\n心想事成",
    footerNote: "Merry Christmas · 2026",
    from: "From 水中居士",
    date: "2026.12.25",
    backNote: ""
  },

  // 初始为空：不预塞任何非用户创作的假照片，只展示你亲手挂上去的拍立得！
  starterPhotos: []
};
