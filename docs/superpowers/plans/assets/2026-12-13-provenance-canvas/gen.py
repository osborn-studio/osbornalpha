#!/usr/bin/env python3
"""Artboards for canvas section 11, "出处即产品" (provenance as product).

Usage: gen.py <outdir>    writes <outdir>/project/*.dc.html
Design asset only: nothing here is imported by the app. All values are illustrative.
Spec: docs/superpowers/specs/2026-12-10-provenance-as-product-design.md
"""
import pathlib
import sys

KIT = "/_blob/e7f107c10d4c61a3e863b6510f7fab5c"

# Additions to the research kit. Every state differs by text and shape, never by colour alone.
CSS = """
body{margin:0;background:#0a0a0b}
a{color:#a1a1aa}a:hover{color:#fafafa}
.pv{font-family:"Geist Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums;font-size:inherit;color:var(--tx);background:transparent;border:0;padding:0;cursor:pointer}
.pv.v{border-bottom:1px dotted rgba(202,138,4,.6)}
.pv.f{border-bottom:1px solid var(--dim)}
.pv.c{border-bottom:1px dotted rgba(202,138,4,.6)}
.pv.c::before{content:"=";color:var(--ac);margin-right:2px}
.pv.l{cursor:default}
.pv.n{color:var(--fog);cursor:default}
.pv.x{border-bottom:1px dotted #fb7185}
.pm{display:inline-flex;align-items:center;height:16px;padding:0 4px;margin-left:3px;border-radius:3px;border:1px solid var(--bd2);font-family:Geist,-apple-system,"PingFang SC",sans-serif;font-size:10px;color:var(--dim);white-space:nowrap;vertical-align:1px}
.pm.l{border-style:dotted;border-color:var(--dim)}
.pm.n{border-style:dashed;color:var(--fog)}
.pm.x{border-color:rgba(225,29,72,.45);color:#fb7185}
.hd{font-family:"Geist Mono",ui-monospace,monospace;font-size:10px;color:var(--ac);margin-left:2px;vertical-align:super;line-height:0}
.ans{font-size:14px;line-height:2;color:var(--tx);margin:0}
.pbar{display:flex;gap:2px;height:8px;width:100%}
.pbar i{display:block;border-radius:2px;min-width:6px}
.pbar .s{background:var(--ac)}
.pbar .c{background:rgba(202,138,4,.4)}
.pbar .l{box-shadow:inset 0 0 0 1px var(--dim)}
.pbar .n{border:1px dashed var(--fog)}
.pbar .x{box-shadow:inset 0 0 0 1px #fb7185}
.lg{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--dim);white-space:nowrap}
.lg i{display:inline-block;width:12px;height:8px;border-radius:2px}
.lg .s{background:var(--ac)}.lg .c{background:rgba(202,138,4,.4)}.lg .l{box-shadow:inset 0 0 0 1px var(--dim)}.lg .n{border:1px dashed var(--fog)}.lg .x{box-shadow:inset 0 0 0 1px #fb7185}
.ck{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:3px;border:1px solid var(--bda);color:var(--ac);font-size:10px;font-family:"Geist Mono",monospace}
.ck.no{border:1px dashed var(--fog);color:var(--fog)}
.oa details.fold>summary{min-height:44px;font-size:12px;color:var(--dim)}
"""

ON = ' class="on"'
CK = '<span class="ck">✓</span>'
CK_NO = '<span class="ck no">–</span>'
X = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"></path></svg>'


def page(title, w, h, body):
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="{KIT}">
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<style>{CSS}</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
"""


# number helpers ------------------------------------------------------------
def v(t, h=""):
    return f'<button type="button" class="pv v" aria-label="{t}，打开出处">{t}</button>' + (f'<span class="hd">{h}</span>' if h else "")


def f(t, h=""):
    return f'<button type="button" class="pv f" aria-label="{t}，文件级出处，打开">{t}</button><span class="pm">文件</span>' + (f'<span class="hd">{h}</span>' if h else "")


def c(t):
    return f'<button type="button" class="pv c" aria-label="{t}，推算，打开算式">{t}</button>'


def l(t, h=""):
    return f'<span class="pv l">{t}</span><span class="pm l">实时</span>' + (f'<span class="hd">{h}</span>' if h else "")


def n(t):
    return f'<span class="pv n">{t}</span><span class="pm n">无出处</span>'


def x(t, h=""):
    return f'<button type="button" class="pv x" aria-label="{t}，与出处不符，打开对照">{t}</button><span class="pm x">不符</span>' + (f'<span class="hd">{h}</span>' if h else "")


def top(on):
    items = [("研究", "#research"), ("助理", "Prov-Answer.dc.html"), ("自选", "Prov-Live.dc.html"), ("我的投资", "#pf"), ("设置", "#settings")]
    nav = "".join(f'<a href="{href}"{ON if name == on else ""}>{name}</a>' for name, href in items)
    return (f'<header class="top"><a href="#home" class="logo">Osborn<b>Alpha</b></a><nav class="topnav" aria-label="主导航 Main">{nav}</nav><span class="sp"></span>'
            '<label class="row" style="gap:6px"><span class="tiny">搜索</span><input class="inp" type="search" placeholder="股票 / 指标 / 行业" style="width:220px"></label>'
            '<div class="seg" role="group" aria-label="语言 Language"><button type="button" class="on" aria-pressed="true">中</button><button type="button" aria-pressed="false">EN</button></div></header>')


def summary(total, s, cc, ll, nn, xx=0):
    parts = [f'<i class="s" style="flex:{s}"></i>', f'<i class="c" style="flex:{cc}"></i>' if cc else "", f'<i class="l" style="flex:{ll}"></i>' if ll else "",
             f'<i class="n" style="flex:{nn}"></i>' if nn else "", f'<i class="x" style="flex:{xx}"></i>' if xx else ""]
    txt = f'本次回答 <span class="m">{total}</span> 个数字：<span class="lg"><i class="s"></i>有出处 <span class="m">{s}</span></span>'
    txt += f' · <span class="lg"><i class="c"></i>推算 <span class="m">{cc}</span></span>'
    txt += f' · <span class="lg"><i class="l"></i>实时 <span class="m">{ll}</span></span>'
    txt += f' · <span class="lg"><i class="n"></i>无出处 <span class="m">{nn}</span></span>'
    if xx:
        txt += f' · <span class="lg"><i class="x"></i>与出处不符 <span class="m">{xx}</span></span>'
    return (f'<div class="foot" role="status" style="flex-direction:column;align-items:stretch;gap:8px"><div class="row" style="gap:6px;font-size:12px;color:var(--tx)">{txt}</div>'
            f'<div class="pbar" aria-hidden="true">{"".join(parts)}</div></div>')


# 1 · legend ------------------------------------------------------------------
def legend():
    rows = [
        ("有出处 · 值级", "Sourced, value grade", v("128.4"), "value", "打开来源抽屉，七项齐全", "事实库（美股）、宏观观测、行业聚合"),
        ("有出处 · 文件级", "Sourced, file grade", f("96.2"), "file", "打开来源抽屉；缺“文件内定位”，抽屉顶部写固定一句", "A 股事实（开关打开后）"),
        ("推算", "Derived", c("7.6%"), "derived", "打开推算面板：算式 + 每个输入，输入各自可再打开", "助理回答里的比率、增速、差值；页面上的派生统计"),
        ("实时 · 未存档", "Live, not archived", l("52.31"), "live", "不可打开。悬停或点标记显示数据商名与读取时刻", "自选、组合、K 线、分析师评分；助理的行情工具"),
        ("无出处", "Unsourced", n("约 30%"), "none", "不可打开。只出现在助理回答里", "模型写了数字但没有挂引用，或引用无法解析"),
        ("与出处不符", "Mismatch", x("131.0"), "none", "打开对照：回答里写的值、出处里的值、单位", "助理挂了引用，但数值换算后对不上"),
    ]
    tr = "".join(
        f'<tr><td><b>{zh}</b> <span class="en">{en}</span></td><td style="font-size:15px">{sample}</td><td class="m">data-prov="{attr}"</td><td>{click}</td><td class="dim">{where}</td></tr>'
        for zh, en, sample, attr, click, where in rows)
    seven = [("发布机构", "谁发布的"), ("文件或接口地址", "哪个文件、哪次接口响应"), ("文件内定位", "页码、标签、行列；文件级缺这一项"), ("可得时间", "这个值最早什么时候能被看到"),
             ("取数时间", "我们什么时候取回的"), ("存档哈希", "存档原件的 SHA-256"), ("怎么算的", "变换、方法版本、代码版本")]
    sv = "".join(f'<tr><td class="m dim">{i + 1}</td><td><b>{a}</b></td><td class="dim">{b}</td><td>{CK}</td><td>{CK_NO if i == 2 else CK}</td></tr>' for i, (a, b) in enumerate(seven))
    body = f"""<div class="oa" style="width:1920px;min-height:1160px;padding:28px;display:flex;flex-direction:column;gap:20px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">命题 4 · 出处即产品 Provenance as product · 规格 2026-12-10</span>
