#!/usr/bin/env python3
"""Generates the /track-record ("判断记录") artboards for the unified canvas, section 10.
usage: gen.py <outdir> [kit css href]
Values in square brackets are placeholders. No number on these artboards is real."""
import sys, os

OUT = sys.argv[1]
KIT = sys.argv[2] if len(sys.argv) > 2 else "/_blob/e7f107c10d4c61a3e863b6510f7fab5c"
FONTS = "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap"

# Status marks: neutral colours only. Red/green mean price up/down on this site, so they are never used here.
# Each status differs by fill, border style and glyph, not by hue.
SVG = dict(
 held='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6.5l2.6 2.6L10 3.5"/></svg>',
 not_held='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l6 6M9 3l-6 6"/></svg>',
 void='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M2.5 6h7"/></svg>',
 withdrawn='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 3.5H4.5a2.5 2.5 0 000 5H9M4 1.5l-2 2 2 2"/></svg>',
 pending='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="6" cy="6" r="4.3"/><path d="M6 3.6V6l1.6 1"/></svg>',
 overdue='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2v5M6 9.3v.4"/></svg>',
 abstained='<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="6" cy="6" r="4.3"/></svg>',
)
BASE = "display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 9px;border-radius:4px;font-size:12px;font-weight:500;white-space:nowrap;"
STYLE = dict(
 held=BASE + "background:#e4e4e7;color:#0a0a0b;border:1px solid #e4e4e7",
 not_held=BASE + "background:transparent;color:#fafafa;border:2px solid #e4e4e7;padding:0 8px",
 void=BASE + "background:transparent;color:#a1a1aa;border:1px dashed #71717a",
 withdrawn=BASE + "background:transparent;color:#a1a1aa;border:1px dashed #71717a;text-decoration:line-through",
 pending=BASE + "background:#18181b;color:#d4d4d8;border:1px solid #3f3f46",
 overdue=BASE + "background:transparent;color:#eab308;border:1px solid #ca8a04",
 abstained=BASE + "background:transparent;color:#a1a1aa;border:1px solid #3f3f46",
)
ZH = dict(held="成立", not_held="不成立", void="作废", withdrawn="已撤回", pending="待到期", overdue="逾期未判定", abstained="未作判断")
EN = dict(held="Held", not_held="Did not hold", void="Void", withdrawn="Withdrawn", pending="Not yet due", overdue="Overdue", abstained="No judgment")

def st(k, L=ZH): return f'<span style="{STYLE[k]}">{SVG[k]}{L[k]}</span>'

