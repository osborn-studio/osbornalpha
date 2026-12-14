import {mayServe,type ViewerLevel} from '../sources/audience';
import type {BookInput} from './book';

export type PriceSource={price_source:string|null};
function visible(row:object,viewer:ViewerLevel){
 const source=(row as Partial<PriceSource>).price_source;
 return viewer==='admin'||!!source&&mayServe(source,'kline_daily',viewer);
}

export function projectFill<T extends {fill_price:number|null}>(row:T,viewer:ViewerLevel){
 if(visible(row,viewer))return row;
 const {fill_price:_price,...rest}=row;
 return rest;
}

export function projectScore(row:BookInput['score'],viewer:ViewerLevel){
 if(!row||visible(row,viewer))return row;
 const {base_close:_base,last_close:_last,...rest}=row;
 return rest;
}

// Use the book's unpriced state before aggregation so it cannot reconstruct a fill.
export function bookInputs(rows:BookInput[],viewer:ViewerLevel):BookInput[]{
 return rows.map(({recommendation,score})=>({
  recommendation:visible(recommendation,viewer)?recommendation:{...recommendation,fill_price:null},
  score:!score||visible(score,viewer)?score:{...score,base_close:null,last_close:null},
 }));
}
