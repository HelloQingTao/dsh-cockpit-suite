/**
 * dsh-cockpit-autoresume — 自动继续宿主半。
 *
 * 自动继续的宿主能力（重启扫描 / 限流监听 / 异常中断继续 / RPC 配置）由本包
 * createAutoResume 提供，apply 时创建实例、启动监听，并把实现注册进
 * dsh-cockpit-core 的 RPC 门面（core 保留方法签名/face 契约不变）。
 *
 * 单独安装本包 = 自动继续后台照常工作 + 设置 UI；不装本包时 core 门面返回
 * ok:false 降级，其余 RPC 不受影响。
 */

import { registerHostImpls, resolveDataDir } from 'dsh-cockpit-core';
import { createAutoResume } from './auto-resume.js';

export const inject = [];

let autoResume = null;

export async function apply(ctx) {
  try {
    autoResume = createAutoResume(ctx, undefined, { dataDir: resolveDataDir() });
    await autoResume.start();
    ctx.effect(() => autoResume?.dispose(), 'dsh-cockpit-autoresume');
    // sessionQuery / agents 跨 scope 拿不到（实测 ctx.resolve 30s 后仍 undefined，
    // ctx.agents 属性访问直接 throw）——用 cordis inject 等服务装配后回调注入。
    ctx.inject?.(['sessionQuery', 'agents', 'agentDefaultModel'], (subCtx) => {
      const query = subCtx?.sessionQuery;
      const agents = subCtx?.agents;
      const model = subCtx?.agentDefaultModel;
      if (query) autoResume?.setQueryProvider?.(() => query);
      if (agents) autoResume?.setAgentsProvider?.(() => agents);
      if (model) autoResume?.setDefaultModelProvider?.(() => model);
    });
    // agentPresets 单独 inject：缺它 resume 只能裸恢复，preset 里的 bash/文件读写等工具全丢。
    // 单独一路（不与上面合并）——老宿主没有 preset registry 时，合并会让整组回调永不触发。
    ctx.inject?.(['agentPresets'], (subCtx) => {
      const presets = subCtx?.agentPresets;
      if (presets) autoResume?.setPresetsProvider?.(() => presets);
    });
    registerHostImpls({ autoResume });
  } catch (error) {
    autoResume = null;
    ctx?.logger?.warn?.(
      `[dsh-cockpit-autoresume] 自动继续模块初始化失败（两功能不可用，主功能不受影响）: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
