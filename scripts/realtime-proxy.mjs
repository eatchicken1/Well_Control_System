console.error([
  'realtime-proxy.mjs 已停用。',
  '实时接口已经迁移到 ASP.NET Core 后端：http://127.0.0.1:5007/api/realtime',
  '请在 Visual Studio 打开 KickDetectionSystem.slnx，选择 KickDetectionSystem.Api 的 http 配置，按 F5 启动后端。',
].join('\n'));
process.exitCode = 1;
