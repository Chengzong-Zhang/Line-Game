# 价值可拟合性诊断准备：尚未运行

本次只完成隔离源码、固定选样计划与标准库检查，没有新模型、CUDA更新、搜索或棋力结果。最终棋力结论仍以RUN-CLOSEOUT-20261122为准：对固定父模型3–5，整体目标未达标。

## 已交付

- 固定训练/验证各32条自然终局、原SEARCH_KIND双目标真实行，保留原split与标签；覆盖23/18个game，价值输入无所选跨split重合。cohort canonical SHA `36cb10020186c8b71330a6d6bdeae9806c49f10233a80235c36ddb120651af01`，文件SHA `65a480402df6f95537ed3bc5408ddb916742561c71c822c90f33702533967df7`。
- 五个预先指定的诊断臂，固定父d0、batch16、每臂256步；检查学习率、表示可塑性、双头目标及价值权重。不导出产品候选。记录价值MSE、常数基线、策略目标熵和超出该熵的交叉熵；逐更新及恢复检查应冻结或无目标梯度的参数。
- 模型、Adam、CPU/CUDA/采样RNG的生产保存恢复路径和状态检查；新时段、来源、STOP/PAUSE在计算库导入前检查。尚未运行数值路径。
- 准备器只写无授权/等待数值恢复/等待监督恢复的阶段报告，不生成正式训练job。源码与协议准备不能称训练完成或棋力提升。

## 本次验证

在实际工作树根目录执行：

```powershell
& 'C:/Users/zcz/anaconda3/envs/rl310/python.exe' web/tools/verify_native_value_fit_study_v1.py
python web/tools/verify_native_value_study_cohort_v1.py
python working/tools/prepare-native-value-fit-study-20261123.py --self-test
```

结果：runner标准库8/8、cohort标准库8/8、准备器纯路径自检通过；未导入torch。无授权r2来源预检返回`CHECKED_NO_TORCH`、`window_active=false`、`numerical_and_recovery_tests=NOT_RUN`。本地r2配置文件SHA `b41f5ff7f718ea04228d59fa6caa814b966e15e6b1ca586fbff6bd8f4b4e830a`；其sourceSha256保存实际源文件绑定。旧r1未覆盖。

```powershell
& 'C:/Users/zcz/anaconda3/envs/rl310/python.exe' web/tools/run_native_value_fit_study_v1.py --config 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/value-study-unarmed-20261123-r2/run/config.json' --config-sha256 b41f5ff7f718ea04228d59fa6caa814b966e15e6b1ca586fbff6bd8f4b4e830a --check
```

Terra子agent分别负责准备器实现和只读独立审查。独立审查复跑时runner为7项；随后主控新增收据绑定测试并复跑为8项。审查结论为“可作为未启动的诊断准备，不能称正式长跑ready”。

## 明确未完成

真实CPU/CUDA数值检查、真实生产worker中断/监督重启/完成臂跳过演练、五臂拟合、完整候选训练、新独立棋力对照、真人与手机验收均未完成。当前runtime-check代码仅准备八步数值保存/恢复及合成生产计数臂边界；即使未来通过，也不替代真实进程重启。父进程环境标记不证明watchdog持续存活，正式使用前仍须完善生命周期并实测。因此准备器不会输出正式job。

旧十小时窗口已过。本次没有新增算力授权，不启动数值工作、不延长截止时间、不晋升或发布模型。原全部模式、真人胜率及手机离线十秒目标继续保留。