<h1 class="h1">数字的状态词表 <span class="en">One vocabulary for every number</span></h1>
<span class="sub">全站任何数字只能是下面几种之一。区分靠文字和线型，不只靠颜色。本块是规则汇总，不是产品界面。</span></div></div>
<section class="card"><h2 class="h2">1 · 六种写法 <span class="en">Six renderings</span></h2>
<div class="tw"><table class="t"><thead><tr><th style="width:20%">状态</th><th style="width:14%">样子</th><th style="width:14%">页面标记</th><th style="width:30%">点开后</th><th>出现在哪里</th></tr></thead><tbody>{tr}
<tr><td><b>不展示</b> <span class="en">Withheld</span></td><td><span class="st held">受限</span></td><td class="m">—</td><td>只显示身份与原因，值不出服务器</td><td class="dim">许可或核对未完成的数据（沿用现有“受限”态）</td></tr>
</tbody></table></div>
<span class="tiny">“页面标记”是写在数字元素上的属性，覆盖率检查按它计数。没有标记的数字视为缺陷：研究链页面上必须为 0。</span></section>
<div style="display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start">
<section class="card"><h2 class="h2">2 · 值级出处的七项 <span class="en">Seven items</span></h2>
<table class="t"><thead><tr><th></th><th>项</th><th>含义</th><th>值级</th><th>文件级</th></tr></thead><tbody>{sv}</tbody></table>
<div class="note">文件级抽屉顶部固定一句：<b>来自数据商接口存档，未与原始公告逐值核对。</b></div></section>
<section class="card"><h2 class="h2">3 · 不算数字的 <span class="en">Not counted</span></h2>
<table class="t"><tbody>
<tr><td><b>界面自身的数</b></td><td class="dim">页码、条数、配额、排序序号。标记为界面范围，不进分母。</td></tr>
<tr><td><b>你输入的数</b></td><td class="dim">DCF 假设、持仓数量、成本价。写明“你输入的”，不进分母。</td></tr>
<tr><td><b>日期与期间</b></td><td class="dim">2026Q3、FY2025、日期。不进分母。</td></tr>
<tr><td><b>结论卡</b></td><td class="dim">整体标“判断”，卡内数字不进分母。</td></tr>
</tbody></table></section>
<section class="card"><h2 class="h2">4 · 规则 <span class="en">Rules</span></h2>
<table class="t"><tbody>
<tr><td class="dim">由谁判定</td><td>程序逐个核对，不靠模型自觉。</td></tr>
<tr><td class="dim">数值相等</td><td>先换算单位，再把出处值舍入到回答的小数位；没有其他容差。</td></tr>
<tr><td class="dim">缺失</td><td>保持缺失，永不写 0。</td></tr>
<tr><td class="dim">实时数据</td><td>能否对某类用户显示由“来源 → 受众”判定决定；本设计只规定显示时怎么标。</td></tr>
<tr><td class="dim">公开页承诺</td><td>达到门槛并经 owner 确认前，首页文案不改。</td></tr>
</tbody></table></section>
</div>
</div>"""
    return page("出处 状态词表", 1920, 1160, body)


# 2 · answer ------------------------------------------------------------------
ANSWER_P1 = (f'[公司 01] 2026 财年第三季度营收 {v("128.4 亿美元", "F1")}，上年同期 {v("119.3 亿美元", "F2")}，同比增长 {c("7.6%")}。'
             f'毛利率 {c("41.2%")}，由毛利 {v("52.9 亿美元", "F3")} 除以营收得出。')
ANSWER_P2 = (f'宏观上，美国失业率 {v("4.2%", "M1")}（2026-09），所在行业（SIC 7372）净利率中位数 {v("18.4%", "I1")}，'
             f'公司净利率 {c("21.5%")} 高于行业。')
ANSWER_P3 = (f'今日股价 {l("52.31 美元", "L1")}，对应市值 {l("1,204 亿美元", "L2")}。按我的估计，明年营收增速大约在 {n("8% 到 10%")} 之间。')


def sources_table(extra=""):
    return f"""<section class="card"><h2 class="h2">本次引用的出处 <span class="en">Sources cited</span></h2>
