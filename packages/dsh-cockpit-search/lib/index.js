/**
 * dsh-cockpit-search — 搜索宿主半。
 *
 * 全工作区内容/文件名搜索（searchContent / searchNames）由本包实现，
 * apply 时把实现注册进 dsh-cockpit-core 的 RPC 门面（core 保留方法签名/face 契约）。
 * 单独安装本包 = 搜索 UI + 搜索 RPC 可用；不装本包时 core 门面返回 ok:false 降级。
 */

import { registerHostImpls } from 'dsh-cockpit-core';
import { searchContent, searchNames } from './search.js';

export const inject = [];

export function apply() {
  registerHostImpls({ searchContent, searchNames });
}
