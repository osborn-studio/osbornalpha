import {createHandleRegistry,type EvidencePack} from '@/lib/copilot/evidence-pack';

type LiveTool='quote'|'kline'|'search'|'flows'|'holders'|'calendar';
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const list=(v:unknown)=>Array.isArray(v)?v.map(record):[];
const text=(v:unknown)=>typeof v==='string'?v:'';

export function livePack(tool:LiveTool,input:unknown,handles=createHandleRegistry()):EvidencePack{
  const data=record(input);
  const empty={tool,rows:[],omitted:0,note:'暂无可用的实时数据'};
  if(data.available===false||data.error||data.source==='none')return empty;
  const pack:EvidencePack={tool,rows:[],omitted:0};
  const live={source:text(data.source)||tool,fetched_at:new Date().toISOString()};
  function add(name:string,value:unknown,unit:string,date?:unknown){
    if(!(typeof value==='number'&&Number.isFinite(value))&&!text(value).trim())return;
    const label=[text(data.ticker),name].filter(Boolean).join(' · ');
    pack.rows.push(handles.assign('L',{label,value_text:String(value),unit,period:text(date)||null,ref:null,grade:null,live}));
  }
  switch(tool){
    case 'quote':{
      const currency=text(data.currency);
      add('最新价',data.price,currency,data.updated_at);
      add('涨跌幅',data.change_pct,'%',data.updated_at);
      add('市值',data.market_cap,currency,data.updated_at);
      add('成交量',data.volume,text(data.volume_unit),data.updated_at);
      add('市盈率',data.pe_ttm,'倍',data.updated_at);
      add('市净率',data.pb,'倍',data.updated_at);
      break;
    }
    case 'kline':{
      const bar=list(data.bars).at(-1);
      if(!bar)break;
      const date=typeof bar.time==='number'?new Date(bar.time*1000):null;
      const period=date&&Number.isFinite(date.getTime())?date.toISOString():text(bar.time);
      const currency=text(record(data.meta).currencyCode);
      for(const [key,name] of Object.entries({open:'开',high:'高',low:'低',close:'收'}))add(name,bar[key],currency,period);
      break;
    }
    case 'search':
      for(const r of list(data.results))add(text(r.n),r.t,'代码');
      break;
    case 'flows':{
      const north=record(data.northbound),limits=record(data.limits);
      if(north.available!==false){
        add('北向成交额',north.latest_amount_yi,'亿元',north.latest_date);
        add('北向近30日成交额',north.total_amount_30d_yi,'亿元',north.latest_date);
      }
      add('连续涨停',limits.current_streak,'天',limits.latest_date);
      add('近30日涨停',limits.last_30d_up_count,'次',limits.latest_date);
      break;
    }
    case 'holders':
      for(const key of ['top10_holders','top10_floatholders']){
        for(const h of list(data[key])){
          const name=text(h.holder_name)+(key==='top10_holders'?' 持股':' 流通持股');
          add(name,h.hold_ratio,'%',h.end_date);
          add(name,h.hold_amount,'股',h.end_date);
        }
      }
      break;
    case 'calendar':
      for(const e of list(data.events))add('距'+text(e.title),e.days_until,'天',e.date);
  }
  return pack.rows.length?pack:empty;
}
