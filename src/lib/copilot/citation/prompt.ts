export const CONTRACT='copilot-citation/1';
export const citationsEnabled=()=>process.env.COPILOT_CITATIONS_ENABLED==='1';
export function citationPrompt(locale:string){
  return '\n\n'+CONTRACT+'\n'+(locale==='en'
    ? 'Keep facts separate from judgments. Cite only numbered rows in this run’s tool results. Immediately follow every figure (including units and each range endpoint) with {{ev:F1}} or {{ev:L1}} for live data. For calculations use only row handles, arithmetic and numeric constants, e.g. 5%{{calc:(F1-F2)/F2*100}}. Omit unsupported figures. Leave essential estimates unmarked. Never print underlying references. Keep verdict JSON free of markers.'
    : '保留【事实】【判断】分段。只引用本次工具结果中有编号的行。每个数字（含单位、区间两端）后紧跟 {{ev:F1}}，实时行用 {{ev:L1}}。推算只用行编号、四则运算和数字常量，例如 5%{{calc:(F1-F2)/F2*100}}。没有编号的数字不要写，必要的估计值不加标记。不要输出编号对应的引用内容。结论 JSON 内不加标记。');
}