<div class="tw"><table class="t" style="min-width:560px"><thead><tr><th>编号</th><th>内容</th><th>期间</th><th>来源</th><th>级别</th></tr></thead><tbody>
<tr><td class="m" style="color:var(--ac)">F1</td><td>[公司 01] · 营收</td><td class="m">FY2026 Q3</td><td>SEC EDGAR · 10-Q</td><td><span class="chip"><span class="dot"></span>值级</span></td></tr>
<tr><td class="m" style="color:var(--ac)">F2</td><td>[公司 01] · 营收</td><td class="m">FY2025 Q3</td><td>SEC EDGAR · 10-Q</td><td><span class="chip"><span class="dot"></span>值级</span></td></tr>
<tr><td class="m" style="color:var(--ac)">F3</td><td>[公司 01] · 毛利</td><td class="m">FY2026 Q3</td><td>SEC EDGAR · 10-Q</td><td><span class="chip"><span class="dot"></span>值级</span></td></tr>
<tr><td class="m" style="color:var(--ac)">M1</td><td>美国失业率</td><td class="m">2026-09</td><td>BLS via FRED</td><td><span class="chip"><span class="dot"></span>值级</span></td></tr>
<tr><td class="m" style="color:var(--ac)">I1</td><td>SIC 7372 · 净利率中位数</td><td class="m">FY2025</td><td>本站行业聚合 · 运行 [run_id]</td><td><span class="chip"><span class="dot"></span>值级</span></td></tr>{extra}
<tr><td class="m dim">L1</td><td>[公司 01] · 最新价</td><td class="m">[读取时刻]</td><td>[数据商名] · 未存档</td><td><span class="pm l" style="margin:0">实时</span></td></tr>
<tr><td class="m dim">L2</td><td>[公司 01] · 市值</td><td class="m">[读取时刻]</td><td>[数据商名] · 未存档</td><td><span class="pm l" style="margin:0">实时</span></td></tr>
</tbody></table></div><span class="tiny">每行可点开同一个来源抽屉。实时行不能打开，只有数据商名和读取时刻。</span></section>"""


def answer():
    body = f"""<div class="oa" style="min-height:100vh;display:flex;flex-direction:column">{top("助理")}
<main class="wrap" style="max-width:1100px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">/copilot</span><h1 class="h1">助理 <span class="en">Assistant</span></h1><span class="sub">回答里的每个数字都标明来历。带点线的可以点开。</span></div><span class="sp"></span><span class="chip">今日已用 <span class="m">[n] / 20</span></span></div>
<section class="card in" style="gap:6px"><span class="cap">你的问题</span><span style="font-size:14px">[公司 01] 最近一个季度的经营情况怎么样？和行业比呢？</span><span class="tiny">方法：通用问答</span></section>
{summary(12, 5, 3, 2, 1)}
<section class="card" style="gap:14px"><div class="row"><h2 class="h2">回答 <span class="en">Answer</span></h2><span class="sp"></span><button type="button" class="btn" style="min-height:44px">复制（保留标注）</button></div>
<p class="ans">{ANSWER_P1}</p>
<p class="ans">{ANSWER_P2}</p>
<p class="ans">{ANSWER_P3}</p>
<div class="note"><b>1 个数字没有出处。</b>它来自模型自己的估计，没有可以打开的来源，请不要当作事实引用。</div>
</section>
<section class="card judg" style="gap:8px"><div class="row"><span class="tag judg">判断</span><h2 class="h2">结论 <span class="en">Verdict</span></h2></div>
<span style="font-size:13px">经营稳健，盈利能力高于行业中位。结论是模型的判断，不是事实；卡内数字不计入上面的统计。</span>
<div class="row"><button type="button" class="btn" style="min-height:44px">记入我的决策</button></div></section>
{sources_table()}
<section class="card" style="gap:0"><details class="fold"><summary><span class="car"></span>过程：调用了 4 个工具，用时 [n] 秒 <span class="en">Process</span></summary>
<div class="tw"><table class="t" style="min-width:560px"><thead><tr><th>顺序</th><th>工具</th><th>取回</th><th>状态</th></tr></thead><tbody>
<tr><td class="m">1</td><td class="m">financials</td><td>[公司 01] 披露事实 <span class="m">[n]</span> 行 → F1–F[n]</td><td><span class="chip"><span class="dot"></span>完成</span></td></tr>
<tr><td class="m">2</td><td class="m">macro_series</td><td>美国失业率 <span class="m">[n]</span> 期 → M1</td><td><span class="chip"><span class="dot"></span>完成</span></td></tr>
<tr><td class="m">3</td><td class="m">industry_metrics</td><td>SIC 7372 <span class="m">[n]</span> 格 → I1</td><td><span class="chip"><span class="dot"></span>完成</span></td></tr>
<tr><td class="m">4</td><td class="m">quote</td><td>最新价、市值 → L1、L2</td><td><span class="chip"><span class="dot o"></span>实时 · 未存档</span></td></tr>
</tbody></table></div></details></section>
<section class="card" style="gap:10px"><h2 class="h2">继续提问 <span class="en">Ask</span></h2>
<label class="col" style="gap:6px"><span class="tiny">问题</span><textarea class="inp" rows="3" style="width:100%;height:auto;padding:10px" placeholder="例如：把毛利率拆到近八个季度"></textarea></label>
<div class="row"><span class="sp"></span><button type="button" class="btn pri" style="min-height:44px">发送</button></div></section>
</main></div>"""
    return page("助理回答 带出处", 1440, 1620, body)


# 3 · answer states -------------------------------------------------------------
def answer_states():
    def card(title, en, inner):
        return f'<section class="card" style="gap:12px"><h2 class="h2">{title} <span class="en">{en}</span></h2>{inner}</section>'

    a = card("全部有出处", "All sourced", summary(8, 6, 2, 0, 0) + f'<p class="ans">营收 {v("128.4 亿美元", "F1")}，上年同期 {v("119.3 亿美元", "F2")}，同比 {c("7.6%")}。</p><span class="tiny">不出现任何提示条。</span>')
    b = card("含无出处", "With unsourced", summary(9, 5, 2, 0, 2) + f'<p class="ans">营收 {v("128.4 亿美元", "F1")}。管理层目标增速 {n("两位数")}，行业规模 {n("约 3,000 亿美元")}。</p><div class="note"><b>2 个数字没有出处。</b>它们没有可以打开的来源，请不要当作事实引用。</div>')
    cc = card("含与出处不符", "With mismatch", summary(7, 4, 2, 0, 0, 1) + f'<p class="ans">营收 {x("131.0 亿美元", "F1")}，同比 {c("7.6%")}。</p>'
              '<div class="note err"><b>1 个数字与出处不符。</b>回答写 <span class="m">131.0 亿美元</span>，出处 F1 为 <span class="m">128.4 亿美元</span>。以出处为准。</div>'
              '<span class="tiny">不替换回答里的字；并列写出两个值。引用编号不存在、算式无法计算也归入这一类，说明写具体原因。</span>')
    d = card("工具失败", "Tool failed", '<div class="note warn"><b>有 1 个工具没有取回数据：</b><span class="m">macro_series</span>。回答里不会出现宏观数字。</div>' + summary(4, 3, 1, 0, 0)
             + f'<p class="ans">营收 {v("128.4 亿美元", "F1")}，同比 {c("7.6%")}。宏观部分本次无法提供。</p><span class="tiny">失败不补数：缺失保持缺失。</span>')
    e = card("A 股 · 文件级", "CN, file grade", summary(6, 4, 2, 0, 0) + f'<p class="ans">[公司 02] 2026 年三季度营业收入 {f("96.2 亿元", "F1")}，上年同期 {f("88.7 亿元", "F2")}，同比 {c("8.5%")}。</p>'
             '<div class="note">本回答引用的 A 股数字为<b>文件级</b>：来自数据商接口存档，未与原始公告逐值核对。</div><span class="tiny">开关关闭时：财务工具对 A 股返回“受限”，回答里写“这家公司的披露事实暂不可引用”。</span>')
    g = card("没有数字", "No numbers", '<div class="foot" role="status">本次回答没有数字。</div><p class="ans">尽调提纲：一、业务构成；二、客户集中度；三、现金流质量。</p><span class="tiny">统计行仍然出现，写明没有数字，不留空。</span>')
    body = f"""<div class="oa" style="width:1920px;min-height:1160px;padding:28px;display:flex;flex-direction:column;gap:16px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">助理回答 · 状态 Answer states</span><h1 class="h1">六种情形</h1><span class="sub">每张卡是回答区域的一段，外壳同“助理回答”画板。</span></div></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start">{a}{b}{cc}{d}{e}{g}</div>
