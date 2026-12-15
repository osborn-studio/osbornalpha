import type {ReactNode} from 'react';
import {useTranslations} from 'next-intl';

export function FileNotice({visible}:{visible:boolean}) {
 const t=useTranslations('research.drawer.grade');
 return visible?<p className="border-l-2 border-text-dim px-3 py-2 text-xs text-text-dim"><strong>{t('file')}</strong> · {t('note')}</p>:null;
}

// Existing controls own navigation to the filing or formula drawer.
export function FileValue({grade,children}:{grade?:'file';children:ReactNode}) {
 if(!grade)return children;
 return <span data-prov="file"><span className="border-b border-solid border-text-dim">{children}</span><FileBadge/></span>;
}
function FileBadge(){
 const t=useTranslations('research.provenance');
 return <span className="ml-1 rounded border px-1 font-sans text-[10px] text-text-dim">{t('tag.file')}</span>;
}
