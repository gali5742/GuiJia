# 执行与产品入口

## E3-3 图优化

同一 ONNX Q8 与九个旧临界样本，Python ORT 1.24.3，单线程。两台 x64（Xeon 6975P-C、EPYC 9V74）在以下五个干预下的 E3-3 分数取六位相同。每行各平台导出的图摘要相同。列尾是九题中两架构动作不一致的个数。

| 处理 | x64 | Arm64 | 不一致 |
|---|---:|---:|---:|
| 基础级 | .520344 | .520488 | 0 |
| 扩展级 | .495512 | .539976 | 1 |
| 扩展级关闭 MatMulIntegerToFloatFusion | .495512 | .520488 | 1 |
| 扩展级关闭 LayerNormFusionL2 | .495600 | .502840 | 2 |
| 扩展级组合关闭 16 个变换 | .495600 | .485722 | 1 |

只关闭 MatMulIntegerToFloatFusion 会改变 Arm64 的 E3-3 分数，但仍判停。只关闭 LayerNormFusionL2 后图中出现九个 SimplifiedLayerNormalization。组合关闭后 Arm64 的 E3-3 动作翻转，x64 仍未回到基础级。关闭优化列表不足以复原基础图，也没有定位一个能解释所有差异的变换。数值使用 Python 复算分类头，和上轮 Node 路径在末位可有细微差异。

## 固定算子输入

先将优化图中的代表节点输入导出。增加输出后逐题断言末层与原始优化图逐值一致。然后将同一份单节点图、常量和运行时输入发往 EPYC 7763 与 Arm64，固定单线程并关闭二次优化。核对图及九份输入的摘要。下表为首个对应类型节点的首个输出。误差列以原始采集图为参照，均为九题最大绝对误差。

| 优化级别 / 节点 | 跨平台摘要不一致 | x64 相对采集图 | Arm64 相对采集图 |
|---|---:|---:|---:|
| BASIC-DynamicQuantizeLinear | 0/9 | 0 | 0 |
| BASIC-MatMulInteger | 0/9 | 0 | 0 |
| BASIC-ReduceMean | 9/9 | 0 | 9.313e-10 |
| BASIC-Softmax | 9/9 | 1.192e-7 | 3.576e-7 |
| EXTENDED-DynamicQuantizeLinear | 0/9 | 0 | 0 |
| EXTENDED-DynamicQuantizeMatMul | 9/9 | 0 | 2.384e-7 |
| EXTENDED-FusedMatMul | 0/9 | 0 | 0 |
| EXTENDED-Gelu | 0/9 | 0 | 0 |
| EXTENDED-LayerNormalization | 9/9 | 0 | 9.537e-7 |
| EXTENDED-MatMulIntegerToFloat | 9/9 | 0 | 4.768e-7 |
| EXTENDED-Softmax | 9/9 | 2.384e-7 | 3.576e-7 |

MatMulInteger 与本次单独检查的 DynamicQuantizeLinear 首输出一致。ReduceMean、LayerNormalization、两个量化融合矩阵运算及 Softmax 在输入完全相同时仍有数值差异。Softmax 单节点在 x64 上也偏离采集图，单独回放与整图执行的差异需要保留。结果支持多个算子的执行路径具有平台差异，无法直接把微小差值等同于最终翻转原因。EPYC 7763 在本轮参与单算子回放，未取得它本轮的整图对照。未修改 0.5 阈值。

## 已部署表单

Chromium 在实际 Pages 入口录入旧九题和六个有效爻值。每题在点击前重置 V8 精确覆盖计数，在结果出现后读取。九次均出现结果、回显原文且调用 suggestUseGod 和 buildUseGodAnalysis 各一次。五道金标多问全部出盘，其中三道在上次 x64 参考模型已达到停止阈值。参考分数属于归档模型，网页内部没有提供可核对的“已判停”信号。测得的是产品未遵守多问停止契约，不能将内部故障具体归为判停后仍然选路。

产品契约状态为 **失败**。采集工作流成功仅表示浏览器操作和证据保存完成。现有版本在本轮保持原状。实际表单调用记录独立保留，后续接线必须重新验证。

[表单调用](outputs/product.json) · [变换 x64](outputs/kernel-ubuntu-24.04.json) · [变换 Arm64](outputs/kernel-ubuntu-24.04-arm.json) · [单算子 x64](outputs/isolated-x86_64.json) · [单算子 Arm64](outputs/isolated-aarch64.json) · [图变换实验](https://github.com/gali5742/GuiJia/actions/runs/49190997974) · [固定输入实验](https://github.com/gali5742/GuiJia/actions/runs/49191462136)
