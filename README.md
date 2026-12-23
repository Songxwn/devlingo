# DevLingo · 写给工程师的英语进阶课

> 像闯关一样学英语：每天 15 分钟，把技术里的英语、工作里的表达，练成脱口而出。

DevLingo 是一个以**简体中文为母语、面向计算机 / 网络 / Linux 工程师**的英语学习 PWA。它采用多邻国式的学习路径与即时反馈，把「职场日常沟通 + 技术场景英语」拆成 5 个 CEFR 级别（A1–C1）、10 个单元、30 节短课、270 道练习：既覆盖 Linux、网络排障、云基础设施和日常协作，也包含方案评审会、故障应急会议、跨团队对齐、路线图规划、高管汇报、技术谈判等高阶沟通场景。支持**桌面与移动端**，并同时提供**文字、听力、听写与口语跟读**练习。

整个网站**零构建步骤**，直接运行在 **Cloudflare Workers + Static Assets** 上；语音朗读和语音识别完全在浏览器内完成，不需要任何 API Key。

---

## 功能亮点

- **循序渐进的学习路径**：A1 → A2 → B1 → B2 → C1，10 个单元 × 3 节课，按顺序解锁；有基础可在「我的 → 调整学习起点」跳级（较低级别标记为已通过，不计 XP）。
- **C1 高阶进阶场景**：技术方案评审会、故障应急会议（Incident Bridge）、跨团队对齐会、路线图与优先级评审、高管汇报与电梯演讲、技术谈判与供应商 SLA 评估。
- **鲸鱼娘形象 1:1 还原参考图**：以用户上传的鲸鱼女仆插画为唯一底稿，直接抠出透明角色（不重画、不抽象简化）——海洋蓝长卷发与呆毛、白色蕾丝女仆头饰、两侧蓝色蝴蝶结与白色鱼鳍发饰、深蓝长袖女仆裙、白色荷叶领与蕾丝围裙（喷水蓝鲸徽章）、白色短袜和深蓝玛丽珍鞋；在 1:1 底图上叠加道具与特效，提供 **安静陪伴 / 开心 / 认真思考 / 干饭时间 / 打扫小屋 / 被捏脸 / 摸摸头 / 困困** 8 种状态（`public/img/pet/*.webp`）。首页气泡可点击切换台词并朗读英文，复习站有专属台词，课程中实时陪你做题——答对开心、连对欢呼、答错切到思考表情并安慰，结果页根据正确率切换表情和语音气泡。
- **鲸鱼娘小屋（`/pet`）互动养成**：可以**喂食**（小鱼饭团）、**打扫**（泡泡与小扫帚）、**捏捏脸**、**摸摸头**；饱食度、清洁度、心情会随时间缓慢下降，互动会即时补充数值并增加亲密度、提升等级；点击 8 张「表情与互动图鉴」卡片可预览对应状态并播放英文台词；首页有鲸鱼娘小屋入口横幅，会提示她当前的需求（饿了 / 想打扫 / 想要摸摸头），深夜 23:00–06:00 会自动进入困困状态。
- **6 种题型，270 道练习，全部支持点读与中文对照**
  - 词汇配对（热身，不计错；点击英文卡片即自动朗读，也可用旁边喇叭重听）
  - 语境选择 / 完成句子（**点击选项即自动朗读英文**，并配中文释义；也可点右侧喇叭单独重听）
  - 中译英词块拼句（点击词块会同时朗读单词；作答后展示完整英文句子、中文翻译和整句朗读）
  - 听力理解（听录音选句子；每个选项、听力原文都有中文翻译和朗读）
  - 听力听写（支持慢速、中文提示、首字母提示；作答后给出原文、翻译和整句朗读）
  - 口语跟读（浏览器语音识别打分 + 自评兜底；示范句带中文翻译）
