# 第三方声明

本文件说明 CallerWiki 的上游集成与再分发注意事项。它不是法律意见，也不代表已确认所有第三方再分发条款都已清理。MIT 许可证适用于 CallerWiki 原创源码；分发可选第三方运行时、二进制或容器镜像前，请审查上游条款。

## 概要

本仓库不内嵌任何第三方源码树、依赖目录、软件包归档、SDK 二进制、专有运行时、容器镜像、字体、徽标、截图或真实数据集。应用核心测试只使用 Node.js 内置模块和回环 fixture。Node.js 本身是运行前提，不随项目分发。

项目自有源码、测试、文档、CSS、JavaScript 和合成 fixture 均按 MIT 许可证提供。参见 [LICENSE](LICENSE)。

## 可选 FNS 集成

- 上游项目：`haierkeys/fast-note-sync-service`
- 相关上游标签：`3.7.2`
- 上游许可证：Apache License 2.0（已在上游仓库 `3.7.2` 标签的 `LICENSE` 中核对）
- 上游链接：
  - https://github.com/haierkeys/fast-note-sync-service/tree/3.7.2
  - https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/LICENSE

可选适配器、Compose 示例和配置渲染器仅按名称引用上游服务，不复制其源码、配置、镜像或数据库。Compose 文件通过引用拉取上游镜像标签；涉及该服务的容器镜像或包的分发方必须独立核对镜像来源、digest、声明和 Apache-2.0 义务。默认 caller-only 工作流不需要 FNS。

## 可选编译器集成

- 上游包：`llm-wiki-compiler`
- 相关版本：`1.8.0`
- 上游项目：https://github.com/atomicstrata/llm-wiki-compiler
- 软件包元数据许可证：MIT（按公开 npm registry 和 `1.8.0` 版本包内 `LICENSE` 记录）

本仓库只包含原创适配器代码和文档，不包含上游编译器、其依赖树、package manifest、lockfile、已安装的 `node_modules` 目录、任何 SDK 或编译器容器镜像。用户可以自行决定单独安装上游 CLI。

上游包的传递依赖图中包含公开元数据使用非 SPDX、专有或另行协商条款的组件。本项目尚未审查或清理这些条款的再分发权限。维护者在打包、再分发或对外提供编译器运行时或镜像之前，必须完成该审查。缺少兼容外部 CLI 时，仓库中的编译器测试会跳过。

## 合成 Fixture

`fixtures/demo-vault/` 下的全部内容以及测试使用的合成身份均为本项目编写。它们都是虚构内容：名称、组织、金额、版本、地址、工单和凭据都是刻意不可用的示例，不包含真实用户、客户、员工或账户数据，并按项目 MIT 许可证提供。

## 编写的资产

除非文件自带单独声明，本仓库中的 JavaScript、CSS、SVG 插图、Markdown 和 CSV fixture 均为项目编写，适用上述 MIT 许可证。未来若加入第三方资产，必须保留其适用声明。
