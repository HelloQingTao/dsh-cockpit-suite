    // ---------- Typert Remote 契约（与宿主半 CockpitService 对名） ----------

    const jsonCodec = (sym) => ({ mode: 'strict', typeSymbol: sym, create: () => ({}) });

    const typertSpec = {
      package: NS,
      methods: {
        [`${NS}/map`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#map:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js searchContent(root, query, caseSensitive, limit) 对名。
        // 参数 codec 与 result 同款（create 返回空对象 → 运行时跳过校验），
        // 必须逐参数给 wire 互异的名字，否则 $mount validateContribution 失败。
        [`${NS}/searchContent`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'root', source: 'json', codec: jsonCodec(`${NS}#searchContent:root`) },
            { name: 'query', source: 'json', codec: jsonCodec(`${NS}#searchContent:query`) },
            { name: 'caseSensitive', source: 'json', codec: jsonCodec(`${NS}#searchContent:caseSensitive`) },
            { name: 'limit', source: 'json', codec: jsonCodec(`${NS}#searchContent:limit`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#searchContent:result`, create: () => ({}) },
        },
        [`${NS}/searchNames`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'root', source: 'json', codec: jsonCodec(`${NS}#searchNames:root`) },
            { name: 'query', source: 'json', codec: jsonCodec(`${NS}#searchNames:query`) },
            { name: 'limit', source: 'json', codec: jsonCodec(`${NS}#searchNames:limit`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#searchNames:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js getAutoResumeConfig() 对名（零参数）。
        [`${NS}/getAutoResumeConfig`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#getAutoResumeConfig:result`, create: () => ({}) },
        },
        // 与 host 半 saveAutoResumeConfig(patchJson) 对名：patch 用 JSON 字符串传，
        // 参数 wire 名必须与 host 位置参数名一致（patchJson），否则 $mount validateContribution 失败。
        [`${NS}/saveAutoResumeConfig`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'patchJson', source: 'json', codec: jsonCodec(`${NS}#saveAutoResumeConfig:patchJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#saveAutoResumeConfig:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js bootInfo()（零参数）对名：client 定时比对 bootId 判断宿主是否重启。
        [`${NS}/bootInfo`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#bootInfo:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js getState()（零参数）对名：读本 profile 的全量设置镜像。
        [`${NS}/getState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#getState:result`, create: () => ({}) },
        },
        // 与 host 半 setState(stateJson) 对名：整体覆盖写（首次迁移用）。
        [`${NS}/setState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'stateJson', source: 'json', codec: jsonCodec(`${NS}#setState:stateJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#setState:result`, create: () => ({}) },
        },
        // 与 host 半 patchState(patchJson) 对名：增量合并写（日常变更用）。
        [`${NS}/patchState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'patchJson', source: 'json', codec: jsonCodec(`${NS}#patchState:patchJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#patchState:result`, create: () => ({}) },
        },
        // 媒体文件仓（跨客户端共享）：与 host 半 saveMedia(id, base64) 对名。
        [`${NS}/saveMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#saveMedia:id`) },
            { name: 'base64', source: 'json', codec: jsonCodec(`${NS}#saveMedia:base64`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#saveMedia:result`, create: () => ({}) },
        },
        // 与 host 半 readMedia(id) 对名：返回 { ok, data: base64 | null }。
        [`${NS}/readMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#readMedia:id`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#readMedia:result`, create: () => ({}) },
        },
        // 与 host 半 deleteMedia(id) 对名。
        [`${NS}/deleteMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#deleteMedia:id`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#deleteMedia:result`, create: () => ({}) },
        },
        // 与 host 半 tabMenuProviderStatus()（零参数）对名：查「移入回收站」插件安装/启用状态。
        [`${NS}/tabMenuProviderStatus`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#tabMenuProviderStatus:result`, create: () => ({}) },
        },
        // 与 host 半 tabMenuSetProvider(enable) 对名：安装/启用或停用「移入回收站」插件。
        [`${NS}/tabMenuSetProvider`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'enable', source: 'json', codec: jsonCodec(`${NS}#tabMenuSetProvider:enable`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#tabMenuSetProvider:result`, create: () => ({}) },
        },
        // 与 host 半 galleryStatus()（零参数）对名：查询画廊里各包在本 profile 的安装/启用状态。
        [`${NS}/galleryStatus`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#galleryStatus:result`, create: () => ({}) },
        },
        // 与 host 半 gallerySetEnabled(name, enable) 对名：按包名装/启/停画廊条目。
        [`${NS}/gallerySetEnabled`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'name', source: 'json', codec: jsonCodec(`${NS}#gallerySetEnabled:name`) },
            { name: 'enable', source: 'json', codec: jsonCodec(`${NS}#gallerySetEnabled:enable`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#gallerySetEnabled:result`, create: () => ({}) },
        },
        // 与 host 半 reorderQueue(sessionId, orderJson) 对名：按给定 id 顺序重排队列（next-turn）。
        [`${NS}/reorderQueue`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', source: 'json', codec: jsonCodec(`${NS}#reorderQueue:sessionId`) },
            { name: 'orderJson', source: 'json', codec: jsonCodec(`${NS}#reorderQueue:orderJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#reorderQueue:result`, create: () => ({}) },
        },
      },
    };

    function buildRemoteDescriptors(excludeEndpoints) {
      return Object.entries(typertSpec.methods)
        .filter(([endpoint]) => !excludeEndpoints || !excludeEndpoints.includes(endpoint))
        .map(([endpoint, definition]) => {
          const sep = endpoint.indexOf('/');
          return {
            ...definition,
            id: `${NS}#${endpoint}`,
            namespace: endpoint.slice(0, sep),
            method: endpoint.slice(sep + 1),
            parameters: definition.parameters.map((p) => ({ ...p, wire: p.wire ?? p.name })),
          };
        });
    }
    const TYPERT_REMOTE = {
      package: NS,
      descriptors: buildRemoteDescriptors(null),
    };
    // 旧宿主回退链：新增 RPC 未重启的宿主没有它，直接全量 $mount
    // 会 validateContribution 失败 → 整条插件不激活。故按「缺失能力」逐级剔除：
    //   NO_GALLERY            仅缺画廊装/启/停 RPC（插件是新的、宿主还没重启）
    //   NO_GALLERY_NO_REORDER 再缺重排 RPC
    //   NO_GALLERY_MIN        再缺「移入回收站」页签菜单 RPC 与壁纸媒体三 RPC（最旧宿主）
    // 任一降级只是对应能力缺席，其余功能照常；重启宿主后自动回到完整版。
    const TYPERT_REMOTE_NO_GALLERY = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
      ]),
    };
    const TYPERT_REMOTE_NO_GALLERY_NO_REORDER = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
        `${NS}/reorderQueue`,
      ]),
    };
    const TYPERT_REMOTE_NO_GALLERY_MIN = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
        `${NS}/reorderQueue`,
        `${NS}/saveMedia`,
        `${NS}/readMedia`,
        `${NS}/deleteMedia`,
        `${NS}/tabMenuProviderStatus`,
        `${NS}/tabMenuSetProvider`,
      ]),
    };