- **文字 + 语音：点选即读，所有学习内容都能点读**
  - 示范朗读使用浏览器 `SpeechSynthesis`，可选美音 / 英音、系统语音和语速（0.70×–1.10×）
  - **点击选项就播放**：选择题、填空题点击任意选项立即朗读该英文；配对题点击英文卡片自动朗读并配对；词块拼句点击词块自动朗读单词
  - 单词、短语、例句、选项、参考答案、听力原文、单元英文标题、每日一句、词库例句、复习条目都提供喇叭按钮或整句朗读
  - 反馈栏会同时展示可朗读的英文参考答案和中文翻译；错题复习列表同样带中文对照
  - 口语跟读使用 `SpeechRecognition`（Chrome / Edge / Safari），按词级匹配度评分；不支持时会自动切换成自评，不卡进度
- **全量中文对照**
  - 90 道选择题（含 30 道听力选择）、30 道填空题的全部 480 个选项均配有中文释义 / 翻译
  - 所有英文例句、对话、听力原文、听写原文、词块目标句、题干英文引句均提供对应中文
  - 自定义生词支持填写英文例句和例句中文翻译
- **多邻国式游戏化，界面更动态**
  - 每日目标（20 / 30 / 50 XP）、连续学习天数、宝石、连对计数
  - 升级版课程进度条：渐变流光、题目刻度、弹性滑块、里程碑脉冲、100% 金色完成态，答对时进度滑块弹跳
  - 即时反馈：底部反馈栏弹入、正确 / 错误图标动效与震动、选项高亮动画、连对徽章弹跳、解析、可朗读参考答案
  - 结果页：动态正确率圆环、XP / 宝石 / 用时、今日目标进度、带中文释义的可点读新词、彩纸庆祝
  - 动态光晕极光背景、旋转轨道与二次元吉祥物、可点击对话气泡、卡片悬浮抬升、按钮扫光、当前节点脉冲轨道、渐变标题、12 枚成就徽章（含「高阶沟通者」「会议掌控者」）、近 7 天学习柱状图
  - 加载页、404、加载失败页、词库空状态、复习站和结果页均有「鲸鱼娘」陪伴与台词，课程顶部的「鲸鱼娘学习搭子」会随答题实时切换表情和气泡
  - 鲸鱼娘小屋有海洋气泡舞台、可点击朗读的双语气泡、动态数值条、四个互动按钮、飘浮道具 / 数值特效与 8 张状态图鉴卡片
- **智能复习站**
  - 基于 Leitner 间隔重复：答对后间隔 1 → 3 → 7 → 14 → 30 → 60 天
  - 课内错题立即进入复习队列；每课的重点输出题次日进入复习
  - 「最近易错」列表、未来复习计划、随机巩固
- **词库 / 生词本**
  - 120 个课程核心词汇自动收集（完成课程时）；点喇叭听发音
  - 搜索、筛选（全部 / 学习中 / 已掌握 / 收藏）、标记掌握、收藏
  - 自定义添加生词（英文、中文释义、例句），可删除
- **数据本地优先**
  - 进度保存在浏览器 `localStorage`，不上传服务器
  - 支持导出 JSON 备份、导入恢复、重置
- **PWA**
  - 可安装到桌面 / 主屏幕；Service Worker 缓存应用外壳、课程数据与静态资源，离线也能打开已缓存内容
- **响应式 & 无障碍**
  - 桌面侧边栏、平板三栏卡片、手机底部标签栏 + 卡片横滑
  - 语义化按钮、键盘快捷键（`Enter` 继续/检查、`1–4` 选项、`Backspace` 删词块、`Esc` 退出）、焦点样式、`prefers-reduced-motion` 支持

---

## 课程大纲

