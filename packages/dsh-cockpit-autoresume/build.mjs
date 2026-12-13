import { buildPkg } from '../dsh-cockpit-build/build-pkg.mjs';

// dsh-cockpit-autoresume：单源多包构建入口。
// 源 = 本包 src/（head.js + recipe.json + local.js + tail.js），
// recipe 里的分片语句从 dsh-cockpit-suite/src/features 与 dsh-cockpit-core/src/core 取，
// 分片一改、重跑本脚本即同步，不再手抄快照。
buildPkg('dsh-cockpit-autoresume');
