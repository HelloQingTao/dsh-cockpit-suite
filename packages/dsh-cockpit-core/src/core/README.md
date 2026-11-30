# core 分片（按原顺序拼接，禁止改名/改序）

- 00.js — preface
- 01.js — i18n（zh/en 双语文案表）
- 02.js — 会话下拉右侧的相对时间（对齐宿主侧栏行内 timeLabel，不带「前」）
- 03.js — Typert Remote 契约（与宿主半 CockpitService 对名）
- 04.js — readService / 动作
- 05.js — prefs（localStorage + 订阅，即时生效）
- 06.js — 跨浏览器 / 跨客户端共享（profile 侧 state.json 为唯一权威）
- 07.js — localStorage 按 profile 命名空间