| 级别 | 单元 | 主题 | 三节课 | 你会学到 |
| --- | --- | --- | --- | --- |
| A1 入门 | 第 1 单元 | 初入职场 | 你好，新同事 / 我的工位 / 第一天任务 | 自我介绍、办公设备、确认截止时间 |
| A1 入门 | 第 2 单元 | 计算机与文件 | 认识电脑 / 文件与文件夹 / 网络与账号 | 硬件软件、路径、登录与密码 |
| A2 初级 | 第 3 单元 | Linux 终端日常 | 登录与命令行 / 文件与权限 / 服务与日志 | 终端操作、权限、服务重启与日志 |
| A2 初级 | 第 4 单元 | 网络排障基础 | IP 与端口 / DNS 与连通性 / 排障对话 | IP、端口、DNS、ping/curl、同步进展 |
| B1 中级 | 第 5 单元 | 网络与基础设施 | 路由与交换 / 防火墙与 VPN / 云与虚拟化 | VLAN、网关、安全策略、容器与实例 |
| B1 中级 | 第 6 单元 | 职场协作 | 站会与进度 / 邮件与即时消息 / 会议与需求 | 进展与阻塞、得体邮件、澄清需求 |
| B2 中高级 | 第 7 单元 | 进阶技术沟通 | 变更与上线 / 故障复盘 / 架构评审 | 灰度与回滚、无责复盘、权衡与风险 |
| B2 中高级 | 第 8 单元 | 影响力与职业发展 | 技术演讲 / 谈判与分歧 / 面试与职业规划 | 答问衔接、折中方案、STAR 项目故事 |
| C1 高阶 | 第 9 单元 | 技术沟通会议 | 技术方案评审会 / 故障应急会议 / 跨团队对齐会 | 回应质疑并收敛结论、应急分工与高管同步、处理依赖冲突并锁定负责人 |
| C1 高阶 | 第 10 单元 | 高阶影响力沟通 | 路线图与优先级评审 / 高管汇报与电梯演讲 / 技术谈判与供应商评估 | 管理范围并给出替代方案、60 秒讲清风险与诉求、SLA 条款与交换条件 |

每节课固定 9 题：配对 → 语境选择 → 完成句子 → 中译英 → 听力理解 → 听写 → 中译英 → 情景选择 → 口语跟读，约 7 分钟。完整数据位于 [`public/data/curriculum.json`](public/data/curriculum.json)。

---

## 技术架构

```text
浏览器（PWA / SPA）
├── public/index.html           单页外壳 + 加载占位 + 无 JS 提示
├── public/css/app.css          完整设计系统与响应式样式（无 UI 框架）
├── public/js/
│   ├── app.js                  路由、壳层、学习路径、鲸鱼娘小屋、复习站、词库、我的
│   ├── lesson.js               学习引擎（6 种题型、反馈、成绩页）
│   ├── store.js                进度 / 经验 / 连续天数 / 间隔重复 / 设置 / 鲸鱼娘照顾状态
│   ├── curriculum.js           课程查询与索引
│   ├── speech.js               TTS、语音识别、WebAudio 提示音
│   ├── utils.js                答案标准化、LCS 口语评分等
│   └── icons.js                内联 SVG 图标集
├── public/data/curriculum.json 课程与每日一句数据（静态 JSON）
├── public/sw.js                Service Worker 离线缓存
├── public/manifest.webmanifest PWA 清单 + PNG/SVG 图标
└── public/img/pet/             鲸鱼娘 1:1 参考图抠像 + 8 种状态 WebP + 头像 PNG

Cloudflare Worker（src/worker.js）
├── /api/*      JSON API（/api/health、/api/version）
└── 其他路径    ASSETS 静态资源 + SPA 回退
```

- **无需构建、无第三方运行时依赖**：没有 React/Vue/打包器/外链字体或 CDN；HTML、CSS、原生 ES Modules 直接部署。
- **Cloudflare 配置**（[`wrangler.toml`](wrangler.toml)）：`[assets]` 指向 `./public`，绑定 `ASSETS`，`not_found_handling = "single-page-application"`，`run_worker_first = true`，因此 `/review`、`/vocab`、`/pet`、`/lesson/a1-u1-l1` 等前端路由可直接刷新或分享。
- **语音**：`SpeechSynthesis` 负责朗读，`webkitSpeechRecognition / SpeechRecognition` 负责跟读识别；提示音用 WebAudio 合成，无任何音频文件或云端 TTS 费用。
- **数据**：全部学习状态存在浏览器 `localStorage` 的 `devlingo:state:v1` 键中；换设备请用「我的 → 导出学习数据」。

### 浏览器支持

| 能力 | Chrome / Edge | Safari（macOS / iOS） | Firefox |
| --- | --- | --- | --- |
| 界面、进度、复习、词库 | ✅ | ✅ | ✅ |
| 示范朗读（TTS） | ✅ | ✅ | ✅（依赖系统语音） |
| 语音识别跟读 | ✅ | ✅（Safari 14.1+ / iOS 14.5+，需 HTTPS 与麦克风权限） | ❌ 自动切换为「自评完成」 |

