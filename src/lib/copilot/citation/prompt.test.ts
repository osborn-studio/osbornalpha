import {expect,it} from 'vitest';
import {citationPrompt} from './prompt';
it('appends a versioned contract in both languages',()=>{
 expect([citationPrompt('zh'),citationPrompt('en')]).toMatchSnapshot();
});
