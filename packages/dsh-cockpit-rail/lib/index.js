/**
 * dsh-cockpit-rail — 宿主半占位。
 *
 * 侧栏清轨与悬浮浮层的全部逻辑都在 client 半（DOM 级），数据/运行时来自
 * dsh-cockpit-core。本包宿主半为空操作，仅用于让 cordis 能插入并加载 client 半。
 */

export const inject = [];

export function apply() {
  // no-op：逻辑在 client 半，宿主能力在 dsh-cockpit-core
}
