# 可选编译器运行时

在跟踪的源码中，本目录刻意保持为空。本仓库不分发任何 package manifest、lockfile、依赖树、SDK 二进制或专有运行时。

可选适配器期望部署方单独安装的 `llm-wiki-compiler@1.8.0` CLI 位于默认位置：

```text
compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js
```

或位于 `CALLERWIKI_COMPILER_CLI_PATH` 指定的路径。

安装前请审查上游包和每一项传递依赖的条款。上游包采用 MIT，但其依赖关系图中包含采用独立条款或专有条款的组件。维护者必须决定该运行时是否可以接受；它不属于默认的 caller-only 部署。

如果选择自行提供，请在完成审查后安装到版本控制之外，绝不要提交 `node_modules/`，并把已安装目录视为不可信外部依赖。真实运行时编译器测试仍需显式选择启用。
参见[编译器指南](../docs/compiler-operations.md)。
