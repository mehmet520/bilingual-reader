"""bundle_modules_test.py - build_app.sh names the worker's files one by one: every file of the repository that make_reader.py, components.py, youtube_source.py,
voice_catalog.py, retranslate.py and reader_cards.py (the programs the app starts) import, directly or through another file, is in the app.
The package that reads documents (vendor/icerik-cikarma/document_text) is taken as a folder: every file of it is there.
Usage: bundle_modules_test.py <repo> <the app's scripts folder>  -> the number of files, or the missing ones"""
import ast, os, sys

repo, bundle = sys.argv[1:3]
STARTED = ["make_reader", "components", "youtube_source", "voice_catalog", "retranslate", "reader_cards"]


def imports(name):
    with open(os.path.join(repo, name + ".py"), encoding="utf-8") as f:
        tree = ast.parse(f.read())
    for n in ast.walk(tree):                       # also an import inside a function
        if isinstance(n, ast.Import):
            yield from (a.name for a in n.names)
        elif isinstance(n, ast.ImportFrom) and n.module:
            yield n.module


needed, todo = set(), list(STARTED)
while todo:
    name = todo.pop()
    if name not in needed and os.path.isfile(os.path.join(repo, name + ".py")):
        needed.add(name)
        todo += imports(name)
missing = sorted(n + ".py" for n in needed if not os.path.isfile(os.path.join(bundle, n + ".py")))
package = [f for f in sorted(os.listdir(os.path.join(repo, "vendor", "icerik-cikarma", "document_text"))) if not f.startswith((".", "__pycache__"))]
missing += ["document_text/" + f for f in package if not os.path.isfile(os.path.join(bundle, "icerik-cikarma", "document_text", f))]
print(" ".join(missing) if missing else "%d files" % (len(needed) + len(package)))
sys.exit(1 if missing else 0)