T = dict(
 zh=dict(lang="zh-CN", L=ZH, name="判断记录", crumb="OsbornAlpha 作出的宏观象限判断，逐条登记，到期逐条判定",
  nav=[("定价", "#pricing"), ("关于", "#about")], login="登录", reg="注册",
  what_h="这页记录什么",
  what=["<b>检验的是</b>：某地区某月的宏观象限，在三个月后数据修订完成时，用同一方法重算是否仍是同一个象限。",
        "<b>不检验的是</b>：未来会处于哪个象限；任何资产的涨跌。",
        "<b>怎么计</b>：一个“地区 + 月份”算一条。该月第一次登记的判断用于判定，之后每天的登记作为修订逐条列出。规则事先写定，不事后挑选。"],
  disc_h="请先读",
  disc=["本页记录的是宏观象限判断在数据修订后是否仍成立，不是对市场或任何资产的预测。",
        "列出全部已登记的判断，包括不成立、作废和撤回的。",
        "样本数量有限。已判定不足 20 条时不给比例。",
        "不构成投资建议；过往记录不代表未来表现。"],
  sum_h="汇总", f_region="地区", f_year="年份", all="全部", cn="中国", us="美国",
  total="条判断", decided="已判定",
  no_ratio="已判定不足 20 条，不给比例", no_ratio_sub="现在已判定 [n] 条。满 20 条后这里显示比例、误差区间和基准。",
  ratio="成立比例", ci="95% 区间", base="基准", base_sub="始终选最常见象限能达到的比例",
  cal="统计校准", cal_v="样本不足", cal_sub="独立样本 [n] / 门槛 100。统计校准按不重叠的三个月窗口取样，每地区每年约 4 个；本页按月份逐条记录，两者口径不同。",
  due_h="到期日历", due_sub="还没有判断到期。下面是每条判断的到期日。", due_cols=["到期日", "最迟判定日", "条数", "地区 · 月份"],
  list_h="逐条记录", cols=["地区", "月份", "判断", "状态", "首次登记（UTC）", "到期日", "改判", "方法"],
  expand="展开", rev_h="当月修订", rev_cols=["登记时间（UTC）", "判断", "状态"], rev_more="其余 [n] 条修订",
  tl_h="判定时间线", ev="查看依据", method="查看方法", cond="判定条件",
  cond_text="[地区] [月份] 当期象限为“[象限]”（同一分类函数在截止数据版本下对同一参考期重算）",
  q=["复苏", "过热", "滞胀", "衰退"], abst="未作判断 · 数据覆盖不足",
  ledger_h="存证", ledger_sub="每天把当日新增的判断和判定结果算成一条哈希摘要，前后相连，并自动提交到公开的 GitHub 分支。任何人可以用提交历史核对记录是否被改过。",
  l_rows=[("存证起始日", "[日期]"), ("最新摘要", "[日期] · sha256:[前 12 位]…"), ("GitHub 分支", "ledger-digests / digests.jsonl"), ("自行核对", "npx tsx scripts/judgments/verify-ledger.ts")],
  l_note="起始日之前登记的判断，只能证明自起始日起未被改动。",
  hidden_h="停止公开的方法", hidden="方法 [编号] 版本 [版本] 于 [日期] 停止公开，[n] 条记录不在本页显示；其哈希仍在存证中。",
  retro="回溯登记 [n] 条，不计入本页。", foot="不构成投资建议。过往记录不代表未来表现。",
  s_title="状态", s_empty_t="还没有登记任何判断", s_empty_b="方法发布第一条判断后，这里开始逐条列出。",
  s_err_t="暂时无法读取", s_err_b="记录读不到时不显示上一次的数字。请稍后再试。",
  s_off_t="功能未启用", s_off_b="地址返回站点的普通 404。", s_legend="七种状态",
  s_wd="撤回与重开", s_wd_b="管理员撤回一条判定时，必须写原因；时间线上保留原判定、撤回、重开和新判定四步，一步都不隐藏。",
  s_entry="入口", s_entry_b="宏观页判断卡和方法页各有一个链接“查看全部判断记录”。导航、首页、定价页不加，也不引用本页任何数字。",
  s_ratio="满 20 条后的汇总", by="按年份",
 ),
 en=dict(lang="en", L=EN, name="Judgment record", crumb="Every macro regime judgment OsbornAlpha registers, checked one by one when due",
  nav=[("Pricing", "#pricing"), ("About", "#about")], login="Log in", reg="Sign up",
  what_h="What this page records",
  what=["<b>Checked</b>: whether a region's regime for a given month is still the same regime three months later, when the same method is re-run on revised data.",
        "<b>Not checked</b>: which regime comes next; the direction of any asset.",
        "<b>How it is counted</b>: one region and month is one entry. The first judgment registered that month is the one checked; later daily registrations are listed as revisions. The rule is fixed in advance."],
  disc_h="Read first",
  disc=["This page records whether macro regime judgments still hold after data revisions. It is not a forecast of markets or of any asset.",
        "Every registered judgment is listed, including those that did not hold, were voided or were withdrawn.",
        "The sample is small. No ratio is shown below 20 decided entries.",
        "Not investment advice. Past records do not indicate future results."],
  sum_h="Summary", f_region="Region", f_year="Year", all="All", cn="China", us="United States",
  total="entries", decided="decided",
  no_ratio="Fewer than 20 decided entries: no ratio shown", no_ratio_sub="[n] decided so far. From 20 on, this shows the ratio, its interval and the baseline.",
  ratio="Share that held", ci="95% interval", base="Baseline", base_sub="what always picking the most common regime would reach",
  cal="Statistical calibration", cal_v="Insufficient sample", cal_sub="[n] independent samples / threshold 100. Calibration samples non-overlapping three-month windows, about 4 per region per year; this page lists one entry per month. The two counts differ by design.",
  due_h="Due dates", due_sub="No judgment is due yet. These are the due dates.", due_cols=["Due", "Decide by", "Entries", "Region · month"],
  list_h="All entries", cols=["Region", "Month", "Judgment", "Status", "First registered (UTC)", "Due", "Changes", "Method"],
  expand="Expand", rev_h="Revisions in the month", rev_cols=["Registered (UTC)", "Judgment", "Status"], rev_more="[n] more revisions",
  tl_h="Decision timeline", ev="Open evidence", method="Open method", cond="Condition",
  cond_text="[Region] [month] regime is “[regime]” (same classifier re-run for the same reference month on the cutoff vintage)",
  q=["Recovery", "Overheat", "Stagflation", "Recession"], abst="No judgment · coverage too low",
  ledger_h="Ledger proof", ledger_sub="Each day's new judgments and decisions are hashed into one digest chained to the previous day and committed automatically to a public GitHub branch. Anyone can check the records against that commit history.",
  l_rows=[("Proof starts", "[date]"), ("Latest digest", "[date] · sha256:[first 12]…"), ("GitHub branch", "ledger-digests / digests.jsonl"), ("Check it yourself", "npx tsx scripts/judgments/verify-ledger.ts")],
  l_note="For judgments registered before the start date, the proof only shows they are unchanged since that date.",
  hidden_h="Methods no longer public", hidden="Method [id] version [version] stopped being public on [date]; [n] entries are not shown here. Their hashes remain in the ledger.",
  retro="[n] retrospective registrations, not counted here.", foot="Not investment advice. Past records do not indicate future results.",
  s_title="States", s_empty_t="No judgment registered yet", s_empty_b="Entries appear here once a method registers its first judgment.",
  s_err_t="Cannot be read right now", s_err_b="When the record cannot be read, no earlier number is shown. Try again later.",
  s_off_t="Feature off", s_off_b="The address returns the ordinary site 404.", s_legend="Seven statuses",
  s_wd="Withdraw and reopen", s_wd_b="An administrator must give a reason to withdraw a decision. The timeline keeps all four steps: the original decision, the withdrawal, the reopening and the new decision.",
  s_entry="Entry points", s_entry_b="The macro judgment card and the methods page each link to “See the full judgment record”. Navigation, landing and pricing pages get no link with numbers and never quote this page.",
  s_ratio="Summary from 20 decided entries", by="By year",
 ),
)

