# Generates the "levels 2 and 3" artboards for canvas section 7 (illustrative names and figures only).
import json,sys
HEAD='''<!doctype html>
<html lang="%(lang)s">
<head>
<meta charset="utf-8">
<title>%(title)s</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="/_blob/e7f107c10d4c61a3e863b6510f7fab5c">
<link rel="stylesheet" href="/_blob/64aacd73a73d78af6311172313e6f989">
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<style>
body{margin:0;background:#0a0a0b}
a{color:#a1a1aa}a:hover{color:#fafafa}
</style>
</helmet>
'''
TAIL='''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":%(w)d,"height":%(h)d}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
'''
Z=dict(lang='zh-CN',title='行业研究 申万 二级与三级',
 note='本画板只画相对已确认一级设计的改动：层级切换、上级筛选与上级列、分页、详情的层级路径与“下级行业”区、某层级尚无运行时的空状态。其余（运行条、热力图编码、来源抽屉、状态）沿用 Cn-List / Cn-Detail，不重画。',
 a='A · 列表 · 层级切换与上级筛选',level='层级',l1='一级',l2='二级',l3='三级',sector='一级行业',all='全部',metric='指标',m1='营收同比',m2='归母净利同比',m3='毛利率',m4='ROE',basis='口径',annual='年度',quarter='季度末',
 anote='层级、一级行业筛选、页码都是链接（查询参数 level / sector / page），可收藏。筛选只列一级行业：二级按直接上级筛，三级按所属一级筛。每页 50 个行业；换层级时回到第 1 页并清掉筛选。',
 scope='申万 2021 · 二级 · 134 个行业 · 年度',run='供应商运行',gen='第 1 代',act='激活',grid='个行业',years='个年度',absent='个行业供应商无返回',recon='重建口径',vend='供应商口径',
 b='B · 列表 · 二级（表格等价视图节选）',fact='事实',derived='本站推算',ind='行业',parent='上级行业',mem='成分',miss='缺失',nopr='无对比期',notrun='未在本次运行中',
 bnote='新增一列“上级行业”，链接到上级详情。行按行业代码排序，所以同一上级的行相邻。供应商对某个行业没有返回时，该行保留，所有格写“缺失 · 未在本次运行中”，不补数、不隐藏。',
 pager='第 1 / 3 页 · 1–50 / 134',prev='上一页',next='下一页',
 c='C · 详情 · 层级路径与标题（二级行业）',crumb0='行业研究',crumb1='申万 2021',sub2='申万 2021 二级行业 · 上级：',cons='成分',
 cnote='路径逐级可点：方案 → 一级 → 二级 → 三级。上下级关系取自公开的申万 2021 分类表，不是供应商返回的；运行里逐条存了上级代码，可随运行重放。',
 d='D · 详情 · 下级行业',child='下级行业',childen='Sub-industries',code='代码',open='打开',src='来源',
 dnote='一级详情列它的二级，二级详情列它的三级，三级详情没有这一区。成分数取自下一级自己的运行；点击数字打开来源抽屉。',
 d2='下一级尚无运行时',d2note='名称与链接照常列出（来自公开分类），成分数写“缺失 · 该层级尚未载入”。点进去是 E 的空状态，不是错误页。',notloaded='该层级尚未载入',
 e='E · 空状态 · 该层级没有激活的运行',etitle='该层级暂无数据',ebody='申万 2021 三级还没有激活的供应商运行。层级切换仍然可用；一级与二级不受影响。数字在首次完整运行激活后出现，不显示部分结果。',esic='改看 SIC · 美股',
 n1='行业 05',n2='行业 05-0',n3='行业 05-02-0')