> 语音识别在部分浏览器中依赖网络服务；若识别失败、没有麦克风权限或环境不支持，页面会给出提示并始终提供「完成自评 / 仍然继续」的兜底，不会阻断学习。

---

## 部署到 Cloudflare Workers

### 方式一：Workers Builds（推荐，Git 推送即部署）

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Workers** → **Import a repository**（或进入 Workers Builds）。
2. 选择本仓库 `Songxwn/devlingo`，分支 `main`。
3. 构建配置：
   - **Build command**：留空（项目无需构建）
   - **Deploy command**：`npx wrangler deploy`
   - 根目录：`/`
4. 保存并部署。首次部署后即可通过 `https://devlingo.<你的子域>.workers.dev` 访问；可在 **Settings → Domains & Routes** 绑定自定义域名。

### 方式二：本地 Wrangler CLI

需要 Node.js ≥ 20：

```bash
npm install          # 可选：安装 wrangler 4；也可以直接 npx wrangler
npx wrangler login   # 或设置 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID
npx wrangler deploy
```

本地预览（可选）：`npm run dev`，默认 http://localhost:8787 。

### 方式三：GitHub Actions 自动部署

仓库已包含 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)。在 GitHub 仓库 **Settings → Secrets and variables → Actions** 添加：

| Secret | 说明 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API Token，权限至少包含 **Workers Scripts: Edit**（可用模板 “Edit Cloudflare Workers”） |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID（Dashboard 右侧或 Workers 页面可见） |

配置后推送到 `main` 会自动执行 `npx --yes wrangler@4 deploy`；未配置这两个 Secret 时工作流会跳过部署并给出提示，不会报错。

### 验证部署

```bash
curl https://<你的域名>/api/health
# {"ok":true,"service":"devlingo","version":"2.0.0",...}
```

也可以直接访问 `/review` 或 `/lesson/a1-u1-l1` 确认 SPA 回退正常。

---

## 使用说明

1. 首次打开默认从 **A1 第 1 单元第 1 课**开始；点击首页「开始第一课 / 继续学习」，或点击路径上的节点查看本课词汇后再开始。
2. 每节课中：
   - 所有选项都带中文释义，点击选项右侧喇叭可听英文发音；作答后底部会显示可朗读的参考答案与中文翻译
   - 选择题 / 填空题可用鼠标或数字键 `1–4`
   - 词块拼句点击词块时自动朗读单词，`Backspace` 删除最后一个词块；检查后点击参考答案喇叭可听整句
   - 听写支持重播、慢速、中文提示和首字母提示
   - 跟读先听示范，再点麦克风朗读；识别不理想可「再试一次」或「仍然继续」
   - `Esc` 或左上角 × 退出（会二次确认）；退出后错题仍会保留在复习站
3. 鲸鱼娘小屋：点击侧边栏 / 底部导航的「小屋」，或首页的鲸鱼娘入口横幅进入 `/pet`。点「喂食 / 打扫 / 捏捏脸 / 摸摸头」与鲸鱼娘互动，数值条和亲密度会立即更新并播放英文台词；点下方「表情与互动图鉴」卡片可以预览 8 种状态；点舞台上的气泡会朗读当前英文台词。鲸鱼娘的状态与学习进度一起保存在本机。
4. 有基础的学习者：首页「调整学习起点」或「我的 → 调整学习起点」，选择 A2 / B1 / B2 即可跳过较低级别（标记为已通过，不计 XP，不收集词汇）。起点只能向上调整，想从头开始请重置学习数据。
5. 换设备：在「我的 → 数据与备份」导出 JSON，在新设备导入即可。
6. 麦克风权限：跟读首次使用时会请求权限；如误点拒绝，可在浏览器地址栏的站点设置里重新允许，或使用自评。

---

## 项目结构

```text
.
├── .github/workflows/deploy.yml   # 可选：GitHub Actions 自动部署
├── public/
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── favicon.svg
│   ├── sw.js
│   ├── css/app.css
│   ├── data/curriculum.json
│   ├── icons/
│   ├── img/pet/*.webp, avatar.png
│   └── js/{app,lesson,store,curriculum,speech,utils,icons}.js
├── src/worker.js                  # Worker 入口：/api/* + ASSETS + SPA 回退 + 安全响应头
├── wrangler.toml
├── package.json
├── LICENSE
└── README.md
```

