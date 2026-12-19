export interface NumberSpan {
  text:string; start:number; end:number; value:number; scale:number; decimals:number; percent:boolean;
}
const scales:Record<string,number>={
  千:1e3,万:1e4,百万:1e6,亿:1e8,thousand:1e3,million:1e6,billion:1e9,k:1e3,m:1e6,b:1e9,bn:1e9,
};
export function unitScale(unit:string){
  const scale=unit.toLowerCase().match(/百万|千|万|亿|thousand|million|billion|\b(?:bn|[kmb])\b/)?.[0];
  return scale?scales[scale]:1;
}

// Mask rather than remove: offsets must continue to address UTF-16 positions in the clean answer.
const exemptions=[
  /```[\s\S]*?(?:```|$)/g,
  /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+\d+(?![\d.]|\.\d)|#{1,6}[ \t]+\d+\.(?!\d)|\d+[.)、](?!\d))/g,
  /第[ \t]*\d+|(?:SIC\s+\d{4}|10-[QK]|Q[1-4]|FY\s*\d{4})(?!\w)|10\s*年期/gi,
  /\d{4,6}\.(?:SH|SZ|HK)\b|[(（[]\d{4,6}[)）\]]/gi,
  /(?<![\d.,])(?:19|20)\d{2}(?:[-/]\d{1,2}(?:[-/]\d{1,2})?|\s*年(?:\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)?|\s*Q[1-4])?(?!\d|[.,]\d|\s*(?:%|％|万|亿|千|百万|美元|元|USD|million|billion))/gi,
];
const numeric=/(?:(?<!\d)[+＋−－-])?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[ \t]*(?:百万|万|亿|千|(?:thousand|million|billion|bn|[kmb])(?![a-z])))?(?:[ \t]*[%％])?|两位数|[一二三四五六七八九十两半]成(?:[一二三四五六七八九])?/gi;
export function findNumbers(clean:string):NumberSpan[]{
  const masked=exemptions.reduce((s,re)=>s.replace(re,m=>' '.repeat(m.length)),clean);
  return Array.from(masked.matchAll(numeric),m=>{
    const text=m[0],start=m.index!;
    const raw=text.match(/^[+＋−－-]?[\d,]+(?:\.\d+)?/)?.[0];
    return {text,start,end:start+text.length,value:raw?Number(raw.replaceAll(',','').replace(/[−－]/,'-').replace('＋','+')):NaN,
      scale:unitScale(text.slice(raw?.length??0)),decimals:raw?.split('.')[1]?.length??0,percent:/[%％]$/.test(text)};
  });
}
