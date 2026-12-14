# /track-record（判断记录）· Claude Design 画板

画布：https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg （第 10 节“判断记录”）。规格：`docs/superpowers/specs/2026-12-13-judgment-track-record-design.md`。

| 画板 | 内容 |
|---|---|
| `Tr-Record-Early.dc.html` | 桌面 1440，中文，上线初期：尚无到期判断，显示到期日历 |
| `Tr-Record.dc.html` | 桌面 1440，中文，有判定结果后：含不成立、作废、撤回，展开一行 |
| `Tr-Record-en.dc.html` | 桌面 1440，英文 |
| `Tr-States.dc.html` | 七种状态、满 20 条的汇总、撤回与重开、空、读取失败、未启用、入口（中 / EN） |
| `M-Tr-Record.dc.html` | 手机 390，中文 |

`gen.py <outdir> [kit css href]` 重新生成全部五张，中英文案都在脚本里。方括号里的值是占位，画板上没有任何真实数字。
状态标记只用中性色，以填充、边框样式和图形区分；红绿在本站表示涨跌，这里不用。
