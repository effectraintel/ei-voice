#!/usr/bin/env python3
"""publish.py NNN "title" "summary" - publish live.html as build NNN.

Boss, 3 Dec 2026, 11:43: "the new version is not updating here https://door.effectra.ai/versions.html"

Eight builds, 428 through 435, were pushed as live.html and never pinned. versions.html reads versions.json
and builds.json, both of which stopped at 427, so the page was telling the truth: it had no record of them.
PUSHING live.html IS NOT PUBLISHING. A build is published when three things exist, and this does all three:

  1. the pinned copy  vNNN.html, taken from live.html as it stands at that build
  2. the row in versions.json, so an address with a version in it can be pinned to it
  3. the row in builds.json, so versions.html can list what the build was for

The note itself is read out of the build's own /* BUILD NNN. ... */ block in live.html, so it is never
written twice. The title and summary are given here in his register, because a machine reading a heading in
capital letters gives a heading and a person gives a sentence.

Usage: python3 publish.py 436 "the title" "the one-line summary"
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))

def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    n = int(sys.argv[1]); title = sys.argv[2]; summary = sys.argv[3]
    src = open(os.path.join(HERE, "live.html"), encoding="utf-8").read()

    # THE THIN PAGE DECLARES ITS BUILD WITH var AND AS A STRING, because the names had to be hoisted out of
    # the dead zones that killed it at load (build 574). The publisher read only the old const form and so
    # refused a page that was perfectly stamped.
    declared = re.search(r"(?:const|var|let)\s+BUILD_NO\s*=\s*'?(\d+)'?\s*;", src)
    if not declared or int(declared.group(1)) != n:
        sys.exit("live.html says build %s, not %d. Bump BUILD_NO first." % (declared.group(1) if declared else "?", n))

    stamp = re.search(r"(?:const|var|let)\s+BUILD\s*=\s*'([^']+)'\s*;", src)
    at = (stamp.group(1) if stamp else "")[:16]

    # 1. the pinned copy
    open(os.path.join(HERE, "v%d.html" % n), "w", encoding="utf-8").write(src)

    # the note, read from the build's own block
    body = None
    for m in re.finditer(r"BUILD (?:\d+/)?%d[.:]" % n, src):
        start = src.rfind("/*", 0, m.start()); end = src.find("*/", m.end())
        if start < 0 or end < 0: continue
        b = src[start + 2:end]; cut = re.search(r"BUILD (?:\\d+/)?%d" % n, b).start() if re.search(r"BUILD (?:\\d+/)?%d" % n, b) else -1
        if cut < 0: continue
        b = b[cut:].strip()
        if len(b) >= 60: body = b; break

    # 2. and 3. the two rows
    for name, extra in (("versions.json", {}),
                        ("builds.json", {"title": title, "summary": summary,
                                         "detail": [body] if body else []})):
        path = os.path.join(HERE, name)
        d = json.load(open(path))
        d["builds"] = [b for b in d["builds"] if b["n"] != n]
        row = {"n": n, "at": at, "file": "v%d.html" % n}
        if name == "builds.json":
            row = {"n": n, "at": at, "file": "v%d.html" % n, **extra}
        d["builds"].append(row)
        d["builds"].sort(key=lambda b: -b["n"])
        if name == "versions.json":
            d["latest"] = max(d["latest"], n); d["updated"] = at
        json.dump(d, open(path, "w"), indent=1)

    # 4. build.txt, AND THIS IS THE ONE THAT WAS MISSING.
    # 3 Dec 2026, 12:50, found by watching a live run on build 438: the door's own update check reads
    # build.txt (a three-byte file, so an open does not download the page twice), and it logged
    # "latest is 429, this door is 438" on every load. Nothing in this script ever wrote that file, so it had
    # been stuck at 429 since whoever wrote it last. The consequence is worse than a wrong log line: an older
    # page that asks build.txt to see whether to hand over is told 429, and 429 is behind it, so it never hands
    # over and the person keeps running an old door believing it is current. The version list was right and the
    # door's own hand-over was blind, which is the same split this script was written to close.
    with open(os.path.join(HERE, "build.txt"), "w") as f:
        f.write(str(n) + "\n")

    print("published %d at %s · v%d.html · note %s" % (n, at, n, "read" if body else "NOT FOUND"))

if __name__ == "__main__":
    main()
