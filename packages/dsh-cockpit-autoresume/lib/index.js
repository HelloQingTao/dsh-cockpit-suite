/**
 * dsh-cockpit-autoresume — 宿主半占位。
 *
 * 自动继续的宿主能力（重启扫描 / 限流监听 / 异常中断继续 / RPC 配置）全部由
 * dsh-cockpit-core 的宿主半提供，本包只承载「可独立安装的自动继续设置 UI」，
 * 因此宿主半是空操作，仅用于让本包能被 cordis 插入、从而加载它的 client 半。
 */

export const inject = [];

export function apply() {
  // no-op：宿主逻辑在 dsh-cockpit-core
}
