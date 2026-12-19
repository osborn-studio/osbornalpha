export type Marker = ({kind:'ev';handle:string}|{kind:'calc';expr:string}) & {
  start:number; end:number; cleanPos:number;
};

export function parseMarkers(text:string) {
  const markers:Marker[]=[];
  let clean='', last=0, depth=0, start=0, nested=false;
  for(let i=0;i<text.length-1;i++){
    const pair=text.slice(i,i+2);
    if(pair==='{{'){
      if(depth===0){start=i;nested=false;}
      else nested=true;
      depth++;
      i++;
    }else if(pair==='}}'&&depth){
      depth--;
      const end=i+2;
      i++;
      if(depth||nested)continue;
      const match=/^(?:ev:([FMIL]\d+)|calc:([^{}\r\n]+))$/.exec(text.slice(start+2,end-2));
      if(!match)continue;
      clean+=text.slice(last,start);
      const position={start,end,cleanPos:clean.length};
      markers.push(match[1]?{...position,kind:'ev',handle:match[1]}:{...position,kind:'calc',expr:match[2].trim()});
      last=end;
    }
  }
  return {clean:clean+text.slice(last),markers};
}