<div class="note">生成过程中：文字逐段出现时不带标注，统计行显示“正在核对数字…”；整段回答结束后一次性换成带标注的版本，统计行同时出现。核对失败（服务异常）时保留不带标注的回答，统计行写“本次未能核对数字来历”，不写任何计数。</div>
</div>"""
    return page("助理回答 状态", 1920, 1160, body)


# 4 · calc --------------------------------------------------------------------
def calc():
    panel = f"""<aside class="drw" aria-label="推算面板" style="border:1px solid var(--bd);border-radius:6px;width:520px">
<div style="padding:14px 16px" class="row"><div class="col" style="gap:2px;min-width:0"><span class="cap">推算 Derived</span>
<h2 class="h2" style="font-size:16px">同比增长 <span class="m">7.6%</span></h2><span class="tiny">由程序按算式重算得出，不是模型口算。</span></div><span class="sp"></span>
<button type="button" class="ibtn" aria-label="关闭面板">{X}</button></div>
<div class="sec"><span class="cap">1 · 算式 Formula</span><div class="card in m" style="font-size:14px">( F1 − F2 ) ÷ F2 × 100</div></div>
<div class="sec"><span class="cap">2 · 输入 Inputs</span><table class="t"><thead><tr><th>编号</th><th>内容</th><th class="r">值</th><th></th></tr></thead><tbody>
<tr><td class="m" style="color:var(--ac)">F1</td><td>营收 · FY2026 Q3</td><td class="m r">12,840 百万美元</td><td class="r"><button type="button" class="btn">打开出处</button></td></tr>
<tr><td class="m" style="color:var(--ac)">F2</td><td>营收 · FY2025 Q3</td><td class="m r">11,930 百万美元</td><td class="r"><button type="button" class="btn">打开出处</button></td></tr></tbody></table></div>
<div class="sec"><span class="cap">3 · 结果 Result</span><dl class="kv"><dt>重算结果</dt><dd class="m">7.6278…</dd><dt>回答里写的</dt><dd class="m">7.6%</dd><dt>核对</dt><dd><span class="chip"><span class="dot"></span>一致（舍入到 1 位小数）</span></dd></dl></div>
</aside>"""
    bad = f"""<aside class="drw" aria-label="推算面板 · 不一致" style="border:1px solid rgba(225,29,72,.45);border-radius:6px;width:520px">
<div style="padding:14px 16px" class="row"><div class="col" style="gap:2px;min-width:0"><span class="cap">推算 Derived</span>
<h2 class="h2" style="font-size:16px">毛利率 <span class="m">43.0%</span> <span class="pm x">不符</span></h2></div><span class="sp"></span><button type="button" class="ibtn" aria-label="关闭面板">{X}</button></div>
<div class="sec"><span class="cap">1 · 算式</span><div class="card in m" style="font-size:14px">F3 ÷ F1 × 100</div></div>
<div class="sec"><span class="cap">3 · 结果</span><dl class="kv"><dt>重算结果</dt><dd class="m">41.1993…</dd><dt>回答里写的</dt><dd class="m">43.0%</dd><dt>核对</dt><dd><span class="chip err">不一致</span></dd></dl>
<div class="note err">以重算结果为准。回答里的数字保留原样并标“不符”。</div></div>
<div class="sec"><span class="cap">其他失败写法</span><table class="t"><tbody><tr><td><span class="chip err">算式无法计算</span></td><td class="dim">算式里有除以零或不认识的符号</td></tr><tr><td><span class="chip err">输入不存在</span></td><td class="dim">引用了本次没有取回的编号</td></tr><tr><td><span class="chip warn">输入含实时数据</span></td><td class="dim">结果标“实时”，不标“推算”</td></tr></tbody></table></div>
</aside>"""
    body = f"""<div class="oa" style="width:1440px;min-height:820px;padding:28px;display:flex;flex-direction:column;gap:16px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">推算面板 Calc panel</span><h1 class="h1">推算的数字怎么打开</h1><span class="sub">与来源抽屉同一位置、同一宽度（桌面右侧 520px，手机全屏）。输入只能是本次回答取回的编号。</span></div></div>