def page(lang, title, body, w, h, fill=False):
    return f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="{KIT}">
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="{FONTS}">
<style>
body{{margin:0;background:#0a0a0b}}
a{{color:#a1a1aa}}a:hover{{color:#fafafa}}
</style>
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
'''

def header(t):
    nav = "".join(f'<a href="{h}">{n}</a>' for n, h in t["nav"])
    zh = t["lang"] != "en"
    return (f'<header class="top"><a href="#top" class="logo">Osborn<b>Alpha</b></a><span class="sp"></span>'
            f'<nav class="topnav" aria-label="public">{nav}</nav>'
            f'<div class="seg" role="group" aria-label="Language"><button type="button" class="{"on" if zh else ""}" aria-pressed="{"true" if zh else "false"}">中</button>'
            f'<button type="button" class="{"" if zh else "on"}" aria-pressed="{"false" if zh else "true"}">EN</button></div>'
            f'<a href="#login" class="btn">{t["login"]}</a></header>')

def intro(t, cols=True):
    what = "".join(f'<li style="margin:0 0 8px">{x}</li>' for x in t["what"])
    disc = "".join(f'<li style="margin:0 0 6px">{x}</li>' for x in t["disc"])
    grid = "display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px" if cols else "display:flex;flex-direction:column;gap:12px"
    return (f'<div class="col" style="gap:6px"><h1 style="margin:0;font-size:32px;line-height:1.2;font-weight:700">{t["name"]}</h1>'
            f'<span class="sub">{t["crumb"]}</span></div>'
            f'<div style="{grid}">'
            f'<section class="card"><h2 class="h2">{t["what_h"]}</h2><ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.55">{what}</ul></section>'
            f'<section class="note warn" aria-label="{t["disc_h"]}"><b>{t["disc_h"]}</b><ol style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.55">{disc}</ol></section>'
            f'</div>')

def counts(t, vals):
    cells = "".join(f'<div class="col" style="gap:6px;min-width:96px">{st(k, t["L"])}<span class="m" style="font-size:22px">{v}</span></div>' for k, v in vals)
    return f'<div class="row" style="flex-wrap:wrap;gap:20px;align-items:flex-start">{cells}</div>'

def filters(t):
    seg = lambda lab, opts: (f'<div class="row" style="gap:8px"><span class="cap">{lab}</span><div class="seg" role="group" aria-label="{lab}">'
                             + "".join(f'<button type="button" class="{"on" if i == 0 else ""}" aria-pressed="{"true" if i == 0 else "false"}">{o}</button>' for i, o in enumerate(opts)) + '</div></div>')
    return f'<div class="row" style="flex-wrap:wrap;gap:16px">{seg(t["f_region"], [t["all"], t["cn"], t["us"]])}{seg(t["f_year"], [t["all"], "2027", "2026"])}</div>'

ORDER = ["held", "not_held", "void", "withdrawn", "pending", "overdue", "abstained"]

def summary(t, early):
    vals = [(k, "0" if early and k in ("held", "not_held", "void", "withdrawn", "overdue") else "[n]") for k in ORDER]
    if early:
        ratio = (f'<div class="card in" style="gap:4px"><b>{t["no_ratio"]}</b><span class="tiny">{t["no_ratio_sub"]}</span></div>')
    else:
        ratio = (f'<div class="g3"><div class="card in"><span class="cap">{t["ratio"]}</span><span class="m" style="font-size:28px">[x]%</span><span class="tiny">[held] / [decided] {t["decided"]}</span></div>'
                 f'<div class="card in"><span class="cap">{t["ci"]}</span><span class="m" style="font-size:28px">[lo]% – [hi]%</span><span class="tiny">Wilson</span></div>'
                 f'<div class="card in"><span class="cap">{t["base"]}</span><span class="m" style="font-size:28px">[b]%</span><span class="tiny">{t["base_sub"]}</span></div></div>')
    return (f'<section class="card" style="gap:16px"><div class="row" style="flex-wrap:wrap"><h2 class="h2">{t["sum_h"]}</h2><span class="tiny">[n] {t["total"]}</span><span class="sp"></span>{filters(t)}</div>'
            f'{counts(t, vals)}{ratio}'
            f'<div class="row" style="flex-wrap:wrap;gap:8px;align-items:baseline"><span class="cap">{t["cal"]}</span><span class="chip">{t["cal_v"]}</span><span class="tiny" style="flex:1;min-width:260px">{t["cal_sub"]}</span></div></section>')

def due(t):
    rows = "".join(f'<tr><td><span class="m">{a}</span></td><td><span class="m">{b}</span></td><td><span class="m">{c}</span></td><td>{d}</td></tr>'
                   for a, b, c, d in [("2027-03-01", "2027-03-31", "2", f'{t["cn"]} 2026-11 · {t["us"]} 2026-11'), ("2027-04-01", "2027-05-01", "1", f'{t["us"]} 2026-12')])
    head = "".join(f"<th>{c}</th>" for c in t["due_cols"])
    return (f'<section class="card"><h2 class="h2">{t["due_h"]}</h2><span class="sub">{t["due_sub"]}</span>'
            f'<div class="tw" style="overflow-x:auto"><table class="t"><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div></section>')

def detail(t):
    revs = "".join(f'<tr><td><span class="m">{a}</span></td><td>{b}</td><td>{st(c, t["L"])}</td></tr>'
                   for a, b, c in [("[日期 时刻]", t["q"][1], "not_held"), ("[日期 时刻]", t["q"][1], "not_held"), ("[日期 时刻]", t["q"][2], "held"), ("[日期 时刻]", t["abst"], "abstained")])
    rhead = "".join(f"<th>{c}</th>" for c in t["rev_cols"])
    tl = "".join(f'<li style="margin:0 0 6px"><span class="m">{a}</span> · {b}</li>' for a, b in
                 [("[日期 时刻]", st("pending", t["L"])), ("[日期 时刻]", st("not_held", t["L"]) + ' <span class="dim">macro_regime_replay · [实际象限]</span>')])
    return (f'<div class="card in" style="gap:14px"><div class="col" style="gap:4px"><span class="cap">{t["cond"]}</span><span>{t["cond_text"]}</span></div>'
            f'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px">'
            f'<div class="col" style="gap:6px"><span class="cap">{t["rev_h"]}</span><div class="tw" style="overflow-x:auto"><table class="t"><thead><tr>{rhead}</tr></thead><tbody>{revs}</tbody></table></div><span class="tiny">{t["rev_more"]}</span></div>'
            f'<div class="col" style="gap:6px"><span class="cap">{t["tl_h"]}</span><ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.6">{tl}</ol>'
            f'<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" style="min-height:44px">{t["ev"]}</button><a href="#method" class="btn" style="min-height:44px">{t["method"]}</a></div></div>'
            f'</div></div>')

def table(t, early, open_row=True):
    if early:
        data = [(t["us"], "2026-12", t["q"][1], "pending", "2026-12-01", "2027-04-01", "0"), (t["cn"], "2026-12", "—", "abstained", "—", "—", "—"),
                (t["us"], "2026-11", "[象限]", "pending", "2026-11-07", "2027-03-01", "0"), (t["cn"], "2026-11", "[象限]", "pending", "2026-11-07", "2027-03-01", "0")]
    else:
        data = [(t["us"], "[月份]", t["q"][1], "pending", "[日期]", "[日期]", "0"), (t["cn"], "[月份]", t["q"][0], "held", "[日期]", "[日期]", "0"),
                (t["us"], "[月份]", t["q"][1], "not_held", "[日期]", "[日期]", "1"), (t["cn"], "[月份]", t["q"][2], "void", "[日期]", "[日期]", "0"),
                (t["us"], "[月份]", t["q"][3], "withdrawn", "[日期]", "[日期]", "0"), (t["cn"], "[月份]", "—", "abstained", "—", "—", "—"),
                (t["us"], "[月份]", t["q"][0], "overdue", "[日期]", "[日期]", "2"), (t["cn"], "[月份]", t["q"][0], "held", "[日期]", "[日期]", "0")]
    head = "".join(f"<th>{c}</th>" for c in t["cols"]) + "<th></th>"
    rows = ""
    for i, (r, m, q, s, reg, d, ch) in enumerate(data):
        is_open = open_row and ((early and i == 0) or (not early and i == 2))
        rows += (f'<tr><td>{r}</td><td><span class="m">{m}</span></td><td>{q}</td><td>{st(s, t["L"])}</td><td><span class="m">{reg}</span></td><td><span class="m">{d}</span></td>'
                 f'<td><span class="m">{ch}</span></td><td><span class="m">macro_regime@v2</span></td>'
                 f'<td><button type="button" class="btn" aria-expanded="{"true" if is_open else "false"}" style="min-height:32px">{t["expand"]}</button></td></tr>')
        if is_open and not early:
            rows += f'<tr><td colspan="9" style="padding:8px 0 16px">{detail(t)}</td></tr>'
    return (f'<section class="card"><div class="row"><h2 class="h2">{t["list_h"]}</h2><span class="sp"></span><span class="tiny">[n] {t["total"]}</span></div>'
            f'<div class="tw" style="overflow-x:auto"><table class="t"><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div></section>')

def ledger(t):
    rows = "".join(f'<tr><td><span class="dim">{a}</span></td><td><span class="m">{b}</span></td></tr>' for a, b in t["l_rows"])
    return (f'<section class="card"><h2 class="h2">{t["ledger_h"]}</h2><span class="sub">{t["ledger_sub"]}</span>'
            f'<table class="t"><tbody>{rows}</tbody></table><span class="tiny">{t["l_note"]}</span></section>')

def footer(t):
    return f'<footer class="wrap" style="max-width:1200px;margin:0 auto;padding-bottom:32px"><span class="disc">{t["foot"]}</span></footer>'

def desktop(t, early):
    extra = "" if early else (f'<section class="card hyp"><h2 class="h2">{t["hidden_h"]}</h2><span>{t["hidden"]}</span></section><span class="tiny">{t["retro"]}</span>')
    main = intro(t) + summary(t, early) + (due(t) if early else "") + table(t, early) + ledger(t) + extra
    return (f'<div class="oa" style="min-height:100vh;display:flex;flex-direction:column">{header(t)}'
            f'<main class="wrap" style="max-width:1200px;margin:0 auto;gap:24px;padding-top:40px;padding-bottom:40px">{main}</main>{footer(t)}</div>')

def mobile(t):
    L = t["L"]
    def unit(r, m, q, s, d, opened=False):
        more = detail(t) if opened else ""
        return (f'<div class="card" style="gap:8px"><div class="row"><b>{r} · <span class="m">{m}</span></b><span class="sp"></span>{st(s, L)}</div>'
                f'<div class="row" style="flex-wrap:wrap;gap:12px"><span>{q}</span><span class="tiny">{t["cols"][5]} <span class="m">{d}</span></span><span class="tiny">macro_regime@v2</span></div>'
                f'<button type="button" class="btn" aria-expanded="{"true" if opened else "false"}" style="min-height:44px;justify-content:center">{t["expand"]}</button>{more}</div>')
    vals = "".join(f'<div class="row" style="min-height:32px">{st(k, L)}<span class="sp"></span><span class="m">{"0" if k not in ("pending", "abstained") else "[n]"}</span></div>' for k in ORDER)
    units = unit(t["us"], "2026-12", t["q"][1], "pending", "2027-04-01", True) + unit(t["cn"], "2026-12", "—", "abstained", "—") + unit(t["us"], "2026-11", "[象限]", "pending", "2027-03-01") + unit(t["cn"], "2026-11", "[象限]", "pending", "2027-03-01")
    body = (intro(t, cols=False)
            + f'<section class="card" style="gap:10px"><h2 class="h2">{t["sum_h"]}</h2>{vals}<div class="card in" style="gap:4px"><b>{t["no_ratio"]}</b><span class="tiny">{t["no_ratio_sub"]}</span></div>'
              f'<div class="col" style="gap:4px"><div class="row"><span class="cap">{t["cal"]}</span><span class="chip">{t["cal_v"]}</span></div><span class="tiny">{t["cal_sub"]}</span></div></section>'
            + f'<section class="col" style="gap:10px"><h2 class="h1" style="font-size:19px">{t["list_h"]}</h2>{units}</section>'
            + ledger(t))
    return (f'<div class="oa" style="width:390px;min-height:3400px;display:flex;flex-direction:column">'
            f'<header class="mtop"><a href="#top" class="logo">Osborn<b>Alpha</b></a><span class="sp"></span><a href="#login" class="btn" style="min-height:44px">{t["login"]}</a></header>'
            f'<main style="padding:20px 16px;display:flex;flex-direction:column;gap:20px">{body}<span class="disc">{t["foot"]}</span></main></div>')

def states():
    def col(t):
        L = t["L"]
        legend = "".join(f'<div class="row" style="min-height:30px">{st(k, L)}</div>' for k in ORDER)
        tl = "".join(f'<li style="margin:0 0 6px"><span class="m">[日期 时刻]</span> · {x}</li>' for x in
                     [st("held", L), st("withdrawn", L) + ' <span class="dim">[原因] · admin</span>', st("pending", L) + ' <span class="dim">reopened</span>', st("not_held", L)])
        return (f'<div class="col" style="gap:12px;flex:1;min-width:0"><span class="cap">{t["s_title"]} · {t["lang"][:2].upper()}</span>'
                f'<section class="card"><h2 class="h2">{t["s_legend"]}</h2><div class="row" style="flex-wrap:wrap;gap:10px">{legend}</div></section>'
                f'<section class="card"><h2 class="h2">{t["s_ratio"]}</h2>{summary(t, False)}</section>'
                f'<section class="card"><h2 class="h2">{t["s_wd"]}</h2><span class="tiny">{t["s_wd_b"]}</span><ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.6">{tl}</ol></section>'
                f'<section class="card"><h2 class="h2">{t["s_empty_t"]}</h2><span class="tiny">{t["s_empty_b"]}</span></section>'
                f'<section class="card"><h2 class="h2">{t["s_err_t"]}</h2><div class="card in"><span class="st err">{t["s_err_t"]}</span><span class="tiny">{t["s_err_b"]}</span></div></section>'
                f'<section class="card"><h2 class="h2">{t["s_off_t"]}</h2><span class="tiny">{t["s_off_b"]}</span></section>'
                f'<section class="card"><h2 class="h2">{t["s_entry"]}</h2><span class="tiny">{t["s_entry_b"]}</span></section></div>')
    return f'<div class="oa" style="width:1920px;min-height:1900px;box-sizing:border-box;padding:24px;display:flex;gap:24px">{col(T["zh"])}{col(T["en"])}</div>'

BOARDS = {
 "Tr-Record-Early.dc.html": (page("zh-CN", "判断记录 上线初期", desktop(T["zh"], True), 1440, 2100), 1440, 2100, "判断记录 /track-record · 上线初期（尚无到期判断）", True),
 "Tr-Record.dc.html": (page("zh-CN", "判断记录 有判定结果", desktop(T["zh"], False), 1440, 2500), 1440, 2500, "判断记录 · 有判定结果后（含不成立、作废、撤回；展开一行）", True),
 "Tr-Record-en.dc.html": (page("en", "Judgment record", desktop(T["en"], False), 1440, 2500), 1440, 2500, "Judgment record · English", True),
 "Tr-States.dc.html": (page("zh-CN", "判断记录 状态", states(), 1920, 1900), 1920, 1900, "状态（中 / EN）：七种状态、满 20 条的汇总、撤回与重开、空、读取失败、未启用、入口", False),
 "M-Tr-Record.dc.html": (page("zh-CN", "判断记录 手机", mobile(T["zh"]), 390, 3400), 390, 3400, "手机 · 判断记录（上线初期）", False),
}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, (src, *_rest) in BOARDS.items():
        open(os.path.join(OUT, name), "w", encoding="utf-8").write(src)
    print("\n".join(BOARDS))
