# 实验室使用登记

马路镇中心校本部科学实验登记系统。2026-10-23源码备份，供后续维护、恢复和配置自动发布使用。

日常网址：https://malu-science-lab.pages.dev/

2026-10-26更新：登记新增实验地点（实验室 / 教室）和实验类型（演示实验 / 小组实验）。新登记与修改保存时需选择类型；历史类型显示未标注。不同班级在各自教室同节上课可登记，教师、班级及同一实验室冲突仍会拦截。课程列表、详情及导出均保留地点和类型；原汇总表版式保留，附加“实验信息”工作表，详细记录在课题栏带出两项信息。

## 仓库内容

- `cloudflare-lab/`：当前Cloudflare Pages与D1服务端、独立账号登录、构建脚本及隔离测试。
- `science-lab/`：共用前端、80个课题及知识点、Excel导出逻辑与内嵌空白模板，同时保留原Sites版本源码。
- `nas-lab/`：NAS备用版源码、样式、Docker配置和恢复说明。
- 根目录两份`.xlsx`：用户提供的原始空白登记模板。
- `BACKUP-MANIFEST.json`：备份时原始源文件清单、大小和完整性摘要；后续修改文件后不再代表最新版本，版本历史以Git为准。

本仓库只备份源码和空白模板。课程记录、账号数据库、密码、密钥、授权状态、设备运行数据、安装包、教材PDF及临时测试输出不在仓库中。代码备份不能代替Cloudflare D1或NAS数据库备份。

## 恢复构建环境

使用Node.js 24。在仓库根目录执行：

```sh
npm run setup
npm run build
npm run typecheck
npm test
```

`setup`根据`science-lab/package-lock.json`安装依赖，再为Cloudflare与NAS目录建立共用依赖链接。三个源码目录须保持当前相邻位置。测试仅使用临时本地D1，不连接正式数据库。

## 重新发布

本次仅创建源码备份，尚未配置GitHub自动发布。代码提交到仓库后不会自动更新线上网站。

如需手动更新，先完成上述构建与检查，确认Wrangler登录到原Cloudflare账号，再运行：

```sh
npm run deploy:pages
```

它发布到现有`malu-science-lab` Pages项目，继续绑定原D1数据库。普通页面更新不需要重新导入数据库；禁止再次全量执行历史迁移数据导入。详细说明见`cloudflare-lab/部署说明.md`。

涉及数据库结构更新时，先备份，再应用尚未执行的版本迁移。本轮`cloudflare-lab/migrations/0002_experiment_type.sql`新增类型列并调整教室占用规则；与当前源码配套。NAS源码已适配，但NAS实际容器未随本轮Cloudflare更新而重建。

后续可配置GitHub Actions，在提交后自动构建、测试并发布到同一项目；发布凭据应放入GitHub Secrets，不能写进源码。

## 数据与备用部署

Cloudflare Pages与旧Workers入口共用D1，日常统一使用Pages网址。NAS与原Sites各自使用独立数据库，不会自动同步Cloudflare的新记录。NAS版本保留备用，启用前需要核对数据时效。

NAS镜像所需ARM64运行包和离线镜像未上传，恢复设备部署时需按NAS部署说明另行准备。