<div class="row" style="align-items:flex-start;gap:24px">{panel}{bad}
<div class="col" style="flex:1;min-width:240px;gap:10px"><div class="note"><b>允许的运算</b><br>加、减、乘、除、括号、百分比换算。不支持函数。</div>
<div class="note"><b>单位</b><br>输入按出处里的单位参与计算；结果的单位由回答上下文给出，面板只核对数值。</div>
<div class="note"><b>页面上的派生统计</b><br>行业中位数、宏观变换等页面数字不走本面板，仍用来源抽屉的“变换”段。</div></div></div>
</div>"""
    return page("推算面板", 1440, 820, body)


# 5 · drawer grades -------------------------------------------------------------
def drawer(grade):
    is_v = grade == "v"
    head = ('<span class="row" style="gap:6px"><span class="tag fact">事实</span><span class="chip"><span class="dot"></span>值级 · 七项齐全</span></span>' if is_v
            else '<span class="row" style="gap:6px"><span class="tag fact">事实</span><span class="chip"><span class="dot o"></span>文件级 · 缺文件内定位</span></span>')
    banner = "" if is_v else '<div class="sec"><div class="note"><b>来自数据商接口存档，未与原始公告逐值核对。</b></div></div>'
    who = "[公司 01] · 营收" if is_v else "[公司 02] · 营业收入"
    val = "12,840 百万美元" if is_v else "9,620 百万元"
    src = ('<dt>发布机构</dt><dd>SEC EDGAR</dd><dt>文件</dt><dd>10-Q · <span class="m">[accession no.]</span></dd><dt>文件地址</dt><dd class="m" style="font-size:11px">https://www.sec.gov/Archives/edgar/data/[…]</dd><dt>文件内定位</dt><dd class="m">XBRL fact [id] · context [ref]</dd>'
           if is_v else
           '<dt>发布机构</dt><dd>[上市公司] · 定期报告</dd><dt>转发方 via</dt><dd>[数据商名] 接口</dd><dt>接口地址</dt><dd class="m" style="font-size:11px">[接口名] · 参数 [证券代码, 报告期]</dd><dt>文件内定位</dt><dd><span class="st miss">未核对到原始公告</span></dd>')
    lic = '<dt>状态</dt><dd>公有领域</dd><dt>署名</dt><dd>Source: SEC EDGAR</dd>' if is_v else '<dt>状态</dt><dd>[展示许可状态]</dd><dt>署名</dt><dd>数据来源：[数据商名]</dd>'
    return f"""<aside class="drw" aria-label="来源抽屉 · {'值级' if is_v else '文件级'}" style="border:1px solid var(--bd);border-radius:6px">
<div style="padding:14px 16px" class="row"><div class="col" style="gap:2px;min-width:0"><span class="cap">来源 Source · 披露事实 financial_fact</span>
<h2 class="h2" style="font-size:16px">{who} <span class="m">{val}</span> <span class="m dim" style="font-size:12px;font-weight:400">2026 Q3</span></h2>{head}</div><span class="sp"></span>
<button type="button" class="ibtn" aria-label="关闭抽屉">{X}</button></div>{banner}
<div class="sec"><span class="cap">1 · 身份 Identity</span><dl class="kv"><dt>对象</dt><dd>{who}</dd><dt>证据 id</dt><dd class="m">[fact_id]</dd><dt>截至 as_of</dt><dd class="m">[UTC 时刻]</dd></dl></div>
<div class="sec"><span class="cap">2 · 来源 Source</span><dl class="kv">{src}<dt>存档哈希</dt><dd class="m" style="font-size:11px">[64 位十六进制] <button type="button" class="btn" style="min-height:24px;padding:0 8px">复制</button></dd></dl></div>
<div class="sec"><span class="cap">3 · 时间 Times</span><dl class="kv"><dt>数据期</dt><dd class="m">2026 Q3</dd><dt>可得时间</dt><dd class="m">[UTC 时刻]</dd><dt>取数时间</dt><dd class="m">[UTC 时刻]</dd></dl></div>
<div class="sec"><span class="cap">4 · 怎么算的 Transform</span><dl class="kv"><dt>变换</dt><dd>原值</dd><dt>映射版本</dt><dd class="m">concept-map v[n]</dd><dt>代码版本</dt><dd class="m">[git sha]</dd></dl></div>
<div class="sec"><span class="cap">5 · 许可 Licence</span><dl class="kv">{lic}</dl></div>
<div class="sec"><span class="cap">6 · 链接 Links</span><div class="row"><a href="#company" class="btn">在公司页中查看</a><a href="#raw" class="btn">存档的原始响应</a></div></div>
</aside>"""


def drawer_grades():
    body = f"""<div class="oa" style="width:1920px;min-height:1260px;padding:28px;display:flex;flex-direction:column;gap:16px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">来源抽屉 · 两级 Drawer grades</span><h1 class="h1">值级与文件级</h1><span class="sub">沿用统一来源抽屉的六段顺序，只加一个级别标记；文件级多一条固定说明，“文件内定位”写明未核对，不留空。</span></div></div>
<div style="display:grid;grid-template-columns:520px 520px minmax(0,1fr);gap:24px;align-items:start">{drawer("v")}{drawer("f")}
<div class="col" style="gap:12px;min-width:0">
<section class="card"><h2 class="h2">七项落在哪一段 <span class="en">Where the seven items sit</span></h2>
<table class="t"><thead><tr><th>项</th><th>抽屉里的位置</th></tr></thead><tbody>
<tr><td>发布机构</td><td class="dim">2 · 来源</td></tr><tr><td>文件或接口地址</td><td class="dim">2 · 来源</td></tr><tr><td>文件内定位</td><td class="dim">2 · 来源（文件级写“未核对到原始公告”）</td></tr>
<tr><td>可得时间</td><td class="dim">3 · 时间</td></tr><tr><td>取数时间</td><td class="dim">3 · 时间（原“入库时间”改名）</td></tr><tr><td>存档哈希</td><td class="dim">2 · 来源</td></tr><tr><td>怎么算的</td><td class="dim">4 · 怎么算的（原“变换”改名）</td></tr></tbody></table></section>
<section class="card"><h2 class="h2">七项不齐时 <span class="en">Incomplete</span></h2>
<span class="sub">某条证据既不够值级、也不够文件级（例如缺存档哈希）：数字不带可打开的下划线，按“不展示”处理并进入缺陷清单；抽屉不会带着空栏打开。</span>
<div class="row"><span class="st held">受限</span><span class="tiny">原因：出处不完整 <span class="m">provenance_incomplete</span></span></div></section>
<section class="card"><h2 class="h2">其余五种证据 <span class="en">Other kinds</span></h2>
<span class="sub">宏观观测、行业聚合、文档引用、外资研报元数据、判断：抽屉内容不变，只在标题下加同一个级别标记。判断没有级别，继续用铜色“判断”标签。</span></section>
</div></div></div>"""
    return page("来源抽屉 两级", 1920, 1260, body)


# 6 · live --------------------------------------------------------------------
def live():
    badge = '<span class="chip"><span class="dot o"></span>实时 · 未存档 · [数据商名] · 读取于 <span class="m">[时:分:秒]</span></span>'
    rows = "".join(f'<tr><td><b>[公司 0{i}]</b> <span class="m dim">[代码]</span></td><td class="m r">{p}</td><td class="m r">{ch}</td><td class="m r">{mc}</td></tr>'
                   for i, p, ch, mc in [(1, "52.31", "+1.2%", "1,204 亿"), (2, "18.07", "−0.4%", "362 亿"), (3, "—", "—", "—")])
    body = f"""<div class="oa" style="min-height:100vh;display:flex;flex-direction:column">{top("自选")}
