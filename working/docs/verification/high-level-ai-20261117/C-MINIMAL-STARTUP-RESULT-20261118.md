# C 监督启动的最小修复

监督器先创建运行目录，数据准备器再次独占创建同目录会报 EEXIST。现允许监督器已创建的目录，保留已有数据/检查点核对；重试自动使用监督器的 attempt 进入 resume。准备器只隔离自己的临时文件。C controller、C prepare/Python、旧 supervisor、worker-host 的互斥端口范围分别为 10000–14999、15000–19999、20000–39999、40000–59999。

实际执行的三项普通 Node 回归均 exit 0：

| 命令 | 用时 |
| --- | ---: |
| `node web/web前端/tests/verify-native-policy-value-data-v1.mjs` | 23.272 秒 |
| `node web/web前端/tests/verify-native-policy-value-controller-v1.mjs` | 5.495 秒 |
| `node web/web前端/tests/verify-native-policy-value-supervisor-v1.mjs` | 15.566 秒 |

最后一项使用真实旧 supervisor 与 Windows guardian。正常及一次 worker 实际自杀路径均两次启动、完成两个 record；中断路径记录一次异常退出，第一份已提交 record 的 SHA 和 mtime 不变。COMPLETE 在本 fixture 仅表示数据准备完成。

逐命令时间、源码 SHA 与输出见 `C-MINIMAL-STARTUP-RESULT-20261118.json`。初版测试曾因拒绝信息正则过窄失败，旧收据保留在 local，修正测试匹配后以最终源码执行本版。没有改 supervisor/guardian，没有运行 Python/Torch、训练或棋力对局。Python 仅更改相同端口公式并检查语法；此前十分钟合成恢复结果仍绑定此前源码，不据此扩张到新版本。

下一阶段重点为新 g11 终局数据、价值拟合、learned-value PUCT 和完整对局。用户要求避免过度防御；不再追加身份认证框架或为假想风险扩张验证范围。原八小时与追加十分钟计算窗口均已关闭，新生产计算另定具体时长。
