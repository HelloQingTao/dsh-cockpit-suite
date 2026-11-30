/**
 * dsh-cockpit-search — 宿主半占位。
 *
 * 搜索的宿主能力（全工作区内容/文件名 RPC：searchContent/searchNames）全部由
 * dsh-cockpit-core 的宿主半提供（CockpitService 已公开这两个 RPC），本包只承载
 * 「可独立安装的搜索 UI」（会话内搜索图标/浮层 + 工作区搜索 + 设置开关），
 * 因此宿主半是空操作，仅用于让本包能被 cordis 插入、从而加载它的 client 半。
 */

export const inject = [];

export function apply() {
  // no-op：宿主逻辑在 dsh-cockpit-core
}
