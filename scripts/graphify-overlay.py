#!/usr/bin/env python3
"""Augment graphify-out/graph.json with edges Graphify's AST pass can't see (MCR-specific, offline, stdlib only).
  1. Prisma: one node per `model` in prisma/schema.prisma, model->model relation edges, and
     `uses` edges from the enclosing function to each model it queries (prisma.X.op / tx.X.op).
  2. API routes: `calls` edges from code holding a "/api/..." URL literal (fetch, DTO urls, links) to the
     matching app/api/**/route.ts (dynamic [segments] supported).
  3. Deploy env: one node per render.yaml envVar; `references` edges from code that reads it
     (readEnv("X") / process.env.X) to the env node, and render.yaml -> env node.
Usage: python3 graphify-overlay.py [repo_root] [in_graph] [out_graph]   (default: in-place)"""
import json, os, re, sys, bisect, collections
root = sys.argv[1] if len(sys.argv) > 1 else "."
src = sys.argv[2] if len(sys.argv) > 2 else os.path.join(root, "graphify-out/graph.json")
dst = sys.argv[3] if len(sys.argv) > 3 else src
g = json.load(open(src)); N = {n["id"]: n for n in g["nodes"]}; L = g["links"]
ln = lambda n: int(re.sub(r"\D", "", n.get("source_location") or "L1") or 1)
def add_node(i, label, f, line=1, kind="code"):
    if i not in N:
        n = {"id": i, "label": label, "source_file": f, "source_location": f"L{line}", "file_type": kind,
             "_origin": "overlay", "community": -1, "community_name": "overlay", "norm_label": label.lower()}
        N[i] = n; g["nodes"].append(n)
seen = {(l["source"], l["target"], l["relation"]) for l in L}
def add_edge(a, b, rel, f, line):
    if a != b and (a, b, rel) not in seen:
        seen.add((a, b, rel)); L.append({"source": a, "target": b, "relation": rel, "_origin": "overlay",
            "confidence": "EXTRACTED", "confidence_score": 1.0, "source_file": f, "source_location": f"L{line}", "weight": 1.0})
# enclosing-symbol lookup: top-level symbols contained by the file node
filenode = {n["source_file"]: i for i, n in N.items() if n.get("source_location") == "L1" and n["label"] == os.path.basename(n.get("source_file") or "")
            or (n.get("source_file") and n["label"].endswith(os.path.basename(n["source_file"])) and n.get("source_location") == "L1")}
tops = collections.defaultdict(list)
for l in L:
    if l["relation"] == "contains" and l["source"] in N and N[l["source"]].get("source_location") == "L1":
        t = N.get(l["target"])
        if t and t.get("_callable"): tops[t["source_file"]].append((ln(t), t["id"]))
for v in tops.values(): v.sort()
def owner(f, line):
    v = tops.get(f, []); k = bisect.bisect_right([x[0] for x in v], line) - 1
    return v[k][1] if k >= 0 else filenode.get(f)
code = [os.path.relpath(os.path.join(d, x), root) for d, _, fs in os.walk(root) if "node_modules" not in d and "/." not in d[len(root):] and "graphify-out" not in d
        for x in fs if x.endswith((".ts", ".tsx", ".mjs", ".js"))]
texts = {f: open(os.path.join(root, f), errors="ignore").read() for f in code}
lineof = lambda t, pos: t.count("\n", 0, pos) + 1
stats = collections.Counter()
# 1. Prisma
sp = os.path.join(root, "prisma/schema.prisma")
if os.path.exists(sp):
    s = open(sp).read(); add_node("prisma_schema", "schema.prisma", "prisma/schema.prisma")
    models = {m.group(1): lineof(s, m.start()) for m in re.finditer(r"^model\s+(\w+)\s*\{", s, re.M)}
    for m, line in models.items():
        add_node(f"prisma_model_{m.lower()}", f"model {m}", "prisma/schema.prisma", line)
        add_edge("prisma_schema", f"prisma_model_{m.lower()}", "contains", "prisma/schema.prisma", line); stats["models"] += 1
    for m in re.finditer(r"^model\s+(\w+)\s*\{(.*?)^\}", s, re.M | re.S):
        for fl in re.finditer(r"^\s+\w+\s+(\w+)(\[\])?\??", m.group(2), re.M):
            if fl.group(1) in models and fl.group(1) != m.group(1):
                add_edge(f"prisma_model_{m.group(1).lower()}", f"prisma_model_{fl.group(1).lower()}", "references", "prisma/schema.prisma", models[m.group(1)])
    acc = {m[0].lower() + m[1:]: m for m in models}
    rx = re.compile(r"\b(?:prisma|tx|db|client)\.(" + "|".join(map(re.escape, acc)) + r")\.(\w+)\s*\(")
    for f, t in texts.items():
        for mm in rx.finditer(t):
            line = lineof(t, mm.start()); o = owner(f, line)
            if o: add_edge(o, f"prisma_model_{acc[mm.group(1)].lower()}", "uses", f, line); stats["prisma_uses"] += 1
# 2. API route URL literals
routes = []
for f in code:
    m = re.match(r"app/(api/.*)/route\.(ts|tsx|js)$", f)
    if m and f in filenode:
        pat = "^/" + re.sub(r"\\\[\\\.\\\.\\\.[^/]+\\\]", ".+", re.sub(r"\\\[[^/\]]+\\\]", "[^/?#]+", re.escape(m.group(1)))) + r"/?(?:[?#].*)?$"
        routes.append((m.group(1).count("["), re.compile(pat), f))
routes.sort(key=lambda r: r[0])  # prefer static routes
urx = re.compile(r"""["'`](/api/[^"'`\s]*)["'`]""")
for f, t in texts.items():
    for mm in urx.finditer(t):
        url = re.sub(r"\$\{[^}]*\}", "X", mm.group(1)); line = lineof(t, mm.start())
        for _, pat, rf in routes:
            if rf != f and pat.match(url):
                o = owner(f, line)
                if o: add_edge(o, filenode[rf], "calls", f, line); stats["api_url_edges"] += 1
                break
# 3. render.yaml env vars
ry = os.path.join(root, "render.yaml")
if os.path.exists(ry):
    y = open(ry).read(); add_node("render_yaml", "render.yaml", "render.yaml", 1, "config")
    keys = {m.group(1): lineof(y, m.start()) for m in re.finditer(r"-\s*key:\s*([A-Z0-9_]+)", y)}
    for k, line in keys.items():
        add_node(f"env_{k.lower()}", f"env {k}", "render.yaml", line, "config"); add_edge("render_yaml", f"env_{k.lower()}", "contains", "render.yaml", line)
    erx = re.compile(r"""(?:readEnv\(\s*["']|process\.env\.|process\.env\[["'])([A-Z0-9_]+)""")
    for f, t in texts.items():
        for mm in erx.finditer(t):
            if mm.group(1) in keys:
                line = lineof(t, mm.start()); o = owner(f, line)
                if o: add_edge(o, f"env_{mm.group(1).lower()}", "references", f, line); stats["env_edges"] += 1
json.dump(g, open(dst, "w")); print(dict(stats), "->", dst)