E=dict(lang='en',title='Industry research Shenwan levels 2 and 3',
 note='This artboard draws only what changes against the confirmed level-1 design: the level switch, the sector filter and parent column, paging, the level path and the "Sub-industries" section on the detail page, and the empty state of a level with no run. Everything else (run bar, heatmap encoding, source drawer, states) is Cn-List / Cn-Detail unchanged.',
 a='A · List · level switch and sector filter',level='Level',l1='Level 1',l2='Level 2',l3='Level 3',sector='Sector',all='All',metric='Metric',m1='Revenue YoY',m2='Parent net profit YoY',m3='Gross margin',m4='ROE',basis='Basis',annual='Annual',quarter='Quarter-end',
 anote='Level, sector filter and page are links (query parameters level / sector / page) and can be bookmarked. The filter lists level-1 industries only: level 2 filters by direct parent, level 3 by its level-1 ancestor. 50 industries per page; changing level returns to page 1 and clears the filter.',
 scope='Shenwan 2021 · level 2 · 134 industries · annual',run='Vendor run',gen='Generation 1',act='Activated',grid='industries',years='fiscal years',absent='industries not returned by the vendor',recon='Reconstructed',vend='Vendor-reported',
 b='B · List · level 2 (table equivalent, excerpt)',fact='Fact',derived='Derived',ind='Industry',parent='Parent industry',mem='Members',miss='Missing',nopr='no prior period',notrun='not in this run',
 bnote='One new column, "Parent industry", linking to the parent page. Rows are sorted by industry code, so siblings sit together. When the vendor returned nothing for an industry the row stays and every cell reads "Missing · not in this run"; nothing is filled in or hidden.',
 pager='Page 1 / 3 · 1–50 of 134',prev='Previous',next='Next',
 c='C · Detail · level path and title (level-2 industry)',crumb0='Industry research',crumb1='Shenwan 2021',sub2='Shenwan 2021 level-2 industry · parent: ',cons='Constituents',
 cnote='Each step of the path is a link: scheme → level 1 → level 2 → level 3. Parent links come from the public Shenwan 2021 classification, not from the vendor; each run stores the parent code per industry, so it replays with the run.',
 d='D · Detail · sub-industries',child='Sub-industries',childen='',code='Code',open='Open',src='Source',
 dnote='A level-1 page lists its level-2 industries, a level-2 page its level-3 industries; a level-3 page has no such section. Member counts come from the child level\'s own run; a count opens the source drawer.',
 d2='When the child level has no run',d2note='Names and links are still listed (public classification); the member count reads "Missing · level not loaded yet". Following a link shows the empty state in E, not an error page.',notloaded='level not loaded yet',
 e='E · Empty state · no active run for this level',etitle='No data for this level yet',ebody='Shenwan 2021 level 3 has no active vendor run. The level switch still works; levels 1 and 2 are not affected. Figures appear once the first complete run is activated; partial results are never shown.',esic='Switch to SIC · US',
 n1='Industry 05',n2='Industry 05-0',n3='Industry 05-02-0')

def seg(label,opts,on):
    return '<label class="field">%s<span class="seg">%s</span></label>'%(label,''.join('<a href="#%s"%s>%s</a>'%(i,' class="on" aria-current="true"' if i==on else '',o) for i,o in enumerate(opts)))
