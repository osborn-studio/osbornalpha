import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextIntlClientProvider} from 'next-intl';
import {expect,it} from 'vitest';
import research from '../../../messages/zh/research.json';
import {FileValue,FileNotice} from './FileGrade';

it('shows the archive warning and badge only on file-grade numbers',()=>{
 const render=(grade?:'file')=>renderToStaticMarkup(h(NextIntlClientProvider,{locale:'zh',messages:{research},children:[
  h(FileNotice,{key:'note',visible:!!grade}),h(FileValue,{key:'value',grade,children:'123'})]}));
 expect(render()).toBe('123');
 expect(render('file')).toContain(research.drawer.grade.note);
 expect(render('file')).toContain('data-prov="file"');
 expect(render('file')).toContain('>文件<');
});
