# 父模型补充赛执行接线核验（2026-11-22）

状态：已准备，未启动，未登记登录恢复。原终评 A 在核验时 9/16 完成、仍在运行，因此补充赛当前必须拒绝启动；`first-start.json` 不存在。原 32 局的结果不得用来决定是否启动补充赛。

冻结补充计划 SHA-256 `7d9d576134f81468f4f2fe5baf18ab8d45a767562541b14c8105b47d3d5046c2`、执行绑定 `1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac`、A job `bdff123c8ccdf911c971142408a1f5587caa218fc488ca4f617651d55ece20b7`、B job `cef8b7f2a7294fc73b54c4ed0cd4a717f2496f882bd292dc7fd961dd925ab03e`。原计划和两配置字节不变。checked runner SHA-256 `d554023c82b2071dcb97efab640ebac3c9954100437da54e5d020d59be5c8c53`，准备器 `80229fdd1b983964894a0e6d74646de58650bc3dc36364a1bd46b409158451f8`，登录恢复 guard `c6c0393357699fae1fe4551761624be3d04ae66a90ab5b9bd79b682ccace9ec3`。

- checked runner 对原终评执行只读独立规则审计，要求两批均干净完成、32 个结果均存在；首个 worker 严格在 23:20 前独占创建封印首启收据，绑定执行计划及终评证据。超过该时间只能凭该收据恢复；绝对截止 00:30。B 须验证 A 的四个结果和正常退出，所有结果状态均可进入 B，胜负不影响门槛。
- 原终评完整、补充赛本身的 A/B 完成与启动后的恢复成功路径尚未在真实运行中发生，不能宣称端到端已实跑。V8 和 generic supervisor 负责单批持久单元、租约、限时和有界重试，人工串行启动两批；登录恢复 guard 独立检查，不使用会清理停止标记的 `--resume`。
- 门在启动和恢复时检查 master、loop、原终评及其两批、补充赛及其两批的 STOP/PAUSE；运行中的 generic supervisor 直接监听其**当前批次目录**的 STOP/PAUSE，不会自动监听其他祖先目录。因此暂停正在运行的补充赛时须在当前批次目录设置标记。

复核：

```powershell
node working/tools/check-PARENT-D0-SUPPLEMENT-20261122-readonly.mjs
node web/tools/verify-native-pv-arena-v8.mjs
powershell -NoProfile -File working/tools/resume-parent-d0-supplement-login-20261122.ps1 -SelfTest
```

实际输出分别为 4 项拒绝检查 PASS、`PASS_MOCK_TRANSPORT_AND_G5_RECOVERY`、21 项模拟条件/进程匹配 PASS。G5 使用假搜索，不运行真实模型；guard 自测不等于真实登录恢复。启动命令和时限见 `working/task/high-level-ai-20261117/PARENT-D0-SUPPLEMENT-20261122.md` 的补充接线更新。未启动、登记、训练或发布。