<main class="wrap">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">实时数据 Live data</span><h1 class="h1">实时 · 未存档的标法</h1><span class="sub">这类数字不逐个加标记：整块区域带一条说明，区域内的数字不带下划线、不可点开。</span></div></div>
<div class="note"><b>能否显示不由本设计决定。</b>行情类数据对某类用户能否展示，由“来源 → 受众”判定决定；判定为不可展示时，整块按“受限”处理。本设计只规定显示出来时怎么标。</div>
<div class="g2" style="align-items:start">
<section class="card"><div class="row"><h2 class="h2">自选 <span class="en">Watchlist</span></h2><span class="sp"></span>{badge}</div>
<div class="tw"><table class="t" style="min-width:420px"><thead><tr><th>名称</th><th class="r">最新价</th><th class="r">涨跌</th><th class="r">市值</th></tr></thead><tbody>{rows}</tbody></table></div>
<span class="tiny">取不到时写“—”，不写 0。区域标记写在容器上，覆盖率检查把区域内的数字都计为“实时”。</span></section>
<section class="card"><div class="row"><h2 class="h2">K 线 <span class="en">Chart</span></h2><span class="sp"></span>{badge}</div>
<div class="slot" style="height:180px;display:flex;align-items:center;justify-content:center">[K 线图区域]</div>
<div class="row"><span class="tiny">十字线读数</span><span class="m">开 51.80 · 高 52.60 · 低 51.42 · 收 52.31</span></div></section>
<section class="card"><div class="row"><h2 class="h2">我的投资 <span class="en">Portfolio</span></h2><span class="sp"></span>{badge}</div>
<div class="tw"><table class="t" style="min-width:420px"><thead><tr><th>持仓</th><th class="r">数量</th><th class="r">成本价</th><th class="r">现价</th><th class="r">浮动盈亏</th></tr></thead><tbody>
<tr><td><b>[公司 01]</b></td><td class="m r dim">100</td><td class="m r dim">48.00</td><td class="m r">52.31</td><td class="m r">+431.00</td></tr></tbody></table></div>
<span class="tiny">数量、成本价是你输入的（灰字），不计入统计。现价是实时；浮动盈亏由实时数据算出，同样归为实时。</span></section>
<section class="card"><h2 class="h2">区域受限时 <span class="en">When not permitted</span></h2>
<div class="row"><span class="st held">受限</span><span class="sub">这部分数据暂不对当前账户类型展示。</span></div>
<span class="tiny">整块替换，不留空表头，也不显示旧值。</span></section>
</div>
<section class="card"><h2 class="h2">公司页里实时与事实同屏 <span class="en">Mixed on one page</span></h2>
<div class="row" style="gap:24px"><span>最新价 {l("52.31")}</span><span>市值 {l("1,204 亿美元")}</span><span>营收（FY2026 Q3） {v("128.4 亿美元")}</span><span>净利率 {c("21.5%")}</span></div>
<span class="tiny">同屏混排时不能用区域说明，改为逐个标记：实时的带“实时”小标，事实的带点线。</span></section>
</main></div>"""
    return page("实时数据 标法", 1440, 1100, body)


# 7 · pages -------------------------------------------------------------------
def pages():
    kic = "".join(f'<div class="card in" style="gap:4px"><span class="tiny">{name}</span><span style="font-size:20px;font-weight:600">{v(val)}</span><span class="tiny"><span class="m">{per}</span> · 较上期 {c(d)}</span></div>'
                  for name, val, per, d in [("美国失业率", "4.2%", "2026-09", "−0.1"), ("核心 PCE 同比", "2.6%", "2026-09", "+0.1"), ("10 年期美债收益率", "4.05%", "2026-11-13", "−0.08"), ("制造业 PMI", "49.1", "2026-10", "+0.4")])
    body = f"""<div class="oa" style="width:1920px;min-height:1240px;padding:28px;display:flex;flex-direction:column;gap:16px">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">研究链页面补齐 Page gaps</span><h1 class="h1">今天裸着的数字，补齐之后</h1><span class="sub">只画有改动的局部。页面其余部分不变。</span></div></div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start">
