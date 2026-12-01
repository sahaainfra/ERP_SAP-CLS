#!/usr/bin/env python3
# PACK-58: a static check of infra/terraform where the terraform binary is not available: every .tf and .tfvars file parses (python-hcl2)
# and every resource, data source and variable referenced is declared. It is NOT `terraform validate` or `plan` (no provider schema).
#   pip install python-hcl2==7.2.1 && python3 pack-reports/tools/tf_static_check.py infra/terraform
import glob, json, os, re, sys
import hcl2

root = sys.argv[1] if len(sys.argv) > 1 else 'infra/terraform'
res, data, var, problems = set(), set(), set(), []
files = sorted(glob.glob(os.path.join(root, '*.tf'))) + sorted(glob.glob(os.path.join(root, 'envs', '*.tfvars')))
for f in files:
    with open(f) as fh:
        d = hcl2.load(fh)
    for block, target, fmt in (('resource', res, '{}.{}'), ('data', data, 'data.{}.{}')):
        for r in d.get(block, []):
            for t, v in r.items():
                for n in v:
                    target.add(fmt.format(t, n))
    for v in d.get('variable', []):
        var.update(v.keys())
for f in glob.glob(os.path.join(root, '*.tf')):
    txt = open(f).read()
    for r in re.findall(r'(?<![\w.])(aws_[a-z0-9_]+\.[a-z0-9_]+)', txt):
        if r not in res:
            problems.append(f'{f}: {r} is not declared')
    for r in re.findall(r'\b(data\.aws_[a-z0-9_]+\.[a-z0-9_]+)', txt):
        if r not in data:
            problems.append(f'{f}: {r} is not declared')
    for v in re.findall(r'\bvar\.([a-z0-9_]+)', txt):
        if v not in var:
            problems.append(f'{f}: var.{v} is not declared')
print(json.dumps({'files': len(files), 'resources': len(res), 'dataSources': len(data), 'variables': len(var), 'problems': sorted(set(problems))}, indent=1))
sys.exit(1 if problems else 0)
