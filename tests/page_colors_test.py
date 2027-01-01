"""page_colors_test.py - the app's default colours are the reading page's own. Usage: page_colors_test.py <page builder folder> <PageColors.swift>  ->
same, differ"""
import re, sys
sys.path.insert(0, sys.argv[1])
import reader_page
css, sw = reader_page.CSS, open(sys.argv[2]).read()
light = re.search(r"^:root\{(--c0:[^}]*)", css, re.M).group(1)
dark = re.search(r"prefers-color-scheme:dark\)\{:root:not\(\[data-theme\]\)\{(--c0:[^}]*)", css).group(1)
pick = lambda s: [re.search(r"--c%d:(#[0-9a-f]{6})" % i, s).group(1) for i in range(12)]
arr = lambda name: re.findall(r'"(#[0-9a-f]{6})"', re.search(r"static let %s = \[([^\]]*)\]" % name, sw).group(1))
hl = re.search(r"--hl:(#[0-9a-f]{6})", css).group(1)
print("same" if pick(light) == arr("defaultLight") and pick(dark) == arr("defaultDark") and '"%s4d"' % hl in sw and '"%s"' % hl in sw else "differ")