<section class="card"><h2 class="h2">宏观 · 关键指标卡与变化卡 <span class="en">/macro</span></h2>
<div class="g4">{kic}</div>
<span class="tiny">主值打开该期观测的来源抽屉。“较上期”是推算：打开后列出本期与上期两条观测。相关性页签里的系数同样按推算处理。图表上的点：悬停读数带“打开出处”。</span></section>
<section class="card"><h2 class="h2">研究首页 · 摘要与计数 <span class="en">/intel</span></h2>
<div class="g3"><div class="card in" style="gap:4px"><span class="tiny">当前宏观阶段</span><span style="font-size:16px;font-weight:600">[阶段名] <span class="tag judg">判断</span></span><span class="tiny">增长分位 {v("62")} · 通胀分位 {v("41")}</span></div>
<div class="card in" style="gap:4px"><span class="tiny">行业</span><span style="font-size:16px;font-weight:600"><span class="m">[n]</span> 个行业有值</span><span class="tiny">界面计数，不带出处</span></div>
<div class="card in" style="gap:4px"><span class="tiny">公司</span><span style="font-size:16px;font-weight:600"><span class="m">[n]</span> 家已覆盖</span><span class="tiny">界面计数，不带出处</span></div></div>
<span class="tiny">摘要里的指标值打开宏观观测。条数、家数是界面自身的数，标为界面范围，不进分母。</span></section>
<section class="card"><h2 class="h2">方法页 · 校准统计 <span class="en">/intel/methods</span></h2>
<div class="tw"><table class="t"><thead><tr><th>方法</th><th class="r">已结算</th><th class="r">成立</th><th class="r">命中率</th></tr></thead><tbody>
<tr><td class="m">macro_regime@v2</td><td class="r">{v("24")}</td><td class="r">{v("15")}</td><td class="r">{c("62.5%")}</td></tr>
<tr><td class="m">[method@v]</td><td class="r"><span class="st miss">样本不足</span></td><td class="r">—</td><td class="r">—</td></tr></tbody></table></div>
<span class="tiny">计数打开判断清单（判断类证据）；命中率是推算，打开后列出两个计数。样本不足时不显示百分比。</span></section>
<section class="card"><h2 class="h2">DCF · 假设与结果 <span class="en">公司页 → DCF</span></h2>
<div class="g2"><div class="col"><span class="cap">输入</span><table class="t"><tbody>
<tr><td>最近十二个月自由现金流</td><td class="r">{v("38.6 亿美元")}</td></tr>
<tr><td>净负债</td><td class="r">{v("12.1 亿美元")}</td></tr>
<tr><td>折现率 <span class="tiny">你输入的</span></td><td class="m r dim">9.0%</td></tr>
<tr><td>永续增长率 <span class="tiny">你输入的</span></td><td class="m r dim">2.5%</td></tr></tbody></table></div>
<div class="col"><span class="cap">结果</span><table class="t"><tbody>
<tr><td>企业价值</td><td class="r">{c("612 亿美元")}</td></tr><tr><td>每股价值</td><td class="r">{c("47.20 美元")}</td></tr>
<tr><td>相对现价</td><td class="r">{l("−9.8%")}</td></tr></tbody></table></div></div>
<span class="tiny">披露事实照常可打开。你输入的假设写明“你输入的”，灰字，不进分母。结果是推算：面板里列出事实输入和你的假设。与现价的比较用到实时数据，归为实时。</span></section>
</div>
<section class="card"><h2 class="h2">公式抽屉与输入抽屉 <span class="en">FormulaDrawer / InputsDrawer</span></h2>
<div class="row" style="gap:24px"><span>输入值 {v("4.2%")}</span><span>阈值 <span class="m dim">5.0%</span> <span class="tiny">方法参数，随方法版本登记</span></span><span>中间量 {c("0.84")}</span></div>
<span class="tiny">抽屉里的输入值可继续打开各自的观测；阈值是方法参数，标为界面范围并指向方法版本；中间量按推算处理。</span></section>
</div>"""
    return page("页面补齐", 1920, 1240, body)


# 8 · CN ----------------------------------------------------------------------
def cn():
    rows = "".join(f'<tr><td>{name}</td><td class="r">{f(a)}</td><td class="r">{f(b)}</td><td class="r">{c(g)}</td></tr>'
                   for name, a, b, g in [("营业收入", "96.2 亿元", "88.7 亿元", "8.5%"), ("归母净利润", "11.4 亿元", "10.1 亿元", "12.9%"), ("经营活动现金流净额", "14.8 亿元", "9.6 亿元", "54.2%")])
    off = "".join(f'<tr><td>{name}</td><td class="r"><span class="st held">受限</span></td><td class="r"><span class="st held">受限</span></td><td class="r">—</td></tr>' for name in ["营业收入", "归母净利润"])
    body = f"""<div class="oa" style="min-height:100vh;display:flex;flex-direction:column">{top("研究")}
<main class="wrap">
<div class="ph"><div class="col" style="gap:2px"><span class="cap">/stock/[代码] · 披露事实</span><h1 class="h1">[公司 02] <span class="m dim" style="font-size:13px;font-weight:400">[6 位代码].SH</span></h1><span class="sub">A 股公司页以文件级展示披露事实。</span></div></div>
<div class="g2" style="align-items:start">
<section class="card"><div class="row"><h2 class="h2">开关打开 <span class="en">File grade on</span></h2><span class="sp"></span><span class="chip"><span class="dot o"></span>文件级</span></div>
<div class="note"><b>本页披露事实为文件级。</b>来自数据商接口存档，未与原始公告逐值核对。</div>
<div class="tw"><table class="t" style="min-width:460px"><thead><tr><th>科目</th><th class="r">2026 Q3</th><th class="r">2025 Q3</th><th class="r">同比</th></tr></thead><tbody>{rows}</tbody></table></div>
<span class="tiny">每个值带实线下划线和“文件”小标，可打开文件级抽屉。同比是推算。已逐值核对到公告的值自动升为值级（点线，无小标），两种可以同表出现。</span></section>
<section class="card"><div class="row"><h2 class="h2">开关关闭（默认） <span class="en">Off</span></h2><span class="sp"></span><span class="st held">受限</span></div>
<div class="tw"><table class="t" style="min-width:460px"><thead><tr><th>科目</th><th class="r">2026 Q3</th><th class="r">2025 Q3</th><th class="r">同比</th></tr></thead><tbody>{off}</tbody></table></div>
<span class="tiny">与今天一致：值不出服务器，原因写“引用核对未完成”。开关默认关闭；打开与否由 owner 在展示许可结论出来后决定。</span></section>
</div>
<section class="card"><h2 class="h2">同页其他区域 <span class="en">Rest of the page</span></h2>
<table class="t"><tbody><tr><td>行情、K 线</td><td class="dim">实时 · 未存档，按“实时数据”画板处理；能否显示服从“来源 → 受众”判定。</td></tr>
<tr><td>所属行业行</td><td class="dim">不变（中国行业仍为管理员预览）。</td></tr>
<tr><td>管理员</td><td class="dim">不受开关影响，仍看到全部值，带“内部预览”条。</td></tr></tbody></table></section>
</main></div>"""
    return page("A 股公司页 文件级", 1440, 1040, body)


# 9/10 · mobile -----------------------------------------------------------------
TABBAR = '<nav class="tabbar" aria-label="主导航"><a href="#research">研究</a><a href="M-Prov-Answer.dc.html" class="on">助理</a><a href="#watch">自选</a><a href="#pf">我的投资</a><a href="#more">更多</a></nav>'


def m_answer():
    body = f"""<div class="oa" style="width:390px;min-height:1760px;display:flex;flex-direction:column">
