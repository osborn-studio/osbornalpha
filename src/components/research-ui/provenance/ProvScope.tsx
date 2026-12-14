import type {ReactNode} from 'react';

export function ProvScope({scope,source,fetchedAt,children,className}:{
  scope:'ui'|'user'|'live';source?:string;fetchedAt?:string;children:ReactNode;className?:string;
}) {
  return <div className={className} data-prov-scope={scope}
    data-prov-source={scope==='live'?source:undefined}
    data-prov-fetched-at={scope==='live'?fetchedAt:undefined}>{children}</div>;
}
