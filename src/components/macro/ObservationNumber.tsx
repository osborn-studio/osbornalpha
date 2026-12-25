import {Calculation,EvidenceNumber} from '../research-ui/provenance/ResearchNumber';
import type {DerivedInput} from '../research-ui/provenance/types';
import type {IndicatorView} from './view-model';
import {formatValueText} from './macro-format';

function observation(v:IndicatorView,previous=false):DerivedInput {
 const row=previous?v.previous:undefined;
 const id=row?.observation_id??v.observationId;
 const asOf=row?.available_at??v.availableAt;
 return {handle:previous?'B':'A',label:(previous?'B':'A')+' · '+v.name+' · '+(row?.period_end??v.period),
  valueText:row?.value_text??v.valueText??'',unit:v.unitKey,
  ref:id&&asOf?{v:1,kind:'macro_observation',id,as_of:asOf}:undefined};
}

export function ObservationNumber({view,previous=false}:{view:IndicatorView;previous?:boolean}){
 if(view.muted||previous&&!view.previous)return <>—</>;
 const input=observation(view,previous);
 return <EvidenceNumber input={input}>{formatValueText(input.valueText)}{view.unit}</EvidenceNumber>;
}

export function ChangeNumber({view}:{view:IndicatorView}){
 if(!view.change||view.muted||!view.previous)return <>—</>;
 const expr=view.change.kind==='bp'?'(A − B) × 100':view.change.kind==='pct'?'(A / B − 1) × 100':'A − B';
 return <Calculation expr={expr} inputs={[observation(view),observation(view,true)]}>{view.change.arrow} {view.change.text}</Calculation>;
}