def hc(cls,v): return '<td><a href="Cn-Drawer.dc.html" class="hc %s">%s</a></td>'%(cls,v)
def desktop(T,en):
    drawer='Cn-Drawer-en.dc.html' if en else 'Cn-Drawer.dc.html'
    det='Cn-Detail-en.dc.html' if en else 'Cn-Detail.dc.html'
    def missrow(reason): return ''.join('<td><a href="%s" class="hc na">%s<small>%s</small></a></td>'%('Cn-States.dc.html',T['miss'],reason) for _ in range(4))
    rows=''
    vals=[('p3','+18.9%'),('n2','−6.0%'),('p2','+11.3%'),('n1','−0.8%')]
    for i in range(1,5):
        name=T['n2']+str(i); code='8010%dx.SI'%i
        par='<a href="%s">%s</a>'%(det,T['n1'] if i<4 else T['n1'].replace('05','06'))
        if i==3: cells=missrow(T['notrun']); mem='<span class="st miss">%s</span>'%T['miss']
        else:
            cells='<td><a href="Cn-States.dc.html" class="hc na">%s<small>%s</small></a></td>'%(T['miss'],T['nopr'])+''.join(hc(c,v) for c,v in vals[i%4:]+vals[:i%4])[:0]+''.join(hc(*vals[(i+k)%4]) for k in range(3)); mem='<a href="%s" class="src">%d</a>'%(drawer,20+7*i)
        rows+='<tr><td><a href="%s" style="color:#fafafa"><span class="m fog">%s</span> %s</a></td><td>%s</td><td class="m r">%s</td>%s</tr>'%(det,code,name,par,mem,cells)
    def childrows(loaded):
        out=''
        for i in range(1,4):
            mem='<a href="%s" class="src">%d</a>'%(drawer,9+4*i) if loaded else '<span class="st miss">%s · %s</span>'%(T['miss'],T['notloaded'])
            out+='<tr><td class="m">8502%dx.SI</td><td><a href="%s" style="color:#fafafa">%s%d</a></td><td class="r">%s</td><td><a href="%s" class="btn">%s</a></td></tr>'%(i,det,T['n3'],i,mem,det,T['open'])
        return out
    childtable=lambda loaded:'<div class="tw"><table class="t"><thead><tr><th style="width:140px">%s</th><th>%s</th><th class="r" style="width:260px">%s</th><th style="width:90px"></th></tr></thead><tbody>%s</tbody></table></div>'%(T['code'],T['ind'],T['mem'],childrows(loaded))
    body='''<div class="oa" style="min-height:100vh;display:flex;flex-direction:column">
<main class="wrap">
<div class="adm" role="note"><span>%(note)s</span></div>

<span class="cap">%(a)s</span>
<div class="card" style="flex-direction:row;flex-wrap:wrap;align-items:center;padding:10px 14px">
<span class="cap">%(run)s</span><span class="m">[run_id]</span><span class="chip">%(gen)s</span><span class="chip">%(act)s <span class="m">2026-12-08T02:10:00+08:00</span></span><span class="chip"><span class="m">133</span> %(grid)s · <span class="m">10</span> %(years)s</span><span class="chip warn"><span class="dot w"></span><span class="m">1</span> %(absent)s</span><span class="st recon">%(recon)s</span><span class="org"><i></i>%(vend)s</span>
<span class="sub" style="flex-basis:100%%">%(scope)s</span>
</div>
<div class="row">
'''%T+seg(T['level'],[T['l1'],T['l2'],T['l3']],1)+seg(T['sector'],[T['all'],T['n1'],T['n1'].replace('05','06'),'…'],0)+seg(T['metric'],[T['m1'],T['m2'],T['m3'],T['m4']],0)+seg(T['basis'],[T['annual'],T['quarter']],0)+'''
<span class="tiny" style="flex-basis:100%%">%(anote)s</span>
</div>

<span class="cap">%(b)s</span>
<section class="card" aria-labelledby="lv-b">
<div class="row"><h2 id="lv-b" class="h2">%(m1)s · %(annual)s</h2><span class="tag fact">%(fact)s</span><span class="org"><i></i>%(vend)s</span><span class="chip">%(derived)s · <span class="m">yoy/1</span></span></div>
<div class="tw"><table class="t" style="table-layout:fixed">
<thead><tr><th style="width:230px">%(ind)s</th><th style="width:150px">%(parent)s</th><th style="width:70px" class="r">%(mem)s</th><th class="r">FY2022</th><th class="r">FY2023</th><th class="r">FY2024</th><th class="r">FY2025</th></tr></thead>
<tbody>'''%T+rows+'''</tbody></table></div>
<div class="row"><span class="tiny">%(pager)s</span><span class="sp"></span><span class="btn" aria-disabled="true" style="opacity:.5">%(prev)s</span><a href="#page-2" class="btn">%(next)s</a></div>
<span class="tiny">%(bnote)s</span>
</section>

<span class="cap">%(c)s</span>
<div class="ph">
<div class="col" style="gap:2px">
<span class="tiny"><a href="Cn-List.dc.html">%(crumb0)s</a> / <a href="Cn-List.dc.html">%(crumb1)s</a> / <a href="Cn-Detail.dc.html">%(n1)s</a> <span class="fog">· %(l1)s</span> / %(n2)s2 <span class="fog">· %(l2)s</span></span>
<h1 class="h1"><span class="m fog" style="font-size:16px">80102x.SI</span> %(n2)s2</h1>
<span class="sub">%(sub2)s<a href="Cn-Detail.dc.html">%(n1)s</a></span>
</div>
<span class="sp"></span><span class="st recon">%(recon)s</span><span class="tag fact">%(fact)s</span>
<div class="row" style="flex-basis:100%%"><a href="Cn-Constituents.dc.html" class="btn">%(cons)s <span class="m">34</span></a></div>
</div>
<span class="tiny">%(cnote)s</span>

<span class="cap">%(d)s</span>
<section class="card" aria-labelledby="lv-d">
<div class="row"><h2 id="lv-d" class="h2">%(child)s <span class="en">%(childen)s</span></h2><span class="chip">%(l3)s · <span class="m">3</span></span><span class="tag fact">%(fact)s</span><span class="org"><i></i>%(vend)s</span><span class="sp"></span><a href="Cn-List.dc.html" class="btn">%(l3)s · %(n1)s →</a></div>
'''%T+childtable(True)+'''<span class="tiny">%(dnote)s</span>
</section>
<section class="card" aria-labelledby="lv-d2">
<div class="row"><h2 id="lv-d2" class="h2">%(child)s</h2><span class="chip">%(l3)s · <span class="m">3</span></span><span class="st miss">%(d2)s</span></div>
'''%T+childtable(False)+'''<span class="tiny">%(d2note)s</span>
</section>

<span class="cap">%(e)s</span>
<div class="row">'''%T+seg(T['level'],[T['l1'],T['l2'],T['l3']],2)+'''</div>
<section class="card" role="status">
<div class="row"><h2 class="h2">%(etitle)s</h2><span class="st miss">%(miss)s</span></div>
<span class="sub">%(ebody)s</span>
<div class="row"><a href="IndustrySic.dc.html" class="btn">%(esic)s</a></div>
</section>
</main>
</div>
'''%T
    return body