---

## 维护与二次开发

- **更新静态资源后**：请同步修改 `public/sw.js` 顶部的 `CACHE_VERSION`（当前为 `devlingo-v2.0.0`），并同步更新 `src/worker.js`、`package.json` 和页面「关于」中的版本号，否则已安装 PWA 的用户可能继续使用旧缓存一个生命周期。同时如有新文件，加入 `CORE_ASSETS`。
- **鲸鱼娘形象素材**：`public/img/pet/` 下的 `idle / happy / think / eat / clean / pinch / pat / sleepy.webp` 均为 640×820 透明背景，`avatar.png` 为 320×320 头像。它们**不是重画的抽象 SVG**，而是先把用户提供的鲸鱼女仆参考图抠成透明角色（1:1 底图），再用 SVG 道具与特效叠加生成：`happy` 叠加腮红、爱心、星星与音符；`think` 叠加思考气泡与问号；`eat` 叠加小鱼饭团与餐具；`clean` 叠加扫帚、泡泡与闪光；`pinch` 叠加从两侧伸入的捏脸小手与挤压线；`pat` 叠加头顶摸头的手与爱心；`sleepy` 叠加 Zzz 与月亮。因为当前环境无法调用 AI 重绘表情，角色五官沿用参考图原貌，情绪通过腮红、道具、手部与特效表达；替换时保持 640×820 透明画布即可复用现有布局。`public/icons/` 下的 PWA 图标同样由该参考图角色头部裁切生成。
- **鲸鱼娘照顾数值**：逻辑在 `public/js/store.js` 的 `applyPetDecay / getPetInfo / carePet`，动作加成在 `PET_CARE`，衰减为每小时饱食 -3、清洁 -2.2、心情 -1.4（下限 8 / 8 / 10）；页面与状态映射在 `public/js/app.js` 的 `PET_STATES / PET_ACTION_UI / renderPet`。交互 3.4 秒后会回到默认状态（深夜为困困）。
- **修改课程内容**：直接编辑 `public/data/curriculum.json`。每节课的 `exercises` 按固定顺序包含 `match / choice / fill / wordbank / choice(audioOnly) / dictation / wordbank / choice / speak`；`choice.answer`、`fill.answer` 为选项下标（从 0 开始）；`choice.optionZh`、`fill.optionZh` 是与 `options` 等长的中文翻译；`choice.promptEn` / `choice.promptEnZh` 用于中文情景题干里引用的英文句子；`wordbank.answer` 为目标英文整句，`distractors` 为单个干扰词块；`dictation.hint` 为首字母提示。题目 ID 会自动在加载时按 `lessonId:index` 生成。
  - 新增或删除选项时，请同步维护 `optionZh` 长度；题干里的英文引句建议填入 `promptEn` 与 `promptEnZh`，界面会自动提供点读和中文对照。
  - 目前 `store.js` 的复习种子取「最后一个 wordbank + 最后一个 speak」，间隔重复按 `lessonId:index` 记录；若调整题型顺序，请同步检查 `completeSession` 与 `lesson.js` 的 `finishExercise`。
- **修改 API**：编辑 `src/worker.js` 的 `handleApi`；`/api/*` 已配置为 Worker 优先处理。
- **更换品牌色**：主要色值集中在 `public/css/app.css` 顶部的 `:root` 变量；课程单元的强调色在 `curriculum.json` 每个 `unit` 的 `color` / `tint`。
- **扩展语音**：`public/js/speech.js` 封装了语音选择、朗读、识别器创建与提示音；若要接入云端 TTS / 发音评估，可在此模块替换实现。

### 数据与隐私

- 不收集账号、邮箱或学习内容；没有后端数据库、没有分析脚本、没有第三方字体或 CDN。
- 语音合成与识别由浏览器及其底层服务提供，具体数据处理方式取决于浏览器厂商。
- 清除浏览器站点数据会同时清除学习进度，请先导出备份。

---

## License

[MIT](LICENSE) © 2026 Songxwn
