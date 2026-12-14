import {unmeasured} from './types';

export function placeholderRuler(id:'provenance'|'calibration'){
 return unmeasured(id,{reason:'phase_2'});
}
