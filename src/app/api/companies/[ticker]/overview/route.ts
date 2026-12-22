// src/app/api/companies/[ticker]/overview/route.ts
import {companyRoute} from '@/lib/company/route';
import {OVERVIEW_PARAMS,overviewHandler} from '@/lib/company/handlers/overview';
export const dynamic='force-dynamic';
export const GET=companyRoute({tag:'companies/overview',mode:'public',params:OVERVIEW_PARAMS,handler:overviewHandler});