def phone(T):
    return '''<div class="oa" style="width:390px;min-height:%%dpx;display:flex;flex-direction:column">
<main class="mbody" style="flex:1">
<span class="cap">%(a)s</span>
<div class="row" style="gap:6px"><span class="seg"><a href="#l1" style="min-height:44px">%(l1)s</a><a href="#l2" class="on" aria-current="true" style="min-height:44px">%(l2)s</a><a href="#l3" style="min-height:44px">%(l3)s</a></span></div>
<label class="field" style="width:100%%">%(sector)s<select class="inp" style="min-height:44px;width:100%%"><option>%(all)s</option><option>%(n1)s</option></select></label>
<span class="tiny">%(pager)s</span>
<section class="card" style="padding:10px;gap:0">
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa">%(n2)s1</a><span class="sp"></span><a href="M-Cn-Drawer.dc.html" class="src">+18.9%%</a></span><span class="tiny">%(parent)s · <a href="M-Cn-Detail.dc.html">%(n1)s</a> · <span class="m">80101x.SI</span></span></div>
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa">%(n2)s2</a><span class="sp"></span><a href="M-Cn-Drawer.dc.html" class="src">−6.0%%</a></span><span class="tiny">%(parent)s · <a href="M-Cn-Detail.dc.html">%(n1)s</a> · <span class="m">80102x.SI</span></span></div>
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa">%(n2)s3</a><span class="sp"></span><span class="st miss">%(miss)s · %(notrun)s</span></span><span class="tiny">%(parent)s · <a href="M-Cn-Detail.dc.html">%(n1)s</a> · <span class="m">80103x.SI</span></span></div>
</section>
<div class="row"><span class="btn" aria-disabled="true" style="min-height:44px;flex:1;opacity:.5">%(prev)s</span><a href="#p2" class="btn" style="min-height:44px;flex:1">%(next)s</a></div>

<span class="cap">%(c)s</span>
<div class="col" style="gap:4px"><span class="tiny"><a href="M-Cn-List.dc.html">%(crumb0)s</a> / <a href="M-Cn-Detail.dc.html">%(n1)s</a> / %(l2)s</span>
<h1 class="h1">%(n2)s2</h1><span class="m tiny">80102x.SI</span></div>

<span class="cap">%(d)s</span>
<section class="card" style="padding:10px;gap:0"><span class="row"><span class="h2">%(child)s</span><span class="chip">%(l3)s · <span class="m">3</span></span></span>
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa;min-height:44px;display:flex;align-items:center">%(n3)s1</a><span class="sp"></span><span class="tiny">%(mem)s</span> <a href="M-Cn-Drawer.dc.html" class="src">13</a></span></div>
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa;min-height:44px;display:flex;align-items:center">%(n3)s2</a><span class="sp"></span><span class="tiny">%(mem)s</span> <a href="M-Cn-Drawer.dc.html" class="src">17</a></span></div>
<div class="mcard"><span class="row"><a href="M-Cn-Detail.dc.html" style="color:#fafafa;min-height:44px;display:flex;align-items:center">%(n3)s3</a><span class="sp"></span><span class="st miss">%(miss)s · %(notloaded)s</span></span></div>
</section>

<span class="cap">%(e)s</span>
<section class="card" role="status" style="padding:10px"><span class="h2">%(etitle)s</span><span class="sub">%(ebody)s</span><a href="M-Industry.dc.html" class="btn" style="min-height:44px">%(esic)s</a></section>
</main>
</div>
'''%T
H={'Cn-Levels.dc.html':1560,'Cn-Levels-en.dc.html':1600,'M-Cn-Levels.dc.html':1500,'M-Cn-Levels-en.dc.html':1560}
for name,T,kind in [('Cn-Levels.dc.html',Z,'d'),('Cn-Levels-en.dc.html',E,'d'),('M-Cn-Levels.dc.html',Z,'m'),('M-Cn-Levels-en.dc.html',E,'m')]:
    w=1440 if kind=='d' else 390
    body=desktop(T,T is E) if kind=='d' else phone(T).replace('%dpx','%dpx'%H[name])
    open('project/'+name,'w').write(HEAD%T+body+TAIL%dict(w=w,h=H[name]))
print('ok')