<header class="mtop"><a href="#top" class="logo">Osborn<b>Alpha</b></a><span class="sp"></span><span class="chip">今日 <span class="m">[n] / 20</span></span></header>
<main class="mbody" style="flex:1">
<section class="card in" style="gap:4px"><span class="cap">你的问题</span><span>[公司 01] 最近一个季度的经营情况怎么样？</span></section>
<div class="foot" role="status" style="flex-direction:column;align-items:stretch;gap:8px"><span style="color:var(--tx);font-size:12px">本次回答 <span class="m">12</span> 个数字</span>
<div class="pbar" aria-hidden="true"><i class="s" style="flex:5"></i><i class="c" style="flex:3"></i><i class="l" style="flex:2"></i><i class="n" style="flex:1"></i></div>
<div class="row" style="gap:6px 12px"><span class="lg"><i class="s"></i>有出处 <span class="m">5</span></span><span class="lg"><i class="c"></i>推算 <span class="m">3</span></span><span class="lg"><i class="l"></i>实时 <span class="m">2</span></span><span class="lg"><i class="n"></i>无出处 <span class="m">1</span></span></div></div>
<section class="card" style="gap:12px"><h2 class="h2">回答</h2>
<p class="ans">{ANSWER_P1}</p><p class="ans">{ANSWER_P3}</p>
<div class="note"><b>1 个数字没有出处。</b>请不要当作事实引用。</div></section>
<section class="card judg" style="gap:8px"><div class="row"><span class="tag judg">判断</span><h2 class="h2">结论</h2></div><span>经营稳健，盈利能力高于行业中位。</span><button type="button" class="btn" style="min-height:44px">记入我的决策</button></section>
<section class="card" style="gap:0"><h2 class="h2" style="padding-bottom:6px">本次引用的出处</h2>
<a href="M-Prov-Drawer.dc.html" class="mcard" style="display:flex;flex-direction:column;gap:2px;padding:10px 0;border-bottom:1px solid var(--bd);min-height:44px;color:var(--tx)"><span><span class="m" style="color:var(--ac)">F1</span> 营收 · FY2026 Q3</span><span class="tiny">SEC EDGAR · 10-Q · 值级</span></a>
<a href="M-Prov-Drawer.dc.html" class="mcard" style="display:flex;flex-direction:column;gap:2px;padding:10px 0;border-bottom:1px solid var(--bd);min-height:44px;color:var(--tx)"><span><span class="m" style="color:var(--ac)">F2</span> 营收 · FY2025 Q3</span><span class="tiny">SEC EDGAR · 10-Q · 值级</span></a>
<div style="display:flex;flex-direction:column;gap:2px;padding:10px 0;min-height:44px"><span><span class="m dim">L1</span> 最新价</span><span class="tiny">[数据商名] · 实时 · 未存档 · 不能打开</span></div></section>
<section class="card" style="gap:0"><details class="fold"><summary><span class="car"></span>过程：4 个工具</summary><span class="tiny">financials · macro_series · industry_metrics · quote</span></details></section>
<span class="tiny">正文里的数字是行内按钮，点按区域向上下各扩 12px；出处清单每行不低于 44px，作为手机上的主要入口。</span>
</main>{TABBAR}</div>"""
    return page("手机 助理回答", 390, 1760, body)


def m_drawer():
    body = f"""<div class="oa" style="width:390px;min-height:1120px;display:flex;flex-direction:column">
<header class="mtop"><button type="button" class="ibtn" aria-label="关闭来源抽屉">{X}</button><span class="h2">来源 <span class="en">Source</span></span><span class="sp"></span><span class="chip"><span class="dot o"></span>文件级</span></header>
<div style="flex:1">
<div style="padding:14px 16px" class="col"><span class="cap">披露事实 financial_fact</span><span style="font-size:17px;font-weight:600">[公司 02] · 营业收入 <span class="m">9,620 百万元</span></span><span class="m dim" style="font-size:12px">2026 Q3</span>
<div class="note"><b>来自数据商接口存档，未与原始公告逐值核对。</b></div></div>
<div class="drw" style="border:0">
<div class="sec"><span class="cap">2 · 来源</span><dl class="kv" style="grid-template-columns:96px minmax(0,1fr)"><dt>发布机构</dt><dd>[上市公司] · 定期报告</dd><dt>转发方</dt><dd>[数据商名] 接口</dd><dt>接口地址</dt><dd class="m">[接口名]</dd><dt>文件内定位</dt><dd><span class="st miss">未核对到原始公告</span></dd><dt>存档哈希</dt><dd class="m" style="font-size:11px">[64 位十六进制]</dd></dl></div>
<div class="sec"><span class="cap">3 · 时间</span><dl class="kv" style="grid-template-columns:96px minmax(0,1fr)"><dt>数据期</dt><dd class="m">2026 Q3</dd><dt>可得时间</dt><dd class="m">[UTC 时刻]</dd><dt>取数时间</dt><dd class="m">[UTC 时刻]</dd></dl></div>
<div class="sec"><span class="cap">4 · 怎么算的</span><dl class="kv" style="grid-template-columns:96px minmax(0,1fr)"><dt>变换</dt><dd>原值</dd><dt>映射版本</dt><dd class="m">concept-map v[n]</dd></dl></div>
<div class="sec"><span class="cap">5 · 许可</span><dl class="kv" style="grid-template-columns:96px minmax(0,1fr)"><dt>状态</dt><dd>[展示许可状态]</dd><dt>署名</dt><dd>数据来源：[数据商名]</dd></dl></div>
<details class="fold" style="padding:0 16px;border-top:1px solid var(--bd)"><summary><span class="car"></span>1 · 身份与证据 id</summary><dl class="kv" style="grid-template-columns:96px minmax(0,1fr);padding-bottom:12px"><dt>证据 id</dt><dd class="m">[fact_id]</dd><dt>截至</dt><dd class="m">[UTC 时刻]</dd></dl></details>
</div>
<div class="sec" style="padding:12px 16px;border-top:1px solid var(--bd)"><span class="cap">推算面板在手机上</span><span class="tiny">同样全屏：算式一行，输入逐条两行显示，每条一个“打开出处”按钮（44px）。</span></div>
</div>
<div class="row" style="padding:10px 14px;border-top:1px solid var(--bd);background:#141417"><a href="#company" class="btn pri" style="min-height:44px;flex:1">在公司页中查看</a><button type="button" class="btn" style="min-height:44px">复制哈希</button></div>
</div>"""
    return page("手机 来源抽屉 文件级", 390, 1120, body)


BOARDS = {
    "Prov-Legend": legend, "Prov-Answer": answer, "Prov-Answer-States": answer_states, "Prov-Calc": calc, "Prov-Drawer-Grades": drawer_grades,
    "Prov-Live": live, "Prov-Pages": pages, "Prov-CN": cn, "M-Prov-Answer": m_answer, "M-Prov-Drawer": m_drawer,
}

if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]) / "project"
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in BOARDS.items():
        (out / f"{name}.dc.html").write_text(fn(), encoding="utf-8")
        print(name)
