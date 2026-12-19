import {expect,it} from 'vitest';
import {parseMarkers} from './markers';

it('keeps UTF-16 offsets for adjacent evidence, calculation and live marks',()=>{
 const {clean,markers}=parseMarkers('🌱1{{ev:F1}}，2{{calc:F1*2}}.3{{ev:L1}}');
 expect(clean).toBe('🌱1，2.3');
 expect(markers.map(m=>m.cleanPos)).toEqual([3,5,7]);
 expect(markers[1]).toMatchObject({kind:'calc',expr:'F1*2'});
});
it.each(['{{ev:F1','{{calc:{{ev:F1}}}}','{{{ev:F1}}}','{{other:F1}}'])('preserves %s',text=>{
 expect(parseMarkers(text)).toEqual({clean:text,markers:[]});
});
