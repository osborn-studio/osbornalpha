import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Exercise the real recipe gate and Python subprocess protocol without a sibling OStag checkout.
// This recipe covers only the documented commands used in the connector tests.
export function installOstagFixture(t) {
  const root = mkdtempSync(join(tmpdir(),'osborn-ostag-fixture-'));
  const projectKey = 'OSTAG_PROJECT_DIR', pythonKey = 'OSTAG_PYTHON';
  const previousProject = process.env[projectKey], previousPython = process.env[pythonKey];
  t.after(() => {
    for (const [key,value] of [[projectKey,previousProject],[pythonKey,previousPython]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root,{recursive:true,force:true});
  });
  const workflows = join(root,'ostag','workflows');
  mkdirSync(workflows,{recursive:true});
  writeFileSync(join(workflows,'osbornalpha.json'),JSON.stringify([
    {pattern:'(?:我想|申请)成为分析师[，,]署名(.+)',intent:'join',capture:'displayName'},
    {pattern:'查我的开通进度',intent:'membership'},
    {pattern:'待办',intent:'pending'},
    {pattern:'查状态',intent:'status',thread:true},
    {pattern:'查提案 ([0-9a-f-]{36})',intent:'status',capture:'proposalId'},
    {pattern:'(?:数量|目标价|把 ).*改成.+',intent:'revise',thread:true},
  ]));
  writeFileSync(join(workflows,'osbornalpha.py'),`
import json
import re
import sys
from pathlib import Path

request = json.load(sys.stdin)
rules = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
result = {"intent": "other"}
for rule in rules:
    match = re.fullmatch(rule["pattern"], request["text"].strip(), re.I)
    if match and (not rule.get("thread") or request["hasParent"]):
        result = {"intent": rule["intent"]}
        if "capture" in rule:
            result[rule["capture"]] = match[1]
        break
json.dump(result, sys.stdout)
`);
  process.env[projectKey] = root;
  process.env[pythonKey] = 'python3';
}
