"""page_links_test.py - a link of the text cannot write HTML or run a script (reader_page.inline). Usage: page_links_test.py <page builder folder>  ->
ok, or what it wrote"""
import sys
sys.path.insert(0, sys.argv[1])
import reader_page as R
a = R.inline('[l](https://x.invalid/"onpointerenter="alert(1))')
b = R.inline('[a](javascript:alert(1)) [m](mailto:a@b.c) [r](notes/x.html) [h](#top) [g: (javascript:x)]')
ok = 'onpointerenter="' not in a and '&quot;onpointerenter=&quot;' in a and 'href="javascript' not in b \
     and 'href="mailto:a@b.c"' in b and 'href="notes/x.html"' in b and 'href="#top"' in b and ">a<" not in b
print("ok" if ok else a + " | " + b)
