"""github_token_test.py - requests to GitHub's API carry GITHUB_TOKEN or GH_TOKEN, requests to other hosts never (components.get). Usage:
github_token_test.py <repo>  -> True"""
import sys, os, urllib.request
sys.path.insert(0, sys.argv[1])
import components as C
seen = []
class R:
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def read(self): return b"{}"
urllib.request.urlopen = lambda req, timeout=0: (seen.append((req.full_url, req.get_header("Authorization"))), R())[1]
os.environ["GITHUB_TOKEN"] = "t0k"; C.get("https://api.github.com/repos/x/y/releases/latest"); C.get("https://github.com/x/y/releases/download/a.pkg")
del os.environ["GITHUB_TOKEN"]; os.environ["GH_TOKEN"] = "t1"; C.get("https://api.github.com/x")
print(seen == [("https://api.github.com/repos/x/y/releases/latest", "Bearer t0k"), ("https://github.com/x/y/releases/download/a.pkg", None), ("https://api.github.com/x", "Bearer t1")])
