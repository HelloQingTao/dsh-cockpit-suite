    // ---------- 样式（一次性注入） ----------

    const STYLE_TEXT = `
/* ===== 会话标签页导航 ===== */
header.${NS}-compact .wSkVaW_crumbs{display:none!important;}
header.${NS}-compact [class*="crumbCurrent"]{display:none!important;}
header.${NS}-tabbar-on .${NS}-titlebar-running{display:none!important;}
header.${NS}-tabbar-on .wSkVaW_crumbs{display:none!important;}
header.${NS}-tabbar-on [class*="crumbCurrent"]{display:none!important;}
/* 会话页 header 去掉底部分隔线，样式对齐右侧栏头部（用户 2026-11-15 标签页导航需求，2026-11-20 扩展到标题栏/侧边栏/默认全部导航模式）。
   ${NS}-hdr 由 HeaderExtras 在所有会话页 header 上维护；onerow 是标签页导航的旧类，保留兜底。 */
header.${NS}-hdr,header.${NS}-onerow{border-bottom:none!important;}
.${NS}-tabbar-host{flex:0 0 auto;width:100%;min-width:0;z-index:3;}
/* 并行会话：全宽合并页签条（跨主区+所有并排列，置顶第一行） */
/* 高度与「非 unified 自然文档流」的标签条严格一致(=25px：min-height24+1px 底边)，
   切换有/无右栏的会话时标签条与下方内容不再上下弹跳(用户 2026-11-15 反馈)。
   2026-11-15 标签条密度收紧：标签高 32→24px、整条 33→25px(用户要求减少空间占用)。 */
.${NS}-tabbar-host.${NS}-tabbar-unified{position:absolute;top:0;z-index:40;width:auto;min-width:0;height:var(--dsk-tabs-h,25px);box-sizing:border-box;border-bottom:1px solid transparent;background:transparent;}
.${NS}-tabbar-host.${NS}-tabbar-unified .${NS}-tabbar{height:var(--dsk-tabs-h,25px);min-height:var(--dsk-tabs-h,25px);}
.${NS}-unified [class*="centerCol"]{padding-top:var(--dsk-tabs-h,25px)!important;box-sizing:border-box;}
.${NS}-unified [data-dockkit-pane]{padding-top:var(--dsk-tabs-h,25px)!important;box-sizing:border-box;}
/* 页签条改透明后：宿主给「第一个停靠列」的 pane 挂的 border-left(.5px solid --dsw-alias-border-l4) 从 y=0 全高画起，会钻进透明页签条顶部 25px 露一小截线。把它清成透明，改用背景线「从页签条下沿(y=25px)开始画到栏底」，下方分隔线照旧、顶端不再有线（单栏/不分栏时此选择器无匹配，零影响）。 */
html:root [data-dockkit-host="dock"][data-dockkit-column="0"] > [data-dockkit-pane]{border-left-color:transparent!important;background-image:linear-gradient(var(--dsw-alias-border-l4,rgba(0,0,0,.16)),var(--dsw-alias-border-l4,rgba(0,0,0,.16)))!important;background-size:1px 100%!important;background-origin:border-box!important;background-clip:border-box!important;background-position:0 var(--dsk-tabs-h,25px)!important;background-repeat:no-repeat!important;}
.${NS}-tabbar-tab.${NS}-tabbar-tab-mirror::before{content:'';position:absolute;left:2px;top:5px;bottom:5px;width:2px;border-radius:2px;background:var(--dsw-alias-brand-primary,#5b8cff);opacity:.5;}
.${NS}-tabbar-tab.${NS}-tabbar-tab-mirror .${NS}-tabbar-tab-ic{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 20%,transparent);color:var(--dsw-alias-brand-primary,#5b8cff);}
.${NS}-tabbar{display:flex;align-items:stretch;gap:0;padding:0 3px;min-height:24px;box-sizing:border-box;background:transparent;border-bottom:1px solid transparent;}
.${NS}-tabbar-scroll{position:relative;display:flex;align-items:stretch;gap:0;flex:1 1 auto;min-width:0;overflow-x:hidden;overflow-y:hidden;scrollbar-width:thin;}
.${NS}-tabbar-scroll::-webkit-scrollbar{height:4px;}
.${NS}-tabbar-scroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.3));border-radius:2px;}
/* 压缩模式：隐藏宿主第二行（视图切换 对话/上下文 + 任务胶囊），标题区只留一行 */
header.${NS}-compact div[class*="_tabs"]{display:none !important;}
header.${NS}-compact{height:auto !important;min-height:0 !important;grid-template-rows:auto !important;padding-top:6px !important;padding-bottom:6px !important;row-gap:0 !important;}
/* ===== 标题栏单行（方案A）：标题行 + 视图切换行压平为同一行 =====
   仅当 tabBar 开 + 会话页 + 单行开关开时，HeaderExtras 给 header 打 .NS-onerow。
   展开态：_titleRow 与 _tabs 都 display:contents，子项按 order 排成（用户 2026-11-14 定）：
   [视图切换 对话/上下文/⋯][⚙收纳框里的功能 创造模式/后台任务…] …… [胶囊][搜索/更多/右栏]。
   即「视图优先」；清单胶囊落在右栏按钮组左侧（不贴⚙）。空间不足：JS 追加
   .NS-onerow-collapsed → 隐藏 _tabs 行，并把次要项收进 ... 菜单。 */
header.${NS}-onerow{display:flex !important;align-items:center !important;flex-wrap:nowrap !important;height:auto !important;min-height:0 !important;grid-template-rows:auto !important;padding-top:6px !important;padding-bottom:6px !important;row-gap:0 !important;column-gap:8px !important;overflow:visible !important;}
header.${NS}-onerow div[class*="headerLeading"]{order:0;flex:0 0 auto;}
header.${NS}-onerow > div:not([class*="headerLeading"]):not(.${NS}-capsule-box){display:contents !important;}
/* 宿主把标题+动作包在 _titleCluster(flex:1) 里，必须一并 contents 化，否则它会撑宽把视图顶到右侧 */
header.${NS}-onerow div[class*="_titleRow"],
header.${NS}-onerow div[class*="_titleCluster"]{display:contents !important;}
/* 视图切换行(_tabs)保留为真实盒子：宿主用 row.clientWidth 换算能显示几个视图
   (floor((clientWidth-48)/120))，display:contents 会让它宽度=0 → 只显示「对话」、
   把「上下文」等挤进 ⋯。宽度由 compute() 按「实际注册视图数 × 120 + 48」动态写入
   inline min-width（视图数是运行时可变的，不能写死）；这里的 288 只是首帧兜底。 */
/* gap 用 27px：宿主 _viewTabs 内部标签间距是 32px，标签两侧各有约 5px 内距，
   故 ⋯ 距上一个标签文字的视觉间距 ≈ gap+5；27+5≈32px，与「对话/上下文」间距一致。
   （min-width 留下的空白由 compute() 里的 marginRight 负值收掉，见 dsh-cockpit-onerow 逻辑） */
header.${NS}-onerow div[class*="_tabs"]{display:flex !important;flex:0 0 auto !important;width:auto !important;min-width:288px;align-items:center;gap:27px;order:1;margin-top:0 !important;padding-left:0 !important;flex-wrap:nowrap !important;}
/* 单行视图行 _tabs 用负 margin-right 收掉 min-width 空白，其物理盒子(z-index:1)会越过自身内容、
   盖住紧随其后的 headerActions 按钮（收纳⚙/搜索/更多/右栏）→ 点击被 tabs 吃掉、点不动。
   只在本插件 onerow 作用域把这些交互按钮抬到 tabs 之上，不动宿主全局选择器。 */
header.${NS}-onerow .${NS}-extras-btn,
header.${NS}-onerow [aria-label="Search in conversation"],
header.${NS}-onerow [aria-label="More actions"],
header.${NS}-onerow [aria-label="Open right sidebar"],
header.${NS}-onerow [aria-label="More conversation views"],
/* 宿主 job-list 的后台任务胶囊也在同一槽、同被 tabs 盒盖住左半 → 一并抬起来 */
header.${NS}-onerow [data-slot="conversation.session.header.actions"] button{position:relative !important;z-index:5 !important;}
header.${NS}-onerow nav[class*="_crumbs"],
header.${NS}-onerow [class*="crumbCurrent"]{display:none !important;}
header.${NS}-onerow div[class*="_viewTabs"]{order:1;flex:0 0 auto;min-width:0;}
header.${NS}-onerow span[class*="_viewsMoreAnchor"],
header.${NS}-onerow span[class*="_viewsMore"]{order:2;flex:0 0 auto;}
header.${NS}-onerow div[class*="_headerActions"]{order:3;flex:0 0 auto;display:flex;align-items:center;gap:6px;min-width:0;}
/* 「收纳（收起这些项）」滑块图标要钉在左侧动作组的最后（后台任务之后），
   宿主/其它插件插进来的后台任务 div 默认 order:0，故给收纳一个更大 order 把它排到末尾。 */
header.${NS}-onerow div[class*="_headerActions"] .${NS}-extras{order:9;}
header.${NS}-onerow div[class*="_headerUtilities"]{order:5;flex:0 0 auto;margin-left:auto;}
header.${NS}-onerow div[class*="_headerCorner"]{order:6;flex:0 0 auto;}
/* 右栏三个图标按钮（会话内搜索 / More actions / 右栏开关）间距统一为 8px：utilities 内 gap 默认即 8px；headerCorner 原生 margin-left:8px 再叠加 header column-gap:8px 会变成 16px，这里把该 margin 归零，让 More↔右栏也变成 8px。:has 限定只在本插件搜索按钮存在时生效。 */
header.${NS}-onerow:has(.${NS}-conv-search-trigger) div[class*="_headerCorner"]{margin-left:0;}
/* 清单胶囊：落在右栏按钮组左侧（order4，紧贴 utilities 之前）。
   无胶囊时由 utilities 的 margin-left:auto 顶开；有胶囊时把 auto 交给胶囊，让胶囊+右栏整体靠右。 */
header.${NS}-onerow div.${NS}-capsule-box{order:4;flex:0 0 auto;margin-left:0 !important;}
header.${NS}-onerow:has(div.${NS}-capsule-box) div[class*="_headerUtilities"]{margin-left:0 !important;}
header.${NS}-onerow:has(div.${NS}-capsule-box) div.${NS}-capsule-box{margin-left:auto !important;}
header.${NS}-onerow.${NS}-onerow-collapsed div[class*="_tabs"]{display:none !important;}
.${NS}-tabmenu-backdrop{position:fixed;inset:0;z-index:${OVERLAY_TOP_Z - 10};background:transparent;}
.${NS}-tabbar-tab{display:inline-flex;align-items:center;gap:3px;flex:0 1 auto;min-width:var(--${NS}-tab-min-w,76px);max-width:148px;height:24px;padding:0 2px 0 5px;box-sizing:border-box;border:none;border-right:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.14));border-radius:0;color:var(--dsw-alias-label-primary,currentColor);cursor:pointer;user-select:none;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:1;position:relative;transition:background .12s ease,color .12s ease;}
.${NS}-tabbar-tab:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent));}
/* 激活页签 = 凸起玻璃（用户 2026-11-18 定 A1）：顶部两角圆角、两侧竖线延伸到底渐隐消失、无底边、底部 mask 融进内容背景，顶部为品牌色向下渐隐的极窄高光（不是硬 1px 线）。
   颜色全走 token：玻璃底/侧线用 label-primary 派生(深浅主题自动翻转)，顶线用 brand-primary。侧线用双层 1px background-image 渐变，不占用 ::before/::after（避免与 mirror 指示条冲突）。 */
.${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 5%,transparent);background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 62%,transparent) 1.5px,transparent 7px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%);background-size:100% 7px,1px 100%,1px 100%;background-position:center top,left top,right top;background-repeat:no-repeat;background-origin:border-box;background-clip:border-box;backdrop-filter:blur(20px) saturate(1.6);-webkit-backdrop-filter:blur(20px) saturate(1.6);border-right-color:transparent;border-radius:9px 9px 0 0;color:var(--dsw-alias-label-primary,currentColor);font-weight:500;-webkit-mask-image:linear-gradient(to bottom,#000 0,#000 86%,transparent 100%);mask-image:linear-gradient(to bottom,#000 0,#000 86%,transparent 100%);}
.${NS}-tabbar-tab-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#5b8cff);opacity:.9;}
.${NS}-tabbar-tab-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:118px;}
.${NS}-tabbar-tab-ic{width:15px;height:15px;flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:3px;font-size:10px;font-weight:700;line-height:1;color:var(--tbi,#5b8def);background:color-mix(in srgb,var(--tbi,#5b8def) 16%,transparent);}
.${NS}-tabbar-tab-status{width:7px;height:7px;flex:none;border-radius:50%;margin-right:1px;background:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-tabbar-tab-status.is-warning{background:var(--dsw-alias-state-warning-primary,#e0a020);}
.${NS}-tabbar-tab-status.is-done{background:var(--dsw-alias-state-success-primary,#2fa84f);}
.${NS}-tabbar-tab-spin{flex:none;width:11px;height:11px;margin-right:1px;color:var(--dsw-alias-brand-primary,#5b8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabbar-tab-close{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,inherit);cursor:pointer;font-size:14px;line-height:1;opacity:0;transition:opacity .12s ease,background .12s ease;}
.${NS}-tabbar-tab-close:hover{background:var(--dsw-alias-interactive-bg-active,color-mix(in srgb,currentColor 16%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-tab:hover .${NS}-tabbar-tab-close,.${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close{opacity:.75;}
.${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close:hover{opacity:1;}
/* ===== 方案B：壁纸下「逐标签自适应文字 + 激活胶囊品牌轻染」（无壁纸/预设渐变/动图时不启用，保留原生样式） =====
   仅当 host 有 data-tb-wall="1"（有静态壁纸图）时生效；每个标签按自身 x 区间采样壁纸亮度打 data-tb-fg="light|dark"。
   light=暗壁纸→浅字配深晕；dark=亮壁纸→深字配浅晕；一律加反向 text-shadow 光晕兜底高反差过渡区。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="light"]{color:#f7f5ef;text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.45);}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="dark"]{color:#12141a;text-shadow:none;}
/* 未激活标签不铺任何底色（用户 2026-12-06 复报「没激活的为什么有白色底框，之前让你去掉了」→ 保持透明）。
   可读性由下面 data-tb-fg 逐标签按壁纸极性选墨 + 反向 text-shadow 兜底，不再垫白磨砂。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab:not([class*="glider"]){background-color:transparent;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="light"] .${NS}-tabbar-tab-close{color:rgba(255,255,255,.8);text-shadow:none;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="dark"] .${NS}-tabbar-tab-close{color:rgba(20,22,28,.72);text-shadow:none;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab.is-active{color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.14);font-weight:500;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab.is-active[data-tb-fg="dark"]{color:#12141a;box-shadow:0 1px 3px rgba(0,0,0,.10);}
/* ＋ / 隐藏页签下拉图标：不铺按钮底、不跟随「会话按钮材质」设置（用户 2026-11-19「加号不要按钮跟随主题，＋号清晰可见就行」）。
   只按壁纸明暗切墨色极性（纯壁纸取值、不加白磨砂 scrim），深噪点区用浅墨、浅色区用深墨，保证任何壁纸下都看得清；
   遵循用户红线：不加 text-shadow / drop-shadow 发光，只用纯色墨。
   浅墨用 #aeb3bb（非纯白）：用户 2026-11-19 反馈纯白 #f7f5ef「太亮了」，四档降亮里选了最灰的第四档。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-new[data-tb-fg="light"],
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-all[data-tb-fg="light"]{color:#aeb3bb;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-new[data-tb-fg="dark"],
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-all[data-tb-fg="dark"]{color:#12141a;}
/* ===== 激活页签样式（设置项 themeTabStyle / 根元素 data-dsk-tab）=====
   用户 2026-11-18 选入：玻璃凸起(默认，基础规则即此档) / 玻璃·细线 / 药丸胶囊 / 下划线 / 描边 / 实心反色 / 顶部标签。
   颜色一律 token 派生；深/浅壁纸字色仍由上面 data-tb-fg 极性规则接管，仅「实心反色」恒用 label-on-color。
   设置页预览卡用 [data-tab-preview] 复用同一套声明，不再复制第二份样式。 */
html[data-dsk-tab="glass-thin"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="glass-thin"].${NS}-tabbar-tab.is-active{background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 70%,transparent) 1px,transparent 4px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 40%,transparent) 0%,transparent 70%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 40%,transparent) 0%,transparent 70%);background-size:100% 4px,1px 100%,1px 100%;}
html[data-dsk-tab="pill"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="pill"].${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 9%,transparent);background-image:none;border-radius:999px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 16%,transparent),0 1px 4px rgba(0,0,0,.10)!important;backdrop-filter:blur(10px) saturate(1.4);-webkit-backdrop-filter:blur(10px) saturate(1.4);-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="underline"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="underline"].${NS}-tabbar-tab.is-active{background-color:transparent;background-image:none;border-radius:0;box-shadow:inset 0 -2px 0 0 var(--dsw-alias-brand-primary,#5b8cff)!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="outline"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="outline"].${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 7%,transparent);background-image:none;border-radius:7px;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-brand-primary,#5b8cff)!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active[data-tb-fg],[data-tab-preview="solid"].${NS}-tabbar-tab.is-active{background-color:var(--dsw-alias-brand-primary,#5b8cff);background-image:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 84%,var(--dsw-alias-label-on-color,#fff)),var(--dsw-alias-brand-primary,#5b8cff));border-radius:7px;box-shadow:0 1px 4px rgba(0,0,0,.18)!important;color:var(--dsw-alias-label-on-color,#fff)!important;text-shadow:none!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close{color:color-mix(in srgb,var(--dsw-alias-label-on-color,#fff) 85%,transparent)!important;text-shadow:none!important;}
html[data-dsk-tab="top"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="top"].${NS}-tabbar-tab.is-active{background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,var(--dsw-alias-brand-primary,#5b8cff) 2.5px,transparent 2.5px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%);background-size:100% 2.5px,1px 100%,1px 100%;}
    /* 激活高亮滑行：一枚承载当前档位装饰的“滑行块”，切页签时从旧位置滑动到新位置 */
.${NS}-tabbar-glider{position:absolute!important;left:0;top:0;display:block!important;flex:none!important;min-width:0!important;max-width:none!important;padding:0!important;margin:0!important;border:none!important;pointer-events:none!important;z-index:0!important;transition:transform .26s cubic-bezier(.34,1.16,.64,1),width .26s cubic-bezier(.34,1.16,.64,1),height .12s linear;will-change:transform,width;}
html[data-dsk-glide="1"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active:not(.${NS}-tabbar-glider){background:none!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;mask-image:none!important;-webkit-mask-image:none!important;border-radius:0!important;}
.${NS}-tabbar-tip{position:fixed;z-index:1400;max-width:340px;padding:4px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#2b2b2b));color:var(--dsw-alias-label-primary,#ececf0);border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;box-shadow:var(--dsw-elevation-prominent,0 4px 16px rgba(0,0,0,.28));}
.${NS}-tabbar-new{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;margin-bottom:1px;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;}
.${NS}-tabbar-new:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-controls{display:flex;align-items:center;flex:none;gap:1px;padding-left:3px;margin-right:-3px;}
.${NS}-tabbar-all{position:relative;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;}
.${NS}-tabbar-all:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-all-badge{position:absolute;top:0;right:0;min-width:13px;height:13px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:var(--dsw-alias-brand-primary,#5b8cff);color:#fff;font-size:9px;line-height:13px;font-weight:600;text-align:center;pointer-events:none;}
.${NS}-tabbar-group{position:relative;display:inline-flex;align-items:center;gap:2px;flex:0 0 auto;padding:2px 3px 0px;box-sizing:border-box;border-radius:8px;background:color-mix(in srgb,var(--tb-group,#5b8def) 7%,transparent);}
.${NS}-tabbar-group::before{content:'';position:absolute;left:3px;right:3px;top:0;height:2px;border-radius:2px;background:var(--tb-group,#5b8def);z-index:2;}
.${NS}-tabbar-group-label{display:inline-flex;align-items:center;gap:4px;height:20px;flex:none;padding:0 6px;border:none;background:var(--tb-group,#5b8def);border-radius:6px;color:#fff;cursor:pointer;font-size:var(--dsw-font-xxs-12-font-size,12px);font-weight:600;max-width:150px;}
.${NS}-tabbar-group-label:hover{color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-group-dot{width:6px;height:6px;flex:none;border-radius:50%;background:rgba(255,255,255,.92);}
.${NS}-tabbar-group-spin{flex:none;width:10px;height:10px;margin-right:1px;color:rgba(255,255,255,.95);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabbar-group-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-tabbar-group-chev{flex:none;opacity:.7;transition:transform .12s ease;}
.${NS}-tabbar-group.is-collapsed .${NS}-tabbar-group-chev{transform:rotate(-90deg);}
.${NS}-tabbar-group.is-collapsed::before{display:none;}
.${NS}-tabbar-group-tabs{display:flex;align-items:flex-end;gap:2px;flex:0 0 auto;min-width:0;overflow:hidden;max-width:1200px;opacity:1;transition:max-width .2s ease,opacity .18s ease;}
.${NS}-tabbar-group.is-collapsed .${NS}-tabbar-group-tabs{max-width:0;opacity:0;}
.${NS}-tabbar-group .${NS}-tabbar-tab{max-width:150px;height:22px;min-width:var(--${NS}-tab-min-w,72px);}
.${NS}-tabmenu{position:fixed;z-index:${OVERLAY_TOP_Z};min-width:196px;max-width:240px;border:0;background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));background-image:linear-gradient(var(--dsw-specific-menu,transparent),var(--dsw-specific-menu,transparent));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary);border-radius:var(--dsw-radius-lg,16px);backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));padding:4px;display:flex;flex-direction:column;gap:1px;}
.${NS}-tabmenu-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-primary,var(--dsw-alias-label-secondary,currentColor));cursor:pointer;font-size:13px;text-align:left;white-space:nowrap;}
.${NS}-tabmenu-item:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 10%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabmenu-item.is-danger:hover{color:var(--dsw-alias-state-danger-primary,#e5534b);}

.${NS}-tabmenu-item.${NS}-is-sep{margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16));border-top-left-radius:0;border-top-right-radius:0;}
.${NS}-tab-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10050;max-width:min(420px,80vw);padding:9px 16px;border-radius:10px;background:var(--dsw-specific-menu,#2a2a2e);color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.28));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16));}
.${NS}-jump-flash{animation:${NS}-jump-pulse 1.1s ease-out 0s 2;border-radius:10px;outline:2px solid var(--dsw-alias-accent-primary,#7c3aed);outline-offset:1px;}
@keyframes ${NS}-jump-pulse{0%{box-shadow:0 0 0 0 rgba(124,58,237,.55)}70%{box-shadow:0 0 0 10px rgba(124,58,237,0)}100%{box-shadow:0 0 0 0 rgba(124,58,237,0)}}
.${NS}-tabmenu-sep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.16));}
.${NS}-tabmenu-label{padding:6px 10px 2px;font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);}
/* 全部标签页下拉每行左侧状态灯：灰=空闲、橙=待处理、绿=完成未读、蓝转圈=运行中 */
.${NS}-tabmenu-item-ind{flex:none;width:11px;height:11px;display:inline-flex;align-items:center;justify-content:center;}
.${NS}-tabmenu-item-status{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.55;}
.${NS}-tabmenu-item-status.is-warning{background:var(--dsw-alias-state-warning-primary,#e0a020);opacity:1;}
.${NS}-tabmenu-item-status.is-done{background:var(--dsw-alias-state-success-primary,#2fa84f);opacity:1;}
.${NS}-tabmenu-item-spin{width:11px;height:11px;color:var(--dsw-alias-brand-primary,#5b8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabmenu-item .${NS}-tabmenu-label{padding:0;font-size:inherit;color:inherit;}
/* 2026-11-19：页签/下拉栏按会话底色铺色（非激活项；激活项保留自身高亮档） */
.${NS}-tabbar-tab.${NS}-tab-tinted:not(.is-active){background-color:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;border-radius:7px;}
.${NS}-tabmenu-item.${NS}-tabmenu-tinted:not(.is-active){background-color:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
.${NS}-tabmenu-sub{padding-left:12px;}
.${NS}-tabmenu-dot{width:9px;height:9px;flex:none;border-radius:2px;}
.${NS}-tabmenu-field{display:flex;flex-direction:column;gap:2px;}
.${NS}-tabmenu-input{margin:2px 10px 4px;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,currentColor);font-size:13px;outline:none;}
.${NS}-tabmenu-input:focus{border-color:var(--dsw-alias-brand-primary,#5b8cff);}
.${NS}-tabmenu-colors{display:flex;gap:6px;padding:2px 10px 6px;flex-wrap:wrap;}
.${NS}-tabmenu-swatch{width:18px;height:18px;padding:0;border:2px solid transparent;border-radius:50%;cursor:pointer;}
.${NS}-tabmenu-swatch.is-on{border-color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:none;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;padding:0;}
/* slot 容器 display:contents 透到 headerActions flex 流，order:-1 让 ... 紧跟会话名称、排在官方按钮前 */
[class*="headerActions"] span:has(> .${NS}-iconbtn){order:-1;}
.${NS}-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-pop{position:fixed;z-index:${OVERLAY_TOP_Z};min-width:min(260px,calc(100vw - 16px));max-width:min(360px,calc(100vw - 16px));width:max-content;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border:0;border-radius:var(--dsw-radius-lg,16px);color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px;font-size:13px;line-height:18px;}
.${NS}-pop-title{padding:6px 10px 4px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#9b9ba3);user-select:none;}
/* 尺寸变体：会话列表的标题可能很长 → 给更大的最小宽度（窄视口自动收敛） */
.${NS}-pop-session{min-width:min(320px,calc(100vw - 16px));}
.${NS}-pop-extras{min-width:min(220px,calc(100vw - 16px));}
.${NS}-pop-list{max-height:calc(90vh - 44px);overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:0 2px;}
.${NS}-row{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);text-align:left;padding:6px 8px;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:13px;font-family:inherit;}
.${NS}-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-row:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-row-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;}
.${NS}-row-sub{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#9b9ba3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-row-divider{height:1px;margin:5px 6px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-check{flex:none;width:14px;height:14px;color:var(--dsw-alias-state-business-primary,#5b8cff);}
/* 进行中：旋转 loading 圆圈（同任务胶囊的进行中动画），颜色走品牌色 token */
.${NS}-row-spin{flex:none;width:14px;height:14px;color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-row-status{flex:none;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);}
.${NS}-row-session-icon{flex:none;color:var(--dsw-alias-label-tertiary,#9b9ba3);}
.${NS}-row-time{flex:none;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:10px;line-height:16px;white-space:nowrap;margin-inline-start:auto;}
.${NS}-dot{position:relative;display:inline-block;width:10px;height:10px;border-radius:50%;color:var(--dsw-alias-state-idle-primary,#8a8a93);}
.${NS}-dot::after{content:'';position:absolute;inset:20%;border-radius:50%;background:currentColor;}
.${NS}-dot[data-state="done"]{color:var(--dsw-alias-state-success-primary,#37b26b);}
.${NS}-dot[data-state="warning"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-empty{padding:14px 10px;text-align:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 胶囊：挂在会话 header 第二行（对话/轨迹/上下文 那一行）右侧；展开面板向下绝对定位，宽度按宿主正文列右缘实测收进留白，不压会话文字 */
.${NS}-capsule-anchor{position:relative;display:inline-flex;align-items:center;flex:none;-webkit-app-region:no-drag;}
/* 第二行没有可用槽位：胶囊自建容器挂到宿主的 tabs 行（自己 append 的普通 div，React 只管内容） */
.${NS}-capsule-box{display:inline-flex;align-items:center;flex:none;margin-left:auto;align-self:center;order:999;}
/* 第一行（utilities 槽）只留一个隐藏占位：胶囊本体已 portal 走 */
.${NS}-capsule-anchor-host{display:none;}
/* 没有第二行时（宿主只挂了一个 View）退回第一行原位渲染 */
.${NS}-capsule-inline{display:inline-flex;}
/* 胶囊搬走后第一行的工具区只剩占位 → 整格隐藏，别留 20px 空隙 */
div[class*="_headerUtilities"]:has(> .${NS}-capsule-anchor-host:only-child){display:none;}
/* 壳与面板共用表面：官方浮层 token（menu 色 tint + elevation 描边/投影）；底色用 bg-layer-2 兜住 alpha——
   dream-skin performance 模式会 !important 关掉 backdrop-filter，纯半透明会透出正文 */
.${NS}-capsule,.${NS}-capsule-panel{border:0;background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));background-image:linear-gradient(var(--dsw-specific-menu,transparent),var(--dsw-specific-menu,transparent));--dsw-elevation-stroke-color:var(--dsw-alias-border-l2);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary);}
/* 磨砂只给 320px 的展开面板：常驻的 220×30 chip 不需要每帧做背景回读 */
.${NS}-capsule{display:inline-flex;align-items:center;height:30px;max-width:min(220px,calc(100vw - 32px));border-radius:var(--dsw-radius-lg,16px);overflow:hidden;transition:background-color .2s,box-shadow .2s;}
/* 裸 <button> 必须重置 UA 样式：否则 Chromium 深色模式用 ButtonFace(rgb(107,107,107)) 盖住壳 */
.${NS}-capsule-mini{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;height:100%;padding:0 10px 0 8px;margin:0;border:0;border-radius:inherit;background:transparent;color:inherit;font:var(--dsw-font-xs-13,13px/20px system-ui);text-align:left;white-space:nowrap;cursor:pointer;}
.${NS}-capsule-mini:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));}
.${NS}-capsule-mini:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-capsule-mini-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);}
/* 16px 图标槽：状态图标（进行中=旋转圆圈）；hover/focus 淡入「展开」图标（ZCode morph） */
.${NS}-capsule-glyph{position:relative;flex:none;width:16px;height:16px;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-glyph>svg{position:absolute;inset:0;transition:opacity .15s;}
.${NS}-capsule-glyph>svg[data-glyph="expand"]{opacity:0;}
.${NS}-capsule-mini[data-state="active"] .${NS}-capsule-glyph{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-capsule-mini[data-state="done"] .${NS}-capsule-glyph{color:var(--dsw-alias-state-success-primary);}
.${NS}-capsule-mini:hover .${NS}-capsule-glyph>svg[data-glyph="state"],.${NS}-capsule-mini:focus-visible .${NS}-capsule-glyph>svg[data-glyph="state"]{opacity:0;}
.${NS}-capsule-mini:hover .${NS}-capsule-glyph>svg[data-glyph="expand"],.${NS}-capsule-mini:focus-visible .${NS}-capsule-glyph>svg[data-glyph="expand"]{opacity:1;}
/* loading 圆圈：currentColor → 品牌色 token，浅/深主题自动跟随；reduced-motion 下停转只留静态环 */
.${NS}-capsule-spinner{animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
@keyframes ${NS}-spin{to{transform:rotate(360deg);}}
/* ===== 运行中动效（设置项 spinStyle 可选；根元素 data-dsk-spin 切换）=====
   dual=双色环(默认) / ring=加粗环 / halo=底衬光环 / orig=原始细环
   外观用 CSS 变量描述一份：全局根属性与设置页预览容器共用同一套变量，避免重复写。 */
/* 提亮+微调粗：颜色从主题 token 混 18% 白（深色壁纸上更清晰，仍随主题变），各档笔画 +0.4px。
   三处取色点（侧栏 StateDot / 自绘 row-spin / 设置预览）公式保持一致，调强度时三处一起改。 */
.${NS}-spin-track,.${NS}-spin-arc{fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;}
.${NS}-spin-track{opacity:var(--spin-track-opacity,.25);stroke:var(--spin-track-color,currentColor);stroke-width:var(--spin-track-width,2.4);stroke-dasharray:var(--spin-track-dash,none);}
.${NS}-spin-arc{opacity:var(--spin-arc-opacity,1);stroke:var(--spin-arc-color,currentColor);stroke-width:var(--spin-arc-width,2.4);filter:var(--spin-arc-filter,none);}
.${NS}-spin-dot{display:var(--spin-dot-display,none);cx:var(--spin-dot-cx,12px);cy:var(--spin-dot-cy,12px);r:var(--spin-dot-r,6px);fill:var(--spin-dot-fill,currentColor);transform-box:fill-box;transform-origin:center;}
[data-spin-preview]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2.4;--spin-track-dash:none;--spin-arc-color:currentColor;--spin-arc-width:2.4;--spin-arc-opacity:1;--spin-arc-filter:none;--spin-dot-display:none;--spin-dot-cx:12px;--spin-dot-cy:12px;--spin-dot-r:6px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="dual"],[data-spin-preview="dual"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:2.8;--spin-arc-color:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));--spin-arc-width:3.4;--spin-arc-filter:none;}
html[data-dsk-spin="ring"],[data-spin-preview="ring"]{--spin-track-color:currentColor;--spin-track-opacity:.42;--spin-track-width:3.4;--spin-arc-color:currentColor;--spin-arc-width:3.4;--spin-arc-filter:none;}
html[data-dsk-spin="halo"],[data-spin-preview="halo"]{--spin-track-color:currentColor;--spin-track-opacity:.35;--spin-track-width:2.8;--spin-arc-color:currentColor;--spin-arc-width:2.6;--spin-arc-filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="orig"],[data-spin-preview="orig"]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2.4;--spin-arc-color:currentColor;--spin-arc-width:2.4;--spin-arc-filter:none;}
html[data-dsk-spin="beads"],[data-spin-preview="beads"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:0 5.2;--spin-arc-opacity:0;}
html[data-dsk-spin="gap"],[data-spin-preview="gap"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:44 80;--spin-arc-opacity:0;}
html[data-dsk-spin="comet"],[data-spin-preview="comet"]{--spin-track-color:currentColor;--spin-track-opacity:.16;--spin-track-width:2.4;--spin-arc-opacity:1;--spin-arc-width:3;--spin-dot-display:block;--spin-dot-cx:21px;--spin-dot-cy:12px;--spin-dot-r:2.2px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="breath"],[data-spin-preview="breath"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-arc-opacity:0;}
html[data-dsk-spin="sweep"],[data-spin-preview="sweep"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:12 80;--spin-arc-opacity:0;}
html[data-dsk-spin="pulse"],[data-spin-preview="pulse"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-arc-opacity:0;}
@keyframes ${NS}-spin-breathe{0%,100%{opacity:.28;}50%{opacity:1;}}
@keyframes ${NS}-spin-sweep{0%,100%{stroke-dasharray:6 80;}50%{stroke-dasharray:42 80;}}
html[data-dsk-spin="breath"] .${NS}-spin-track,[data-spin-preview="breath"] .${NS}-spin-track{animation:${NS}-spin-breathe 1.6s ease-in-out infinite;}
html[data-dsk-spin="sweep"] .${NS}-spin-track,[data-spin-preview="sweep"] .${NS}-spin-track{animation:${NS}-spin-sweep 1.8s ease-in-out infinite;}
@keyframes ${NS}-spin-pulse{0%,100%{transform:scale(.68);opacity:.6;}50%{transform:scale(1);opacity:1;}}
html[data-dsk-spin="pulse"] .${NS}-spin-track,[data-spin-preview="pulse"] .${NS}-spin-track{transform-box:fill-box;transform-origin:center;animation:${NS}-spin-pulse 1.4s ease-in-out infinite;}
/* 宿主侧栏会话行状态点（宿主 StateDot spinner）：颜色统一改主题色，dual/halo 用与自绘一致的外观 */
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"]{color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:2.8;}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));stroke-width:3.4;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.42;stroke-width:3.6;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:3.6;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.35;stroke-width:2.8;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2.4;filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.25;stroke-width:2.4;}
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2.4;}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;stroke-dasharray:0 5.2;}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;stroke-dasharray:44 80;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.16;stroke-width:2.4;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:3;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;animation:${NS}-spin-breathe 1.6s ease-in-out infinite;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;animation:${NS}-spin-sweep 1.8s ease-in-out infinite;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;transform-box:fill-box;transform-origin:center;animation:${NS}-spin-pulse 1.4s ease-in-out infinite;}
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
.${NS}-capsule-count{flex:none;background:none;padding:0;font-family:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:20px;font-weight:400;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary);}
/* 视觉隐藏：给读屏的状态文案（listitem 不能用 aria-label） */
.${NS}-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
/* 展开面板：header 行下方的下拉层，宽度随内容自适应（内容短则收窄到贴合），仅设上限 320px；只有列表滚动 */
.${NS}-capsule-panel{position:absolute;top:calc(100% + 8px);right:0;z-index:30;display:flex;flex-direction:column;width:max-content;min-width:140px;max-width:min(320px,calc(100vw - 32px));max-height:min(64vh,32rem);max-height:min(64dvh,32rem);border-radius:var(--dsw-radius-lg,16px);overflow:hidden;backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);}
/* 自动展开（留白够）：宽度不再用 100vw 估死值，改由 JS 量「正文列右缘 → 胶囊锚点右缘」后内联注入 */
.${NS}-capsule-head{display:flex;align-items:center;gap:8px;flex:none;height:32px;padding:0 8px;color:inherit;font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-head-icon{flex:none;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-head-title{flex:none;font-weight:500;color:var(--dsw-alias-label-primary);}
.${NS}-capsule-head .${NS}-capsule-count{margin-left:auto;}
/* 头固定、只有列表滚动 */
.${NS}-capsule-list{list-style:none;margin:0;padding:0 8px 8px;min-height:0;flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.${NS}-capsule-item{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-height:30px;padding:4px 8px;border-radius:var(--dsw-radius-sm,8px);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-capsule-item-icon{flex:none;margin-top:0;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-item[data-status="in_progress"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-success-primary);}
.${NS}-capsule-item-text{min-width:0;flex:1;overflow-wrap:anywhere;word-break:break-word;white-space:normal;color:var(--dsw-alias-label-secondary);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-text{text-decoration:line-through;text-decoration-color:var(--dsw-alias-border-l2,rgba(128,128,128,.5));}
/* 悬浮安全区：面板展开时用 10px 伪桥补住胶囊与面板之间的 8px 缝隙，指针平移进面板时不触发 mouseleave；再叠加 200ms 关闭延时双保险 */
.${NS}-capsule-anchor[data-expanded="true"]::after{content:"";position:absolute;left:0;right:0;top:100%;height:10px;}
/* 截断项悬浮提示：沿用宿主 tooltip 观感——用主题 surface token（明暗自适配、足够不透明），不玻璃化以免太透影响可读 */
@media (prefers-reduced-motion:reduce){.${NS}-capsule,.${NS}-capsule-glyph>svg,.${NS}-caret>svg,.${NS}-titlebar-sess-caret,.${NS}-tabbar-glider{transition:none;}.${NS}-capsule-spinner,.${NS}-row-spin,.${NS}-titlebar-spin,.${NS}-tabbar-tab-spin,.${NS}-tabbar-group-spin,.${NS}-set-spin-preview,.${NS}-spin-track{animation:none;}}
/* 标题栏组合：📁 工作区名 /（会话名由宿主画，我们只补触发器与分隔符） */
.${NS}-titlebar{display:inline-flex;align-items:center;gap:6px;min-width:0;}
/* 清轨（隐藏侧栏轨道）时标题栏的落地位置。
 * 只在 mac 桌面版生效：那里标题栏第一行（工作区/会话名）要跨越红绿灯所在的窗口 chrome 带，
 * 宿主给的 padding 不够，会压住红绿灯（左）与右上角图标组（右，隐藏滚动条后右 padding 归零）。
 * - [data-sidebar-collapsed] 挂在宿主 frame 元素上（data-platform 在其祖先 html 上），这里用宿主同款净空变量：
 *   --dsh-frame-leading-clearance（mac 收起 160 / 全屏 84 / 抽屉兜底），减去面板自身 20px 左 padding，
 *   正好把工作区名顶到「宿主展开/新建按钮之后」，与宿主会话标题同一基线，不再压红绿灯。
 *   宿主本身也是这么算的（.titleRow 用 max(0, clearance - 20px)），所以两侧天然对齐。
 *   右留 24px 兜住收起滚动条后归零的右内距，防右上头像/图标组贴边被裁。
 * - 只在 darwin 生效：Windows 桌面/web 面板级收起本来就不在红绿灯下，保持原样不动。 */
html[data-platform="darwin"] [data-sidebar-collapsed] .${NS}-titlebar-main{padding-inline-start:max(0px,calc(var(--dsh-frame-leading-clearance,0px) - 20px));}
/* 我们的标题栏（工作区名）已经占据了宿主头部左列（grid-area:1/1）并顶到 seat 之后，
 * 宿主 .titleRow 若再加一次 clearance 净空就会把会话名顶到很右边（工作区与会话名之间出现大空隙）。
 * 因此在我们标题栏存在时，把宿主标题行的净空归零，让「工作区 / 会话名」紧挨着排。
 * 守卫必须用 -titlebar-main（唯一的 leading 语义类）：泛类 .dsh-cockpit-titlebar 还会命中 actions 槽里
 * 运行中的 spinner（21.js 的 titlebar-running-solo），那会把「无 leading」状态也误清零净空 → 会话标题贴最左被红绿灯压。 */
html[data-platform="darwin"] [data-sidebar-collapsed] header:has(.${NS}-titlebar-main) [class*="_titleRow"]{padding-inline-start:0!important;}
/* 导航关闭（三关全关 / 侧边栏导航）时没有工作区名 leading 承载净空，宿主会话标题在 titleRow 里必须自己留出安全距离：
 * 无 -titlebar-main 时，显式把宿主标题行净空补回 clearance-20（与开导航时同一套算法），
 * 避免「运行中 spinner 让 :has(.titlebar) 误命中 → 清零 → 标题贴 x=0 被红绿灯挡」的抖动。 */
html[data-platform="darwin"] [data-sidebar-collapsed] header:not(:has(.${NS}-titlebar-main)) [class*="_titleRow"]{padding-inline-start:max(0px,calc(var(--dsh-frame-leading-clearance,0px) - 20px))!important;}
.${NS}-titlebar-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;padding:0;}
.${NS}-titlebar-icon:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-titlebar-icon:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 工作区：📁 + 名称是一个整体、一个按钮（照宿主可点标题的观感：transparent、radius-md、hover 用主题 token） */
.${NS}-titlebar-ws{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:min(280px,34vw);border:0;border-radius:var(--dsw-radius-md,12px);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;padding:4px 8px;margin:0 -8px;font:inherit;font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;text-align:left;}
.${NS}-titlebar-ws:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
.${NS}-titlebar-ws:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-titlebar-ws-icon{flex:none;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-titlebar-ws-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
/* 宿主有会话标题时：只补分隔符（标题由宿主画）。
   左右间距对齐（2026-11-08 修正）：宿主侧标题前有 titleCluster padding-left:4px + crumb padding-left:8px ≈12px，
   而左侧工作区按钮 padding-right:8px 被自身 margin:0 -8px 抵消，只剩 flex gap 6px → 原始「左小右大」。
   故把 margin-right 从旧的 4px 收成 -1px、并加 margin-left 1px，两侧都落到 ~7px。 */
.${NS}-titlebar-sep-host{display:none;color:var(--dsw-alias-label-caption,currentColor);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;margin:0 -1px 0 1px;}
header:has([class*="crumbCurrent"]) .${NS}-titlebar-sep-host{display:inline;}
/* 空白态（宿主不画标题）：补「/ 会话名」，保持「工作区 / 会话」完整 */
.${NS}-titlebar-sess-wrap{display:none;align-items:center;gap:4px;min-width:0;}
header:not(:has([class*="crumbCurrent"])) .${NS}-titlebar-sess-wrap{display:inline-flex;}
.${NS}-titlebar-sep{color:var(--dsw-alias-label-caption,currentColor);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;}
.${NS}-titlebar-sess{min-width:0;max-width:min(220px,32vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;padding:4px 8px;margin:0 -8px;border-radius:var(--dsw-radius-md,12px);}
/* 空白态的会话名是按钮（可点 → 打开会话下拉）；名字右侧补下拉图标，点它同样开会话菜单 */
.${NS}-titlebar-sess-btn{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;cursor:pointer;text-align:left;font-family:inherit;}
.${NS}-titlebar-sess-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
/* 下拉图标：菜单打开时旋转 180°（⌄ → ⌃），带缓动 */
.${NS}-titlebar-sess-caret{flex:none;color:var(--dsw-alias-label-secondary,currentColor);transition:transform .2s cubic-bezier(.2,.8,.2,1),color .15s ease;}
.${NS}-titlebar-sess-btn:hover .${NS}-titlebar-sess-caret{color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-titlebar-sess-btn[aria-expanded="true"] .${NS}-titlebar-sess-caret{transform:rotate(180deg);}
.${NS}-titlebar-sess-btn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
.${NS}-titlebar-sess-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 会话名右侧的展开图标：完全照抄官方小图标按钮（ghost button）——
   28×28、radius-sm、transparent、hover 走 --dsw-alias-interactive-bg-hover（主题自适应，不要写死色值）；
   margin-left 负值把图标往会话标题拉近一点（⌄ 恒在最左紧贴标题；28px 按钮图标居中、左右各~6px 死区，
   叠加宿主 crumb padding-right:8px + titleCluster gap:10px，实测需 -20px 才能把箭头墨迹拉到离标题约 8px） */
.${NS}-caret{width:28px;height:28px;flex:none;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);margin-left:-20px;}
/* 箭头本身：菜单打开时旋转 180°（⌄ → ⌃），带缓动 */
.${NS}-caret>svg{transition:transform .2s cubic-bezier(.2,.8,.2,1);transform-origin:50% 50%;}
.${NS}-caret[aria-expanded="true"]>svg{transform:rotate(180deg);}
/* 悬停态去掉箭头上的底色/阴影，只保留颜色加深作为可点反馈 */
.${NS}-caret:hover{background:transparent;box-shadow:none;color:var(--dsw-alias-label-primary,currentColor);}
/* 会话标题右侧的「运行中」动效：与下拉里「进行中」同一个旋转 loading 圆圈（品牌主题色）。
   位置：排版上恒在 ⌄ 箭头右侧，自然紧挨（不叠负 margin）。 */
.${NS}-titlebar-running{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;margin:0;color:var(--dsw-alias-state-business-primary,#4f8cff);}
/* 导航关闭（无 ⌄）时，运行中动效单独占原位置，贴紧标题 */
.${NS}-titlebar-running-solo{margin-left:-10px;}
.${NS}-titlebar-spin{flex:none;width:14px;height:14px;color:inherit;animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
/* 宿主会话标题：官方 .crumbCurrent 是 cursor:default，我们只把它改成可点并补 hover 背景
   （官方 hover 规则是 button.crumb:hover，标题是 span，拿不到） */
header [class*="crumbCurrent"].${NS}-crumb{cursor:pointer;}
header [class*="crumbCurrent"].${NS}-crumb:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
header [class*="crumbCurrent"].${NS}-crumb:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 没有工作区名时（无工作区）：不显示分隔符与我们的会话名，避免出现悬空的「/」 */
.${NS}-no-ws .${NS}-titlebar-sep-host,.${NS}-no-ws .${NS}-titlebar-sess-wrap{display:none;}
/* 标题栏次要项收起：宿主第一行的「智能体团队」「标准模式」在收起态隐藏，
   只留我们的小下拉按钮（功能不丢：下拉里仍能打开团队面板 / 查看预设） */
.${NS}-extras{display:inline-flex;align-items:center;flex:none;-webkit-app-region:no-drag;}
.${NS}-extras-btn{width:28px;height:28px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;padding:0;}
.${NS}-extras-btn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-extras-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
header.${NS}-extras-collapsed div[class*="_headerActions"] [data-team-action],
header.${NS}-extras-collapsed div[class*="_headerActions"] span[class*="_label"]{display:none;}
/* 后台任务胶囊（宿主 job-list 插件挂在同一个 header.actions 槽）由本插件接管：
   运行中/历史数量移入「标题栏选项」下拉，收起态把宿主原始胶囊藏掉，避免标题行出现两套入口。
   本槽内只有 jobs 的根是 <div>（SessionMenu/HeaderExtras 都是 <span>），故按 div>button 精准命中。 */
header.${NS}-extras-collapsed [data-slot="conversation.session.header.actions"] > div:has(> button[class*="_trigger"]){display:none;}
/* 设置页：排版尺度对齐官方设置区（section 标题 13/600、条目标题 13/400、说明 12/18 secondary、
   发丝分隔线而不是卡片边框）——官方参照：settings-subagent .heading/.toggleRow、
   settings-general DeveloperToolsRow .title/.description、settings-theme .group */
.${NS}-set{display:flex;flex-direction:column;}
.${NS}-set h2{margin:0 0 4px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-set-sub{margin:0 0 4px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
/* 深浅分档 Save 标题栏（贴合宿主：透明按钮+描边、无底块无发光、圆点/强调走主题 token） */
.${NS}-set .${NS}-sv-h{display:flex;align-items:center;gap:12px;margin:0 0 12px;position:relative;min-height:25px;}
.${NS}-set .${NS}-sv-h h2{margin:0;}
.${NS}-set .${NS}-sv-tip{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9aa0);}
.${NS}-set .${NS}-sv-btn{margin-left:auto;flex:none;height:25px;padding:0 9px;display:inline-flex;align-items:center;gap:5px;appearance:none;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font:inherit;font-size:11.5px;line-height:16px;cursor:pointer;position:relative;}
.${NS}-set .${NS}-sv-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set .${NS}-sv-btn.act{color:var(--dsw-alias-label-primary,#ececf0);border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 55%,transparent);}
.${NS}-set .${NS}-sv-btn.act::before{content:"";width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);flex:none;}
.${NS}-set .${NS}-sv-menu{position:absolute;right:0;top:33px;width:250px;padding:4px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;background:var(--dsw-specific-menu,rgba(38,38,42,.95));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(0,0,0,.28);z-index:99999;}
.${NS}-set .${NS}-sv-menu-title{padding:6px 11px 7px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9a9aa0);border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));margin-bottom:3px;}
.${NS}-set .${NS}-sv-mi{display:block;width:100%;text-align:left;appearance:none;border:none;background:transparent;padding:9px 11px;border-radius:7px;cursor:pointer;font:inherit;font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-sv-mi:hover,.${NS}-set .${NS}-sv-mi:focus-visible{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 18%,transparent);outline:none;}
.${NS}-set .${NS}-sv-mi small{display:block;margin-top:2px;font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9aa0);}
.${NS}-set .${NS}-set-group{margin:16px 0 2px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-set-group:first-of-type{margin-top:8px;}
.${NS}-set-row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-row:last-child{border-bottom:none;}
.${NS}-set-row-title{font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:400;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-row-desc{margin-top:2px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-tabs{display:flex;flex-wrap:wrap;gap:2px;margin:14px 0 2px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-tab{flex:none;white-space:nowrap;appearance:none;border:none;background:transparent;padding:6px 10px;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;border-radius:6px 6px 0 0;position:relative;}
.${NS}-set-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-set-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
.${NS}-set-tab[aria-selected="true"]::after{content:"";position:absolute;left:8px;right:8px;bottom:-1px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-set-panel{padding-top:4px;}
.${NS}-set-panel[hidden]{display:none;}
/* 设置页三级布局：一级分组顶部横栏 + 二级小节左侧栏 + 右侧内容（用户 2026-11-18 改：弹框宽度不够） */
.${NS}-set-topbar{display:flex;flex-wrap:wrap;gap:2px;margin-top:12px;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-topbtn{appearance:none;border:none;background:transparent;padding:6px 9px;border-radius:8px;cursor:pointer;font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);white-space:nowrap;flex:0 0 auto;}
.${NS}-set-topbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set-topbtn[aria-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 14%,transparent);color:var(--dsw-alias-label-primary,#ececf0);font-weight:600;}
.${NS}-set-split{display:flex;align-items:flex-start;gap:12px;margin-top:12px;}
.${NS}-set-subnav{flex:none;width:auto;max-width:42%;display:flex;flex-direction:column;gap:1px;padding:2px 8px 2px 0;border-right:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-subbtn{position:relative;display:block;width:100%;text-align:left;appearance:none;border:none;background:transparent;padding:6px 8px;border-radius:8px;cursor:pointer;font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:17px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-subbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set-subbtn[aria-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
.${NS}-set-subbtn[aria-selected="true"]::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-set-secwrap{flex:1;min-width:0;}
.${NS}-set-plain{flex:1;min-width:0;margin-top:12px;}
.${NS}-set-sec{border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;margin-bottom:12px;overflow:hidden;}
.${NS}-set-sec:last-child{margin-bottom:2px;}
.${NS}-set-sec-head{display:flex;align-items:baseline;gap:8px;padding:9px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-sec-title{flex:0 0 auto;white-space:nowrap;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-sec-desc{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-set-sec-body{padding:0 12px;}
.${NS}-set-sec-body .${NS}-set-row:last-child{border-bottom:none;}
@media (max-width:600px){
  .${NS}-set-split{flex-direction:column;gap:10px;}
  .${NS}-set-subnav{width:100%;flex-direction:row;overflow-x:auto;padding:0 0 8px;border-right:none;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
  .${NS}-set-subbtn{width:auto;flex:none;white-space:nowrap;}
  .${NS}-set-subbtn[aria-selected="true"]::before{display:none;}
}
/* 增强插件画廊：整宽卡片，名称 + 简介 + 示例图占位；会话回收站那条带开关 */
.${NS}-plugin-gallery{display:flex;flex-direction:column;gap:10px;padding-top:2px;}
.${NS}-plugin-sec{border:none;border-radius:0;overflow:visible;margin-bottom:0;}
.${NS}-plugin-sec-body{padding:0;}
.${NS}-plugin-card{display:flex;flex-direction:column;gap:8px;padding:12px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;text-decoration:none;color:inherit;}
.${NS}-plugin-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 40%,transparent);}
.${NS}-plugin-card-head{display:flex;align-items:center;gap:8px;}
.${NS}-plugin-card-name{display:inline-flex;align-items:center;gap:6px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-plugin-card-spacer{flex:1;}
.${NS}-plugin-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#8e8e94);flex:none;}
.${NS}-plugin-dot[data-on="1"]{background:var(--dsw-alias-state-success-primary,#3ecf8e);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary,#3ecf8e) 18%,transparent);}
.${NS}-plugin-card-badge{flex:none;font-size:11px;line-height:16px;padding:1px 7px;border-radius:999px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-plugin-card-desc{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-card-img{height:88px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:8px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-card-shot{display:block;width:100%;height:auto;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));background:var(--dsw-alias-bg-layer-3,#17171b);}
.${NS}-plugin-card-badge-soon{border-color:color-mix(in srgb,var(--dsw-alias-state-warning-primary,#e0a030) 45%,transparent);color:var(--dsw-alias-state-warning-primary,#e0a030);}
.${NS}-plugin-card-badge-ghost{border-color:var(--dsw-alias-border-l2,rgba(128,128,128,.28));color:var(--dsw-alias-label-secondary,#c9c9cf);}
/* 未安装条目的「安装」按钮：与 .sv-btn 同款尺寸/描边，只用主题色表达「可操作」。
   颜色全部走 token，深浅主题自适应；busy 时降透明 + 禁点，避免连点重复安装。 */
.${NS}-plugin-install{flex:none;height:25px;padding:0 10px;display:inline-flex;align-items:center;appearance:none;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 55%,transparent);border-radius:7px;background:transparent;color:var(--dsw-alias-state-business-primary,#4f8cff);font:inherit;font-size:11.5px;line-height:16px;cursor:pointer;transition:background .12s ease;}
.${NS}-plugin-install:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);}
.${NS}-plugin-install[disabled]{opacity:.55;cursor:default;}
.${NS}-plugin-readme{border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:8px;padding:6px 9px;}
.${NS}-plugin-readme-sum{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;font-size:var(--dsw-font-xxs-12-font-size,12px);font-weight:600;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-readme-sum::-webkit-details-marker{display:none;}
.${NS}-plugin-readme-caret{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-readme-body{margin-top:6px;}
.${NS}-plugin-readme-body p{margin:0 0 6px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-readme-more{font-size:11px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-plugin-card-repo{font-size:11px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-plugin-card-note{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-card-foot{display:flex;justify-content:flex-end;margin-top:2px;}
.${NS}-plugin-ext-toggle{padding:3px 10px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:12px;line-height:18px;cursor:pointer;transition:background .12s;}
.${NS}-plugin-ext-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));}
.${NS}-plugin-ext{display:flex;flex-direction:column;margin-top:4px;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));}
.${NS}-plugin-ext-head{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);margin-bottom:2px;}
.${NS}-ext-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0;}
.${NS}-ext-row-child{margin-left:12px;padding-left:12px;border-left:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));}
.${NS}-ext-row-off{opacity:.45;}
.${NS}-ext-name{font-size:12.5px;line-height:16px;color:var(--dsw-alias-label-primary,#f2f2f5);}
.${NS}-ext-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#c9c9cf);margin-top:0;}
.${NS}-set-row-child{padding-left:16px;border-left:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));margin-left:2px;}
/* 轨道宽度三档：分段控件（描边 + 轻阴影 + 胶囊激活，不铺大色块） */
.${NS}-set-seg{flex:none;display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));}
.${NS}-set-seg-btn{appearance:none;border:none;background:transparent;padding:2px 10px;border-radius:6px;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;white-space:nowrap;transition:background .12s ease,color .12s ease;}
.${NS}-set-seg-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-seg-btn[aria-pressed="true"]{background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,#fff));color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.14);}
.${NS}-set-seg-btn:disabled{cursor:default;opacity:.45;}
.${NS}-set-seg-off{opacity:.55;}
/* 运行中动效选择器：下方一排可点卡片，每档上方是真实会转的预览（与全局 spinner 共用同一套 CSS 变量） */
.${NS}-set-row-col{flex-direction:column;align-items:stretch;}
.${NS}-set-spin-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px;}
.${NS}-set-spin-card{display:flex;flex-direction:column;align-items:center;gap:7px;min-width:0;padding:11px 16px;border-radius:10px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 13%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 6%,transparent);appearance:none;font:inherit;cursor:pointer;transition:border-color .12s ease,background .12s ease,box-shadow .12s ease;}
.${NS}-set-spin-card:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);}
.${NS}-set-spin-card[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4f8cff);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 10%,transparent);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#4f8cff),0 2px 8px var(--dsw-alias-shadow-overlay,rgba(0,0,0,.10));}
.${NS}-set-spin-card:disabled{cursor:default;opacity:.5;}
.${NS}-set-spin-preview{display:flex;color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-set-spin-card-label{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-set-spin-card[aria-pressed="true"] .${NS}-set-spin-card-label{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
/* 激活页签样式选择器：卡片里放一枚真实页签，[data-tab-preview] 与页签本身共用同一套样式声明 */
.${NS}-set-tab-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px;margin-top:12px;}
.${NS}-set-tab-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:9px 10px 10px;border-radius:10px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 13%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 5%,transparent);appearance:none;font:inherit;cursor:pointer;transition:border-color .12s ease,background .12s ease,box-shadow .12s ease;}
.${NS}-set-tab-card:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);}
.${NS}-set-tab-card[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4f8cff);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#4f8cff),0 2px 8px var(--dsw-alias-shadow-overlay,rgba(0,0,0,.10));}
.${NS}-set-tab-card:disabled{cursor:default;opacity:.45;}
.${NS}-set-tab-preview{display:flex;align-items:flex-end;justify-content:center;height:36px;padding:6px 4px 0;box-sizing:border-box;border-radius:7px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#2b2b2b) 60%,transparent);}
.${NS}-set-tab-preview .${NS}-tabbar-tab{pointer-events:none;flex:0 0 auto;width:100%;max-width:140px;min-width:0;height:22px;padding:0 6px;border-right-color:transparent;}
.${NS}-set-tab-preview .${NS}-tabbar-tab .${NS}-tabbar-tab-title{max-width:none;}
.${NS}-set-tab-card-label{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 78%,transparent);text-align:center;}
.${NS}-set-tab-card[aria-pressed="true"] .${NS}-set-tab-card-label{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
/* 轨道宽度 / 元素间距：滑杆（可拖动，刻度即预设档位） */
.${NS}-set-slider-wrap{flex:none;display:flex;flex-direction:column;gap:6px;width:210px;max-width:48%;}
.${NS}-set-slider-readout{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);font-variant-numeric:tabular-nums;}
.${NS}-set-slider{appearance:none;-webkit-appearance:none;width:100%;height:4px;border-radius:2px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.3));outline:none;cursor:pointer;margin:6px 0;}
.${NS}-set-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);border:2px solid var(--dsw-specific-menu,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:pointer;}
.${NS}-set-slider::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);border:2px solid var(--dsw-specific-menu,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:pointer;}
.${NS}-set-slider:disabled{opacity:.45;cursor:default;}
.${NS}-set-slider-ticks{display:flex;justify-content:space-between;gap:4px;font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-set-slider-tick{white-space:nowrap;}
.${NS}-set-slider-tick[data-active="1"]{color:var(--dsw-alias-state-business-primary,#4f8cff);font-weight:600;}
/* 自动继续的数字细分行：行结构复用 -set-row，右侧一个小数字输入 */
.${NS}-ar-num{flex:none;width:64px;text-align:right;padding:2px 8px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:transparent;color:inherit;font:inherit;font-size:13px;line-height:20px;}
.${NS}-ar-num:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4a7dff);}
.${NS}-ar-unit{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);min-width:2.2em;}
.${NS}-ar-err{padding:8px 0;font-size:12px;color:var(--dsw-alias-state-warning-primary,#e0a33e);}
.${NS}-ar-hint{padding:10px 0 2px;font-size:12px;line-height:1.5;color:var(--dsw-alias-text-secondary,rgba(127,127,127,.9));}
/* 功能说明统一放开关下方小字，最多 2 行（用户 2026-11-10 要求） */
.${NS}-set-row-desc-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
/* 关于页：沿用设置分区的发丝线排版（分组标题 13/600、行名 13/400、说明 12/18 secondary），不自造卡片 */
.${NS}-about{display:flex;flex-direction:column;}
.${NS}-about-hero{padding:8px 0 12px;}
.${NS}-about-hero h3{margin:0;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-hero p{margin:4px 0 0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-h{margin:16px 0 0;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-group{display:flex;flex-direction:column;}
.${NS}-about-row{display:flex;align-items:flex-start;gap:16px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-about-row:last-child{border-bottom:none;}
.${NS}-about-row-name{flex:none;width:120px;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-row-desc{flex:1;min-width:0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-plugin{display:flex;align-items:baseline;gap:10px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));text-decoration:none;color:inherit;}
.${NS}-about-plugin:last-child{border-bottom:none;}
.${NS}-about-plugin:hover .${NS}-about-plugin-name{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-about-plugin-name{flex:none;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-plugin-desc{flex:1;min-width:0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-plugin-arrow{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-about-foot{margin-top:18px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-about-foot-top{display:flex;align-items:center;gap:16px;}
.${NS}-about-ver{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-gh{flex:none;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-about-gh:hover{text-decoration:underline;}
.${NS}-about-actions{display:flex;align-items:center;gap:14px;margin-top:12px;}
.${NS}-about-btn{display:inline-flex;align-items:center;padding:5px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);text-decoration:none;}
.${NS}-about-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.2));}
.${NS}-about-note{margin:10px 0 0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
/* iOS 胶囊开关：44×26 白滑钮 + 主题色轨道，回弹曲线收尾（reduced-motion 下退化为普通过渡） */
.${NS}-switch{flex:none;position:relative;width:44px;height:26px;border-radius:13px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));border:none;cursor:pointer;transition:background .22s cubic-bezier(.34,1.56,.64,1),box-shadow .22s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-switch[disabled]{opacity:.45;cursor:not-allowed;}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .22s cubic-bezier(.34,1.56,.64,1);box-shadow:0 1px 3px rgba(0,0,0,.3),0 0 0 .5px rgba(0,0,0,.04);}
.${NS}-switch[aria-checked="true"]::after{transform:translateX(18px);}
@media (prefers-reduced-motion: reduce){.${NS}-switch,.${NS}-switch::after{transition:none;}}
/* 会话内容对齐：设置页下拉，形态照抄宿主 .uV2eYG_select（透明底 + SVG 箭头 + 13px 字） */
.${NS}-set-select{appearance:none;-webkit-appearance:none;max-width:220px;height:28px;color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:pointer;background-color:transparent;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-position:right 4px center;background-repeat:no-repeat;background-size:12px 12px;border:none;outline:none;padding:0 20px 0 8px;font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:500;line-height:20px;}
.${NS}-set-select:hover{color:var(--dsw-alias-label-primary);}
.${NS}-set-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));border-radius:var(--dsw-radius-sm,6px);}
/* 按钮材质选择器：自绘下拉 + 公共材质库浮层（全部 token 派生，不写死色值） */
.${NS}-chip-picker{position:relative;display:inline-flex;flex:0 0 auto;}
.${NS}-chip-trigger{display:inline-flex;align-items:center;gap:9px;min-width:138px;max-width:200px;justify-content:space-between;height:30px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#353638) 68%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;}
.${NS}-chip-trigger:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);}
.${NS}-chip-trigger-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;}
.${NS}-chip-swatch{width:15px;height:15px;border-radius:5px;flex:0 0 auto;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.32);}
.${NS}-chip-swatch-clear{background:transparent;border:1px dashed color-mix(in srgb,var(--dsw-alias-label-secondary) 55%,transparent);box-shadow:none;}
.${NS}-chip-swatch-off{background:transparent;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);box-shadow:none;}
.${NS}-chip-caret{width:0;height:0;flex:0 0 auto;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid var(--dsw-alias-label-secondary);}
.${NS}-chip-menu{position:fixed;z-index:2000;min-width:196px;max-height:60vh;overflow:auto;padding:6px;border-radius:11px;background:var(--dsw-alias-bg-layer-3,#2b2b32);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));box-shadow:0 18px 44px -16px rgba(0,0,0,.55);}
.${NS}-chip-opt{display:flex;align-items:center;gap:10px;width:100%;padding:8px 9px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;text-align:left;}
.${NS}-chip-opt:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);}
.${NS}-chip-opt.is-on{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 16%,transparent);}
.${NS}-chip-opt-label{flex:1 1 auto;}
.${NS}-chip-opt-chk{width:13px;height:13px;border-radius:50%;flex:0 0 auto;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);}
.${NS}-chip-opt.is-on .${NS}-chip-opt-chk{background:var(--dsw-alias-brand-primary,#a78bfa);border-color:transparent;}
/* 材质库下拉（气泡 / 输入框共用）：触发按钮 + 图库缩略图弹层，全部 token 派生 */
.${NS}-mat-trigger{display:inline-flex;align-items:center;gap:9px;min-width:150px;max-width:230px;justify-content:space-between;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#353638) 68%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;}
.${NS}-mat-trigger:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);}
.${NS}-mat-trigger-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;}
.${NS}-mat-thumb{width:34px;height:24px;border-radius:6px;flex:0 0 auto;background-color:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#f4f4f6) 60%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 22%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.25);}
.${NS}-mat-thumb-follow{display:inline-flex;align-items:center;justify-content:center;background-image:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 22%,transparent),transparent 70%);}
.${NS}-mat-thumb-ico{font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary);}
.${NS}-mat-menu{position:fixed;z-index:2000;min-width:288px;max-height:70vh;overflow:auto;padding:7px;border-radius:12px;background:var(--dsw-alias-bg-layer-3,#2b2b32);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));box-shadow:0 18px 44px -16px rgba(0,0,0,.55);}
.${NS}-mat-opt{display:flex;align-items:center;gap:11px;width:100%;padding:8px 9px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-align:left;}
.${NS}-mat-opt:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);}
.${NS}-mat-opt.is-on{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 16%,transparent);}
.${NS}-mat-opt .${NS}-mat-thumb{width:58px;height:40px;border-radius:8px;}
.${NS}-mat-info{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto;}
.${NS}-mat-name{font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:500;color:var(--dsw-alias-label-primary);}
.${NS}-mat-desc{font-size:11px;line-height:1.3;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-mat-radio{width:14px;height:14px;border-radius:50%;flex:0 0 auto;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);}
.${NS}-mat-opt.is-on .${NS}-mat-radio{background:var(--dsw-alias-brand-primary,#a78bfa);border-color:transparent;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 20%,transparent);}
/* 会话导航箭头：挂 document.body 的 fixed 浮层（避开标题栏 containment 让 fixed 以标题栏为包含块）。
   形态照抄宿主 .EvIC1a_toBottom（浮动按钮填充、面板阴影、hover 换底色），尺寸按实机反馈 34→28、
   贴在输入框上方右缘；自动加载更早期间整组 disabled 变淡。 */
.${NS}-nav-arrows{position:fixed;z-index:9;display:none;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;}
.${NS}-nav-arrows[data-on="1"]{display:flex;}
.${NS}-nav-arrow{width:22px;height:22px;color:var(--dsw-alias-label-primary);background:var(--dsw-specific-input-major,var(--dsw-alias-button-floating-fill));box-shadow:0 4px 16px 0 rgba(0,0,0,.04),0 0 24px 0 rgba(0,0,0,.04);cursor:pointer;pointer-events:auto;border:0;border-radius:100px;justify-content:center;align-items:center;padding:0;display:flex;}
.${NS}-nav-arrow:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-nav-arrow:hover{background:var(--dsw-alias-button-floating-hover);}
.${NS}-nav-arrows[data-busy="1"] .${NS}-nav-arrow{opacity:.5;}
.${NS}-nav-arrow svg{display:block;pointer-events:none;}
/* 导航箭头/历史按钮图标文案守卫：三枚是 body 级玻璃圆钮、不在宿主统一守卫容器内，原用 label-primary 固定墨色，
   压深壁纸时图标发灰。按按钮自身玻璃底 + 背后壁纸合成选墨（深底浅墨/浅底深墨），只换图标墨色、不改玻璃材质。 */
html:root .${NS}-nav-arrows[data-cx-nav="light"] .${NS}-nav-arrow{color:#f7f5ef!important;}
html:root .${NS}-nav-arrows[data-cx-nav="dark"] .${NS}-nav-arrow{color:#12141a!important;}
.${NS}-nav-history-pop{position:fixed;z-index:1300;display:none;flex-direction:column;min-width:260px;max-width:min(440px,calc(100vw - 16px));padding:6px;border-radius:var(--dsw-radius-lg,14px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));box-sizing:border-box;background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,rgba(32,32,36,.72)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-nav-history-pop[data-on="1"]{display:flex;}
.${NS}-nav-history-head{flex:none;padding:4px 8px 6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-nav-history-list{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.${NS}-nav-history-item{flex:none;width:100%;text-align:left;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.4;padding:7px 9px;border-radius:var(--dsw-radius-sm,8px);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.${NS}-nav-history-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-nav-history-empty{padding:14px 10px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
/* 历史弹框文案守卫：弹出层是 body 级菜单玻璃，压在深壁纸/正文上时标题(secondary)、条目(primary)、空态(tertiary)会发灰。
   按真实 DOM 背衬（逐层 alpha 合成 + 自身玻璃底）选墨 → data-cx-nhist=light|dark；只换文字墨色、不动玻璃底。 */
html:root .${NS}-nav-history-pop[data-cx-nhist="light"]{color:#f7f5ef!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-head,html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-item{color:#f7f5ef!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-empty{color:rgba(247,245,239,.72)!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"]{color:#12141a!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-head,html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-item{color:#12141a!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-empty{color:rgba(18,20,26,.72)!important;}
/* 右侧「轮次导航 / 消息树」细线指标守卫：宿主 mark 细线用 --dsw-alias-border-l4（很淡），压深壁纸几乎看不见。
   按壁纸极性给 nav 打 data-cx-turnrail=light|dark，只换细线颜色，不改尺寸/透明度/间距。 */
html:root nav[data-cx-turnrail="light"] button[class*="_mark"]:before{background:#f7f5ef!important;}
html:root nav[data-cx-turnrail="dark"] button[class*="_mark"]:before{background:#12141a!important;}
/* 侧栏收起清轨：兜底展开按钮直接作为 📁 工作区按钮的兄弟节点插进标题栏 flex 流。
   位置交给布局（align-items:center + gap:6px），不写 fixed 坐标、不算 rect —— 既不会与 📁 重叠，
   也不会因写宿主样式触发自己的 MutationObserver 自激。qol / 旧包在场时隐藏。 */
.${NS}-rail-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);cursor:pointer;padding:0;line-height:1;}
/* 用户要求：图标整体旋转 180°，方框里的竖线朝右（暗示向右侧展开）。 */
.${NS}-rail-btn svg{width:16px;height:16px;display:block;transform:rotate(180deg);}
.${NS}-rail-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,currentColor);}
.${NS}-rail-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
/* 标题栏不存在时（空白态 / 关掉标题栏导航）才退回 fixed 浮块，保证仍有展开入口。
   浮块坐标不写死：railFreePosition() 读宿主会话标题的 rect，让按钮垂直与标题中线对齐、
   水平左右留白相等；crumb 不在（空白态）时才用这里 8px 的兜底值。 */
.${NS}-rail-btn[data-free="1"]{position:fixed;left:8px;top:8px;z-index:80;}
/* 工作区按钮原本 margin-left:-8px 抵消自身 padding；前面多了按钮时撤掉，免得两个按钮贴一起。
   仅非 mac：mac 收起态标题栏已在窗口 chrome 带之后（见上方 clearance 规则），启动按钮由宿主 seat 提供，
   前面不再有自建按钮，保留 -8px 让图标与宿主会话标题同基线。 */
html:not([data-platform="darwin"]).${NS}-rail-on .${NS}-titlebar-ws{margin-left:0;}
html[data-platform="darwin"].${NS}-rail-on .${NS}-titlebar-ws{margin-left:-8px;}
/* 收起态整组左移：宿主 crumb padding:4px 8px + titleCluster gap:10px ≈18px，
   再叠加上面撤掉的 8px 负 margin ≈26px 空白。按截图实测（DPR=2）逐轮收敛：
   竖线→内容原本 53 设备像素；左移 20px 后剩 13（6.5 CSS px），但按钮↔📁 有 24，
   两侧不对称；回调到 14px 后左侧 ≈25 设备像素，与右侧 24 对称（各 ≈12 CSS px）。
   负 margin 加在第一个 flex item 上带动整组，不改按钮与 📁 的相对间距；
   data-free=1 的 fixed 浮块不适用。仅非 mac：mac 收起态该按钮要么被宿主 seat 取代、要么由 clearance 规则定位，不能再左移。 */
html:not([data-platform="darwin"]).${NS}-rail-on .${NS}-rail-btn[data-free="0"]{margin-left:-14px;}
/* 收起态悬浮浮层：悬浮展开按钮时贴左缘弹出「工作区 / 会话」列表，鼠标可移入点选。
   纯 DOM 节点（按钮本身不占 slot），portal 到 body，position:fixed 由 railFlyPosition() 定位。 */
.${NS}-rail-flyout{position:fixed;z-index:1090;display:none;flex-direction:column;width:260px;max-height:min(70vh,520px);padding:6px;overflow:auto;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));color:var(--dsw-alias-label-primary,CanvasText);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));}
.${NS}-rail-flyout[data-on="1"]{display:flex;}
.${NS}-rail-flyout-head{display:flex;align-items:center;gap:6px;margin:6px 8px 4px;}
.${NS}-rail-flyout-title{flex:1;min-width:0;margin:0;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-add{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:-2px -4px -2px 0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);cursor:pointer;padding:0;}
.${NS}-rail-flyout-add:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-rail-flyout-add svg{width:14px;height:14px;display:block;}
.${NS}-rail-flyout-row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.35;text-align:left;cursor:pointer;}
.${NS}-rail-flyout-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));}
.${NS}-rail-flyout-row[data-current="1"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));font-weight:600;}
.${NS}-rail-flyout-ic{flex:none;display:inline-flex;width:16px;height:16px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-ic svg{width:16px;height:16px;display:block;}
.${NS}-rail-flyout-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-rail-flyout-time{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-sep{height:1px;margin:4px 8px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.25));}
.${NS}-rail-flyout-empty{padding:4px 8px 8px;font-size:12px;color:var(--dsw-alias-label-tertiary,currentColor);}
/* 收起态左轨收窄：轨道变窄时不能只改宽度——36px 控件/图标也要等比缩小，否则会贴左或被裁。
   收窄生效（html 挂 dsh-cockpit-rail-narrow）时，--dsh-cockpit-rail-s = 目标宽度 / 宿主 56px，
   railPatchFrame 写入；这里按比例缩 padding、行高、按钮盒，并用 transform 等比缩放 svg。
   标准档（100%）不挂这个类，完全走宿主原生 36px 控件 / 18px 图标。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"]{padding-top:calc(18px * var(--dsh-cockpit-rail-s,1))!important;padding-bottom:calc(6px * var(--dsh-cockpit-rail-s,1))!important;padding-left:calc(10px * var(--dsh-cockpit-rail-s,1))!important;padding-right:calc(10px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"]{height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="iconButton"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="panelRow"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="newSession"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="searchButton"]{width:calc(36px * var(--dsh-cockpit-rail-s,1))!important;height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;min-width:0!important;min-height:0!important;}
/* 搜索按钮的 36px 外层容器也要跟着缩，否则容器仍 36px 会把 24px 按钮顶得偏右、并且溢出轨道。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] div:has(> button[class*="searchButton"]){width:calc(36px * var(--dsh-cockpit-rail-s,1))!important;height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
/* 工作区分组标题头宿主默认 36px 高、按钮在其中垂直居中留出 ~5.8px 上下内距；收窄时压到与按钮同高，消掉这段多余竖向留白。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [data-sidebar-workspace-header]{height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="newSession"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="panelList"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="regionArea"] svg{transform:scale(var(--dsh-cockpit-rail-s,1));transform-origin:center center;}
/* 底部设置/头像不是固定 36px 按钮，用 zoom 整体按同一比例缩，宽度反向补偿以保持占满轨道。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="settingsArea"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="footerActions"]{zoom:var(--dsh-cockpit-rail-s,1);width:36px!important;height:auto!important;}
/* 元素上下间距三档：统一改 logoRow / New Session / panelList / 工作区分组头 / 搜索 / footArea 的竖向留白。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="newSessionRow"]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
/* panelList 到下方工作区分组的视觉间距已由 panelList 末尾 hidden moreAnchor 的 gap 提供，这里 margin-bottom 归零，避免与 gap 叠加翻倍。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="panelList"]{gap:var(--dsh-cockpit-rail-gap,12px)!important;margin-bottom:0!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [data-sidebar-workspace-header]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] div:has(> button[class*="searchButton"]){margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="footArea"]{gap:var(--dsh-cockpit-rail-gap,12px)!important;}
/* panelList 末尾的「更多」按钮与下方 regionArea（工作区/Add workspace）是兄弟节点，不属于 panelList 的 gap，
   故 panelList→regionArea 之间原本 0 间距、按钮贴死；这里补 margin-top 与其它项等距（用户 2026-12-03 报蓝框重叠）。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="regionArea"]{margin-top:var(--dsh-cockpit-rail-gap,12px)!important;}
/* 队列保险箱：输入框上方的一条提醒（数据按 sessionId 隔离） */
/* 队列保险箱提醒条：宽度、居中、贴输入框的规则照抄宿主 QueueDock 的 .dock，
   于是它正好落在官方队列条原本占的位置，而不是 composerStack 的左缘。
   表面照抄官方 .panel 的 :before/:after（specific-menu 底 + 半透明描边 + 上方圆角）。 */
.${NS}-qv{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));max-width:calc(var(--dsh-composer-card-max-width,952px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));margin:0 auto calc(0px - var(--dsh-composer-stack-gap,6px) - 3px);padding:0 var(--dsh-composer-dock-inset,8px);flex:none;display:flex;align-items:center;gap:6px;position:relative;}
.${NS}-qv-chip{position:relative;isolation:isolate;display:flex;align-items:center;gap:7px;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;height:30px;border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-radius:999px;padding:0 12px 0 10px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));color:var(--dsw-alias-label-primary,#ececf0);text-align:left;cursor:pointer;font:var(--dsw-font-xs-13,13px/20px system-ui);box-shadow:var(--dsw-elevation-prominent,0 2px 8px rgba(0,0,0,.08));transition:background .12s ease,color .12s ease;}
.${NS}-qv-chip:before{display:none;}
.${NS}-qv-chip:after{display:none;}
.${NS}-qv-chip:hover{background:rgba(127,127,127,.12);}
.${NS}-qv-chip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-qv-chip:disabled{cursor:default;opacity:.6;}
.${NS}-qv-chip[data-state="error"]{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 14%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-caret{flex:none;font-size:10px;line-height:1;opacity:.75;transform:translateY(-1px);}
.${NS}-qv-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;font-size:11px;line-height:1;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-qv-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-qv[data-open="1"] .${NS}-qv-chip,.${NS}-qv[data-open="1"] .${NS}-qv-ignore{visibility:hidden;}
.${NS}-qv-ignore{flex:none;height:28px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;}
.${NS}-qv-ignore:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-ignore:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-ignore:disabled{opacity:.45;cursor:not-allowed;}
/* 空队列二次确认层：浮在提醒条上方，照抄宿主菜单底 + 描边 + 阴影 */
.${NS}-qv-confirm{position:absolute;left:0;right:0;bottom:calc(100% + 8px);z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-qv-confirm-title{font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-confirm-text{color:var(--dsw-alias-label-secondary,#b6b6be);}
.${NS}-qv-confirm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:2px;}
.${NS}-qv-confirm-btn{height:28px;padding:0 12px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary,#b6b6be);font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;}
.${NS}-qv-confirm-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-confirm-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-confirm-btn[data-variant="primary"]{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-qv-confirm-btn[data-variant="primary"]:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-mark{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;color:var(--dsw-alias-state-success-primary,#3fae6a);cursor:default;}
.${NS}-qv-mark svg{display:block;width:16px;height:16px;}
.${NS}-qv-fork{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-secondary,#b6b6be);cursor:pointer;padding:0;font:inherit;transition:color .12s ease,background .12s ease;}
.${NS}-qv-fork-glyph{display:inline-flex;align-items:center;justify-content:center;}
.${NS}-qv-fork svg{display:block;width:16px;height:16px;}
.${NS}-qv-fork:hover{color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-fork:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-qv-fork[data-busy="1"]{cursor:default;color:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-qv-fork[data-busy="1"] .${NS}-qv-fork-glyph{display:inline-flex;animation:dsh-cockpit-qv-spin .8s linear infinite;}
.${NS}-qv-run,.${NS}-qv-pull{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-secondary,#b6b6be);cursor:pointer;padding:0;font:inherit;transition:color .12s ease,background .12s ease;}
.${NS}-qv-run-glyph,.${NS}-qv-pull-glyph{display:inline-flex;align-items:center;justify-content:center;}
.${NS}-qv-run svg{display:block;width:18px;height:18px;}
.${NS}-qv-pull svg{display:block;width:16px;height:16px;}
.${NS}-qv-run:hover{color:var(--dsw-alias-state-success-primary,#3fae6a);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-pull:hover{color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-run:focus-visible,.${NS}-qv-pull:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
@keyframes dsh-cockpit-qv-spin{to{transform:rotate(360deg);}}
/* 队列拖拽排序：行首六点把手（悬停加深，随主题取墨色）。grip 作为 li 首个子元素自然占位 */
.${NS}-qv-grip{display:inline-flex;flex:0 0 auto;align-self:center;align-items:center;justify-content:center;width:12px;height:18px;border:none;background:transparent;padding:0;margin:0;color:var(--dsw-alias-label-quaternary,rgba(128,128,128,.5));cursor:grab;border-radius:var(--dsw-radius-sm,6px);touch-action:none;opacity:.72;transition:color .12s ease,background .12s ease,opacity .12s ease;}
.${NS}-qv-grip:hover{color:var(--dsw-alias-label-secondary,#b6b6be);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));opacity:1;}
.${NS}-qv-grip:active{cursor:grabbing;}
.${NS}-qv-grip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-qv-grip-glyph{display:inline-grid;grid-template-columns:repeat(2,2px);grid-auto-rows:2px;gap:2px;}
.${NS}-qv-grip-glyph i{display:block;width:2px;height:2px;border-radius:50%;background:currentColor;}
.${NS}-qv-drag-origin{opacity:.32;}
.${NS}-qv-drag-ghost{position:fixed;z-index:2147483000;pointer-events:none;margin:0;box-sizing:border-box;border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.32));opacity:.97;}
.${NS}-qv-drop-line{position:absolute;left:8px;right:8px;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary,#5b8cff);pointer-events:none;z-index:5;}
.${NS}-qv-flash{position:fixed;z-index:10001;pointer-events:none;padding:6px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;max-width:260px;}
.${NS}-qv-flash[data-tone="error"]{color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-flash[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-qv-tip{position:fixed;z-index:10004;pointer-events:none;white-space:nowrap;padding:5px 9px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 提问卡选项说明：悬浮显示完整文案的 portal tip。独立于文档流、pointer-events:none，
   不占原空间、不动描述节点的 clamp/max-height，所以不会像旧 hover 展开那样撑高行导致跳动。 */
.${NS}-qcard-tip{position:fixed;z-index:10004;pointer-events:none;white-space:normal;overflow-wrap:anywhere;word-break:break-word;max-width:min(360px,calc(100vw - 16px));padding:8px 11px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 队列保险箱「可放回清单」：portal 到 body 的独立浮层，贴在提醒条上方，列表可滚动 */
.${NS}-qv-panel{position:fixed;z-index:10002;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-qv-panel-head{flex:none;display:flex;align-items:center;gap:8px;padding:9px 10px 4px 13px;}
.${NS}-qv-panel-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-panel-count{flex:none;min-width:18px;height:18px;padding:0 6px;border-radius:9px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-secondary,#b6b6be);font-size:11px;line-height:18px;text-align:center;font-variant-numeric:tabular-nums;}
.${NS}-qv-panel-close{flex:none;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);font:inherit;font-size:16px;line-height:1;cursor:pointer;padding:0;}
.${NS}-qv-panel-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-panel-putall{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));cursor:pointer;transition:background .12s ease;}
.${NS}-qv-panel-putall .${NS}-qv-icon{width:13px;height:13px;}
.${NS}-qv-panel-putall[data-busy="1"] .${NS}-qv-icon{animation:dsh-cockpit-qv-spin .8s linear infinite;}
.${NS}-qv-panel-putall:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-panel-putall:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-panel-putall:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-qv-panel-close:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-panel-list{flex:1;min-height:0;overflow:auto;padding:1px 4px 4px;display:flex;flex-direction:column;gap:1px;}
.${NS}-qv-item{box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:2px 4px 2px 8px;border-radius:var(--dsw-radius-md,10px);background:transparent;transition:background .1s ease;}
.${NS}-qv-item:hover{background:rgba(127,127,127,.08);}
.${NS}-qv-item[data-busy="1"]{opacity:.6;}
.${NS}-qv-item[data-busy="1"]:hover{background:transparent;}
.${NS}-qv-item-head{display:flex;align-items:center;gap:6px;min-width:0;min-height:24px;}
.${NS}-qv-item[data-expanded="1"] .${NS}-qv-item-head{align-items:flex-start;}
.${NS}-qv-item-idx{flex:none;width:13px;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:11px;line-height:16px;text-align:left;font-variant-numeric:tabular-nums;}
.${NS}-qv-item-body{flex:1;min-width:0;display:flex;flex-direction:column;}
.${NS}-qv-item-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xs-13-font-size,13px);line-height:18px;}
.${NS}-qv-item-text[data-clamped="0"]{white-space:pre-wrap;word-break:break-word;overflow:visible;}
.${NS}-qv-item-more{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;}
.${NS}-qv-item-more:hover{background:rgba(127,127,127,.13);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-item-more:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-item-actions{flex:none;display:flex;align-items:center;gap:0;}
.${NS}-qv-item-imgs{display:flex;flex-wrap:wrap;gap:6px;padding-left:19px;}
.${NS}-qv-thumb-wrap{position:relative;flex:none;display:inline-flex;}
.${NS}-qv-thumb-count{position:absolute;right:-4px;bottom:-4px;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:var(--dsw-alias-bg-layer-2,#232324);color:var(--dsw-alias-label-secondary,#b6b6be);font-size:10px;line-height:14px;text-align:center;font-variant-numeric:tabular-nums;}
.${NS}-qv-thumb{flex:none;width:32px;height:32px;box-sizing:border-box;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:var(--dsw-alias-bg-base,#1b1b1d);overflow:hidden;padding:0;cursor:zoom-in;transition:border-color .12s ease;}
.${NS}-qv-thumb img{display:block;width:100%;height:100%;object-fit:cover;}
.${NS}-qv-thumb[data-state="loading"]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));cursor:default;}
.${NS}-qv-thumb[data-state="failed"]{display:flex;align-items:center;justify-content:center;padding:0;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:default;}
.${NS}-qv-thumb-x{width:18px;height:18px;opacity:.75;}
.${NS}-qv-item-btn,.${NS}-qv-panel-btn{flex:none;height:26px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;transition:background .12s ease;}
.${NS}-qv-item-btn:hover,.${NS}-qv-panel-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-item-btn:focus-visible,.${NS}-qv-panel-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-item-btn:disabled,.${NS}-qv-panel-btn:disabled{opacity:.5;cursor:not-allowed;}
.${NS}-qv-item-btn[data-variant="primary"],.${NS}-qv-panel-btn[data-variant="primary"]{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));padding:0 12px;}
.${NS}-qv-item-btn[data-variant="primary"]:hover,.${NS}-qv-panel-btn[data-variant="primary"]:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-icon{display:block;width:14px;height:14px;flex:none;}
.${NS}-qv-icon-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-qv-icon-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-qv-icon-btn:hover{background:rgba(127,127,127,.13);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-icon-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-icon-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-qv-icon-btn[data-variant="danger"]:hover{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 12%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-icon-btn[data-armed="1"],.${NS}-qv-icon-btn[data-armed="1"]:hover{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 16%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-icon{display:block;width:15px;height:15px;}
.${NS}-qv-panel-foot{flex:none;display:flex;align-items:center;gap:8px;padding:7px 12px 7px 14px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18));}
.${NS}-qv-panel-note{flex:1;min-width:0;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:11px;line-height:16px;}
.${NS}-qv-panel-note[data-tone="error"]{color:var(--dsw-alias-state-danger-primary,#e5534b);}
/* 空队列确认：在面板底部原位展开（不再浮在提醒条上方） */
.${NS}-qv-confirm-inline{position:static;left:auto;right:auto;bottom:auto;z-index:auto;border:0;border-radius:0;background:transparent;box-shadow:none;padding:0;gap:6px;width:auto;}
/* 图片大图预览 */
.${NS}-qv-preview{position:fixed;inset:0;z-index:10003;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.72);cursor:zoom-out;}
.${NS}-qv-preview img{max-width:100%;max-height:100%;border-radius:var(--dsw-radius-md,8px);box-shadow:0 12px 48px rgba(0,0,0,.5);}
/* 会话底色（功能 E）：色值只走行内 --dsh-cockpit-tint，静态规则只负责形状 */
.${NS}-row-wrap{position:relative;display:flex;align-items:center;gap:2px;border-radius:var(--dsw-radius-md,8px);}
/* m03255：下拉同步左栏 9edaf4a——伪元素圆角染色块（渐变块行中部左缘必是直线，圆角只能靠伪元素载体） */
/* 下拉会话行整行底色：与左栏同款浓度（--dsh-cockpit-tint-a，默认16%）、圆角裁切、两侧铺满到边（含当前会话，右侧不留缺口）。
   （2afd439 重构时误删了这几条 ::before 规则，导致同一会话在左栏有底色、下拉里没有 → 用户报「底色效果不同」，此恢复。） */
.${NS}-row-wrap.${NS}-row-tinted{position:relative;}
.${NS}-row-wrap.${NS}-row-tinted::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent);border-radius:var(--dsw-radius-md,8px);pointer-events:none;}
.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row,.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row-tint-btn{position:relative;z-index:1;}
/* 当前会话磨砂玻璃凸显，与左栏一致（受独立开关 html.${NS}-glass-on 控制）；未设色用中性玻璃，设了色掺本色 26% + 描边 */
html.${NS}-glass-on .${NS}-row-wrap.${NS}-row-current::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent);border-radius:var(--dsw-radius-md,8px);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 18%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 34%,transparent);pointer-events:none;}
html.${NS}-glass-on .${NS}-row-wrap.${NS}-row-current.${NS}-row-tinted::before{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 46%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent);}
.${NS}-row-wrap.${NS}-row-current > .${NS}-row,.${NS}-row-wrap.${NS}-row-current > .${NS}-row-tint-btn{position:relative;z-index:1;}
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current::before{right:0;}
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current .${NS}-row{font-weight:600;}
.${NS}-row-wrap > .${NS}-row{flex:1;min-width:0;}
.${NS}-row-tint-btn{flex:none;width:22px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));cursor:pointer;font-size:14px;line-height:1;padding:0;opacity:.8;transition:opacity .12s ease;}
.${NS}-row-wrap:hover > .${NS}-row-tint-btn,.${NS}-row-wrap:focus-within > .${NS}-row-tint-btn{opacity:1;}
.${NS}-row-tint-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-row-tint-btn:focus-visible{opacity:1;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-tint-dot{flex:none;display:inline-block;width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.14);}
.${NS}-row-tint-marker{flex:none;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:2px;color:var(--dsh-cockpit-tint,var(--dsw-alias-label-tertiary,#9b9ba3));}
.${NS}-row-tint-marker svg{display:block;width:15px;height:15px;}
.${NS}-row-tint-marker-hover{border:none;background:transparent;padding:0;cursor:pointer;width:20px;height:20px;margin-left:4px;border-radius:var(--dsw-radius-sm,6px);}
.${NS}-row-tint-marker-hover:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
/* 左侧会话行「整行铺色」（2026-11-19 用户改回整行底色）：宿主行自带 radius:12px，背景自动裁圆角；浓度走 --dsh-cockpit-tint-a */
[data-row-key^="session:"].${NS}-tinted-row{background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
/* 激活会话「磨砂玻璃凸显」（独立开关 → html.${NS}-glass-on）；未设色用中性玻璃，设了色掺本色 */
html.${NS}-glass-on [data-row-key^="session:"].${NS}-glass-row{background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent) !important;backdrop-filter:blur(16px) saturate(160%);-webkit-backdrop-filter:blur(16px) saturate(160%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 18%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 34%,transparent),0 1px 2px rgba(0,0,0,.10) !important;}
html.${NS}-glass-on [data-row-key^="session:"].${NS}-glass-row.${NS}-tinted-row{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 46%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent),0 1px 2px rgba(0,0,0,.12) !important;}
.${NS}-tint-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:34px;padding:6px 8px;border:none;background:transparent;color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));font:inherit;font-size:13px;text-align:left;cursor:pointer;border-radius:var(--dsw-radius-md,8px);}
.${NS}-tint-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-tint-panel{position:fixed;z-index:${OVERLAY_TOP_Z + 10};width:236px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border-radius:var(--dsw-radius-lg,16px);padding:10px;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:13px;line-height:18px;}
.${NS}-tint-panel-title{display:flex;align-items:center;gap:6px;font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);padding:2px 2px 6px;}
.${NS}-tint-label{font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);margin:8px 2px 4px;}
.${NS}-tint-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;}
.${NS}-tint-swatch-wrap{position:relative;display:inline-flex;}
.${NS}-tint-swatch{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);}
.${NS}-tint-swatch[data-active="1"]{border-color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-tint-swatch:hover{transform:scale(1.08);}
.${NS}-tint-swatch-del{position:absolute;top:-6px;right:-6px;width:14px;height:14px;border:none;border-radius:50%;background:var(--dsw-alias-bg-layer-2,#333);color:var(--dsw-alias-label-primary,#ececf0);font-size:10px;line-height:14px;text-align:center;padding:0;cursor:pointer;}
.${NS}-tint-custom-row{display:flex;align-items:center;gap:6px;}
.${NS}-tint-color-input{width:30px;height:26px;flex:none;border:none;background:transparent;padding:0;cursor:pointer;}
.${NS}-tint-hex{flex:1;min-width:0;height:26px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#ececf0);font:inherit;font-size:12px;padding:0 6px;}
.${NS}-tint-preview{width:18px;height:18px;flex:none;border-radius:4px;background:transparent;box-shadow:inset 0 0 0 1px rgba(128,128,128,.3);}
.${NS}-tint-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;}
.${NS}-tint-btn{flex:1 1 auto;min-width:64px;height:26px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#ececf0);font:inherit;font-size:12px;cursor:pointer;padding:0 6px;}
.${NS}-tint-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-tint-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-theme-palette{display:grid;grid-template-columns:124px minmax(0,1fr);column-gap:14px;padding:2px 0 14px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-theme-palette.${NS}-theme-embedded{display:block;padding:0;border-bottom:none;}
.${NS}-theme-embedded .${NS}-theme-content{display:block;}
.${NS}-theme-embedded .${NS}-theme-sec{border-bottom:none;padding:0;}
/* 主题页两栏：左侧分区目录（等高标签、滚动高亮），右侧内容 */
.${NS}-theme-toc{position:sticky;top:8px;align-self:flex-start;display:flex;flex-direction:column;gap:2px;padding-top:2px;}
.${NS}-theme-toc-item{appearance:none;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:15px;color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px 8px;border-radius:8px;height:38px;box-sizing:border-box;display:flex;align-items:center;overflow:hidden;transition:background .15s ease,color .15s ease;}
.${NS}-theme-toc-item:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#ececf0) 8%,transparent);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-theme-toc-item-active{color:var(--dsw-alias-label-primary,#ececf0);font-weight:600;background:color-mix(in srgb,var(--dsw-brand-primary,#4c8dff) 14%,transparent);}
.${NS}-theme-content{min-width:0;display:flex;flex-direction:column;}
.${NS}-theme-sec{padding:2px 0 16px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.14));}
.${NS}-theme-sec:first-child{padding-top:0;}
.${NS}-theme-sec:last-child{border-bottom:none;padding-bottom:2px;}
.${NS}-theme-sec>.${NS}-tint-label{margin:2px 0 0;}
@media (max-width:560px){.${NS}-theme-palette{grid-template-columns:1fr;}.${NS}-theme-toc{position:static;flex-direction:row;flex-wrap:wrap;gap:6px;margin-bottom:8px;padding-top:0;}.${NS}-theme-toc-item{min-height:0;padding:4px 8px;}}
/* 预设色卡片（参考官方主题市场形态）：迷你界面预览 + 下方色名，选中卡描边用该卡自己的 accent 色 */
.${NS}-theme-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;}
/* fx 3 张 / 质感 4 张：auto-fit 满铺整行，卡片不窄不挤 */
.${NS}-fx-cards{grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:10px;}
/* 6/8 个选项的区（质感/发光/边框）固定三列：与只有 3 个选项的区同宽，避免出现 5+1 的孤行 */
.${NS}-fx-cards-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.${NS}-distro-cards{grid-template-columns:repeat(4,1fr);gap:10px;}
.${NS}-theme-cards.${NS}-cols-3{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}
.${NS}-theme-card{display:flex;flex-direction:column;align-items:center;gap:7px;padding:7px 9px 8px;border:1.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));border-radius:var(--dsw-radius-md,12px);background:transparent;cursor:pointer;overflow:hidden;transition:border-color .15s,transform .2s cubic-bezier(.34,1.56,.64,1),box-shadow .2s;}
.${NS}-theme-card:hover{border-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.45));transform:translateY(-2px);box-shadow:0 6px 16px rgba(0,0,0,.12);}
.${NS}-theme-card[data-active="1"]{border-color:var(--card-accent,var(--dsw-alias-brand-primary,#4c8dff));box-shadow:0 0 0 1px var(--card-accent,var(--dsw-alias-brand-primary,#4c8dff));}
@media (prefers-reduced-motion: reduce){.${NS}-theme-card{transition:border-color .15s;transform:none;box-shadow:none;}}
/* 预览表面统一走「玻璃」而非纯白 bg-layer-1：亮色半透主题下纯白=死白块（用户反馈），
   改 42% bg-layer-3 + blur8 + 发丝描边，深浅自动翻转，贴合面板玻璃质感。 */
.${NS}-theme-pv{box-sizing:border-box;width:100%;height:56px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 45%,transparent);border-radius:8px;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:0 14px;}
.${NS}-theme-pv-line{height:5px;border-radius:2.5px;flex:none;}
.${NS}-theme-pv-title{width:58%;background:var(--dsw-alias-label-primary,#333);}
.${NS}-theme-pv-body{width:80%;background:var(--dsw-alias-label-tertiary,#bbb);}
.${NS}-theme-pv-accent{width:38%;background:var(--pv-accent-l);}
body[data-ds-dark-theme] .${NS}-theme-pv-accent{background:var(--pv-accent-d);}
.${NS}-theme-card-label{font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary,#888);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}
/* 效果预览卡（fx / 质感 / 背景预设共用框架）：预览区画真实材质小样 */
.${NS}-fx-pv{box-sizing:border-box;width:100%;height:56px;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;position:relative;}
.${NS}-fx-pv-canvas{box-sizing:border-box;width:100%;height:100%;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 40%,transparent);display:flex;align-items:center;justify-content:center;position:relative;}
.${NS}-fx-none-line{width:46%;height:5px;border-radius:2.5px;background:var(--dsw-alias-label-tertiary,#bbb);}
.${NS}-fx-solid-block{width:70%;height:52%;border-radius:6px;background:var(--dsw-alias-label-secondary,#888);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.06);}
body[data-ds-dark-theme] .${NS}-fx-solid-block{background:var(--dsw-alias-label-secondary,#bbb);}
/* 输入框边框小样：默认=宿主细描边（内阴影模拟），虚线=主题色虚线 */
.${NS}-cb-sample{box-sizing:border-box;width:64%;height:44%;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:inset 0 0 0 1px rgba(128,128,128,.4);}
.${NS}-cb-sample-dashed{box-shadow:none;border:1.5px dashed var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-solid{box-shadow:none;border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-dotted{box-shadow:none;border:1.5px dotted var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-glow{box-shadow:0 0 10px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 50%,transparent);border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-double{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 40%,transparent);border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);outline:1.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 35%,transparent);outline-offset:2px;}
.${NS}-cb-gradient{border:1.5px solid transparent;background:linear-gradient(var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-1,#fff)) padding-box,linear-gradient(135deg,var(--dsw-alias-brand-primary,#4c8dff),color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 45%,#a05bff)) border-box;}
.${NS}-cb-corner{box-shadow:none;border:none;background-color:var(--dsw-alias-bg-layer-1,#fff);background-image:linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff));background-size:12px 2px,2px 12px,12px 2px,2px 12px,12px 2px,2px 12px,12px 2px,2px 12px;background-position:top left,top left,top right,top right,bottom left,bottom left,bottom right,bottom right;background-repeat:no-repeat;}
/* 输入框底部按钮材质小样：玻璃芯片=半透明磨砂片+发丝白边；跟随背景=透明；保持原样=实色 */
.${NS}-cc-sample{box-sizing:border-box;width:46%;height:42%;border-radius:999px;background:rgba(255,255,255,.16);backdrop-filter:blur(6px) saturate(160%);-webkit-backdrop-filter:blur(6px) saturate(160%);border:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.28);}
body[data-ds-dark-theme] .${NS}-cc-sample{background:rgba(255,255,255,.10);}
.${NS}-cc-sample-clear{background:transparent;border-color:transparent;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
.${NS}-cc-sample-off{background:var(--dsw-alias-bg-module-platform,#f5f6f7);border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
/* 毛玻璃小样：真 backdrop-filter 糊住卡片彩晕 */
.${NS}-fx-glass{box-sizing:border-box;width:70%;height:52%;border-radius:6px;background:rgba(255,255,255,.42);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;padding:0 10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.35);}
body[data-ds-dark-theme] .${NS}-fx-glass{background:rgba(30,30,36,.48);}
.${NS}-fx-glass-line{width:60%;height:4px;border-radius:2px;background:var(--dsw-alias-label-secondary,#888);}
/* 液态玻璃小样：糊得更狠 + 边缘高光双描 */
.${NS}-fx-glass-liquid{backdrop-filter:blur(9px) saturate(1.4);-webkit-backdrop-filter:blur(9px) saturate(1.4);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -1px 0 rgba(0,0,0,.1),0 0 0 .5px rgba(255,255,255,.3);}
/* 质感小样：glow 光圈 / grain、paper 噪点贴图走 inline style（贴图 URL 是 JS 常量） */
.${NS}-tex-grain .${NS}-tex-chip,.${NS}-tex-paper .${NS}-tex-chip,.${NS}-tex-sand .${NS}-tex-chip,.${NS}-tex-grid .${NS}-tex-chip,.${NS}-tex-brushed .${NS}-tex-chip{width:52%;height:44%;border-radius:7px;background:var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-tex-grid{background-image:repeating-linear-gradient(0deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px);}
body[data-ds-dark-theme] .${NS}-tex-grid{background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px);}
.${NS}-tex-brushed{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.07) 0 1px,transparent 1px 4px);}
body[data-ds-dark-theme] .${NS}-tex-brushed{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.055) 0 1px,transparent 1px 4px);}
/* 发光小样：外发光 / 霓虹环 / 内发光 / 三层极光 / 呼吸动画（芯片色吃 --glow-c=当前主题色） */
.${NS}-glow-soft .${NS}-tex-chip,.${NS}-glow-neon .${NS}-tex-chip,.${NS}-glow-inner .${NS}-tex-chip,.${NS}-glow-aurora .${NS}-tex-chip,.${NS}-glow-pulse .${NS}-tex-chip{width:52%;height:44%;border-radius:7px;background:var(--glow-c,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-glow-soft .${NS}-tex-chip{box-shadow:0 0 16px 2px color-mix(in srgb,var(--glow-c) 55%,transparent);}
.${NS}-glow-neon .${NS}-tex-chip{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--glow-c) 85%,transparent),0 0 14px color-mix(in srgb,var(--glow-c) 55%,transparent);}
.${NS}-glow-inner .${NS}-tex-chip{box-shadow:inset 0 0 16px 2px color-mix(in srgb,var(--glow-c) 70%,transparent);}
.${NS}-glow-aurora .${NS}-tex-chip{box-shadow:0 0 0 1px color-mix(in srgb,var(--glow-c) 40%,transparent),0 0 14px color-mix(in srgb,var(--glow-c) 30%,transparent),0 0 26px color-mix(in srgb,var(--glow-c) 22%,transparent);}
.${NS}-glow-pulse .${NS}-tex-chip{animation:${NS}-glow-pv 1.8s ease-in-out infinite;}
@keyframes ${NS}-glow-pv{0%,100%{box-shadow:0 0 10px color-mix(in srgb,var(--glow-c) 18%,transparent);}50%{box-shadow:0 0 22px color-mix(in srgb,var(--glow-c) 45%,transparent);}}
.${NS}-tex-chip{display:block;}
/* 背景预设卡：小样直接铺渐变 */
.${NS}-bg-cards{grid-template-columns:repeat(3,1fr);gap:10px;}.${NS}-distro-cards+.${NS}-bg-cards{margin-top:18px;}
.${NS}-bg-pv{box-sizing:border-box;width:100%;height:56px;border-radius:8px;}
.${NS}-distro-pv{position:relative;overflow:hidden;}
.${NS}-distro-dot{position:absolute;right:6px;bottom:6px;width:12px;height:12px;border-radius:50%;box-shadow:0 0 0 1.5px rgba(255,255,255,.8);}
/* 壁纸说明文字：抬到二级灰 + 低浓度磨砂底兜底（样式规范「描述文案整段」方案②），
   保证任意亮色/花哨壁纸下都可读；表面走 bg-layer-3 token 派生，明暗自动翻转。 */
.${NS}-bg-brand-note{box-sizing:border-box;display:inline-block;max-width:100%;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,#5b6169);margin:2px 0 10px;padding:7px 11px;border-radius:var(--dsw-radius-md,8px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 34%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 55%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);}
.${NS}-bg-group-label{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);margin:16px 0 6px;}
.${NS}-bg-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:10px;margin:8px 0 4px;}
.${NS}-bg-thumb{position:relative;width:100%;aspect-ratio:104/70;border-radius:10px;}
.${NS}-bg-thumb-active{box-shadow:0 0 0 2px var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-bg-thumb-pick{width:100%;height:100%;border:none;padding:0;cursor:pointer;border-radius:10px;background-size:cover;background-position:center;}
.${NS}-bg-thumb-del{position:absolute;top:-5px;right:-5px;width:17px;height:17px;padding:0;border:none;border-radius:50%;background:rgba(0,0,0,.62);color:#fff;font-size:11px;line-height:17px;text-align:center;cursor:pointer;}
.${NS}-bg-thumb-del:hover{background:rgba(0,0,0,.82);}
.${NS}-bg-thumb-badge{position:absolute;right:4px;bottom:2px;min-width:15px;height:15px;padding:0 3px;border-radius:8px;background:rgba(0,0,0,.62);color:#fff;font-size:10px;line-height:15px;text-align:center;pointer-events:none;}
/* 背景区：上传按钮 + 可见度/模糊滑杆 */
.${NS}-bg-custom-row{display:flex;gap:8px;margin:6px 0 2px;}
.${NS}-bg-upload[data-active="1"]{box-shadow:0 0 0 1.5px var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-bg-slider-row{display:flex;align-items:center;gap:10px;padding:6px 0;}
.${NS}-bg-slider-label{flex:none;width:52px;font-size:12px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-bg-slider{flex:1;accent-color:var(--dsw-alias-state-business-primary,#4f8cff);height:4px;cursor:pointer;}
.${NS}-bg-slider-val{flex:none;min-width:38px;text-align:right;font-size:12px;color:var(--dsw-alias-label-secondary,#5b6169);font-variant-numeric:tabular-nums;}
.${NS}-glass-reset{flex:none;font-size:12px;line-height:1.2;padding:5px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-1,rgba(120,120,120,.35));background:transparent;color:var(--dsw-alias-label-secondary,#5b6169);cursor:pointer;transition:color .12s,background .12s;}
.${NS}-glass-reset:hover:not(:disabled){color:var(--dsw-alias-label-primary,#ececf0);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));}
.${NS}-glass-reset:disabled{opacity:.5;cursor:default;}
.${NS}-slider-reset-row{display:flex;justify-content:flex-end;margin:2px 0 8px;}
.${NS}-slider-reset-row .${NS}-glass-reset{font-size:11.5px;padding:4px 9px;}
/* 自定义主题色行美化（仅主题页作用域，不动队列色板的同名行）：行卡片化底座 */
.${NS}-theme-palette .${NS}-tint-custom-row{gap:8px;box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);}
.${NS}-theme-palette .${NS}-tint-color-input{width:32px;height:32px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1.5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));}
.${NS}-theme-palette .${NS}-tint-color-input::-webkit-color-swatch-wrapper{padding:0;}
.${NS}-theme-palette .${NS}-tint-color-input::-webkit-color-swatch{border:none;border-radius:50%;}
.${NS}-theme-palette .${NS}-tint-hex{height:32px;border-radius:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;letter-spacing:.3px;padding:0 10px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08));transition:border-color .15s;}
.${NS}-theme-palette .${NS}-tint-hex:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-theme-palette .${NS}-tint-preview{width:24px;height:24px;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(128,128,128,.3);}
.${NS}-theme-palette .${NS}-tint-btn{height:32px;min-width:76px;border:none;border-radius:8px;background:var(--dsw-alias-brand-primary,#4c8dff);color:#fff;font-weight:500;}
.${NS}-theme-palette .${NS}-tint-btn:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 82%,#fff);}
.${NS}-theme-palette .${NS}-tint-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-tint-icon{flex:none;display:block;}
.${NS}-row-tint-btn svg,.${NS}-tint-menu-item svg,.${NS}-tint-panel-title svg{flex:none;display:block;}
/* 2026-11-11：浮层去掉整行染色块，颜色只由行尾彩色水滴按钮呈现 */
.${NS}-rail-flyout-row{position:relative;}
.${NS}-rail-flyout-row[data-current="1"] .${NS}-rail-flyout-name{font-weight:600;}
.${NS}-rail-flyout-tint{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:22px;margin-left:2px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-secondary,#c9c9cf));cursor:pointer;opacity:0;transition:opacity .12s ease;}
.${NS}-rail-flyout-row:hover .${NS}-rail-flyout-tint,.${NS}-rail-flyout-row:focus-within .${NS}-rail-flyout-tint{opacity:.9;}
.${NS}-rail-flyout-tint:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));opacity:1;}
.${NS}-rail-flyout-tint svg{flex:none;display:block;}
/* 2026-11-19：浮层改回整行铺色 + 激活玻璃（浓度/玻璃跟随设置） */
.${NS}-rail-flyout-row-tinted{background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
.${NS}-rail-flyout-row-glass{background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 16%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent);}
.${NS}-rail-flyout-row-glass.${NS}-rail-flyout-row-tinted{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 44%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 28%,transparent);}
/* 会话并排展示：拖放区 + 左栏隐藏 + 右侧列容器 + spike 降级提示 */
.${NS}-row-mirror-badge{flex:none;display:inline-flex;align-items:center;gap:2px;margin-left:2px;padding:0 3px;height:15px;border-radius:var(--dsw-radius-xs,4px);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-row-mirror-badge svg{display:block;width:11px;height:11px;}
.${NS}-row-mirror-badge-count{font-size:9px;line-height:11px;font-weight:600;letter-spacing:0;}
.${NS}-archive-layer{position:fixed;inset:0;z-index:10002;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.34);}
.${NS}-archive-card{box-sizing:border-box;width:min(420px,100%);display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-sm-14,14px/22px system-ui);}
.${NS}-archive-title{font-size:15px;line-height:22px;font-weight:600;}
.${NS}-archive-desc{margin:0;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:20px;}
.${NS}-archive-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px;}
.${NS}-archive-btn{appearance:none;height:30px;padding:0 14px;border-radius:var(--dsw-radius-md,10px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;}
.${NS}-archive-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));}
.${NS}-archive-btn-primary{border-color:transparent;background:var(--dsw-alias-state-business-primary,#4f8cff);color:#fff;}
.${NS}-archive-btn-primary:hover{filter:brightness(1.06);background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-archive-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-mirror-hidden{display:none !important;}
.${NS}-drop-backdrop{position:fixed;z-index:79;pointer-events:none;display:none;overflow:hidden;}
.${NS}-drop-dim{position:absolute;background:rgba(15,23,42,.28);}
.${NS}-drop-edge{position:fixed;box-sizing:border-box;border:2px dashed var(--dsw-alias-brand-primary,#4c8dff);border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(76,141,255,.14));box-shadow:inset 0 0 0 1px rgba(76,141,255,.18);z-index:80;pointer-events:none;display:none;transition:none;}
.${NS}-dragging-disabled, .${NS}-dragging-disabled *{cursor:not-allowed !important;}
.${NS}-drop-edge-disabled{border-color:#f87171;background:rgba(248,113,113,.12);box-shadow:inset 0 0 0 1px rgba(248,113,113,.22);}
.${NS}-drop-edge-disabled::after{content:"会话本身无法重复显示";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:6px 12px;border-radius:8px;background:rgba(127,29,29,.92);color:#fff;font-size:12px;line-height:1;white-space:nowrap;letter-spacing:.02em;}
html.${NS}-sidebar-booting [class*="sidebarCol"]{visibility:hidden!important;width:0!important;min-width:0!important;max-width:0!important;flex-basis:0!important;overflow:hidden!important;}
html.${NS}-sidebar-booting [class*="sidebarCol"],html.${NS}-sidebar-booting [class*="frame"]{transition:none!important;}
html.${NS}-mirror-instant [class*="frame"]{transition:none!important;}
html.${NS}-mirror-instant [data-sidebar-right-open],html.${NS}-mirror-instant [data-sidebar-right-opening],html.${NS}-mirror-instant [data-dockkit-divider],html.${NS}-mirror-instant [data-dockkit-host=dock]{transition:none!important;}
.${NS}-mirror-tab{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;}
.${NS}-mirror-tab > *{flex:1 1 auto;min-height:0;}
.${NS}-mirror-fallback{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:8px;height:100%;min-height:0;padding:24px;box-sizing:border-box;color:var(--dsw-alias-label-secondary,#c9c9cf);font:inherit;font-size:13px;line-height:1.6;}
.${NS}-mirror-fallback-title{color:var(--dsw-alias-label-primary,#ececf0);font-size:14px;font-weight:600;}
.${NS}-mirror-fallback-hint{max-width:46ch;}
.${NS}-mirror-fallback-code{max-width:100%;overflow:auto;padding:6px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-2,#333);font-size:11px;opacity:.8;}
`;

    function installStyles() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(`${NS}-styles`);
      if (!el) {
        el = document.createElement('style');
        el.id = `${NS}-styles`;
        document.head.appendChild(el);
      }
      // 常驻修正：宿主侧栏底部 .*_scrollFade 的渐变终点写死 #f9fafb，头像上方会留一条浅灰带；
      // 该规则不依赖壁纸/主题开没开，随基础样式常驻。
      const BASE_FIX_CSS = 'html:root [class*="scrollFade"]{background-image:none!important;}'
        // 第三方插件 @jingmei2/dsh-session-bin 的「彻底删除会话」弹窗（会话行「…」菜单）自带一层
        // .dst-backdrop 全屏遮罩，误把拖放类令牌 --dsw-alias-bg-drop 当模态遮罩用
        // （该令牌浅色主题下是 70% 白雾），点删除后整屏发白。这里把底色纠正为真正的模态遮罩
        // 令牌 --dsw-alias-bg-mask，深浅色都正常；.dst-backdrop 只属于该插件，未装时无副作用。
        + '.dst-backdrop{background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.32))!important;}';
      // client-hmr 只热换 JS 模块，旧的 <style> 会残留首次加载时的 CSS。
      // 每次 apply 都用最新 STYLE_TEXT 刷新，否则新增的 CSS 规则（月牙/时间列等）永远不生效。
      const fullCss = STYLE_TEXT + BASE_FIX_CSS;
      if (el.textContent !== fullCss) el.textContent = fullCss;
    }
