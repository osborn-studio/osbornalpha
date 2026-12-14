import {mayServe,type ViewerLevel} from '../sources/audience';
import type {AgentTool} from './tools';

export function toolsForViewer(tools:readonly AgentTool[],viewer:ViewerLevel){
 const allowed=new Map<string,AgentTool>();
 const dropped:string[]=[];
 for(const tool of tools){
  if(!tool.sources.length||tool.sources.some(s=>mayServe(s.source,s.domain,viewer)))allowed.set(tool.name,tool);
  else dropped.push(tool.name);
 }
 return {allowed,dropped};
}

export function availabilityLine(dropped:string[],locale:string){
 if(!dropped.length)return '';
 const names=dropped.join(', ');
 return locale==='en'
  ?`\nThese data types are not available in this product at present (${names}).`
  :`\n本产品目前暂不提供以下类型的数据（${names}）。`;
}
