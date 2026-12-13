// Dynamic public list shell (spec §9.1–9.2).
import {Suspense} from 'react';
import {notFound} from 'next/navigation';
import {readForeignPublicEnabled} from '@/lib/broker-research/public-flag';
import {ListClient} from './components/ListClient';
export const dynamic='force-dynamic';
export default async function ForeignResearchListPage(){
 if (!await readForeignPublicEnabled()) notFound();
 return <Suspense fallback={null}><ListClient/></Suspense>;
}
