# webkit.sh - the reading page in the engine of Safari, as an iPhone or Safari shows it: once through on a computer and on a phone, and the tests in which the two
# engines part most often. Everything: ENGINE=webkit bash test_all.sh --only pages1,pages2

in_webkit() { ENGINE=webkit page "$@"; }

group webkit "10e) reading page in the engine of Safari (WebKit, hidden): on a computer and on a phone"
piece webkit probe_webkit 5 - probe_webkit
piece webkit webkit_page 5 probe_webkit,german in_webkit page_engine "Safari’s engine: the page opens, three layouts, the word's box, a note, a correction, reading aloud, Print…; nothing \
stands out of the window" SIZE=1280,900
piece webkit webkit_phone 5 probe_webkit,german in_webkit page_engine "Safari’s engine on a phone (390 × 844, touch): the same, and every control answers in 44 px" SIZE=390,844 TOUCH=1
piece webkit webkit_print 7 probe_webkit,german in_webkit page_print "Safari’s engine: Print… with the choice applied in print, a dark page printed light, This Text, All Texts and Selected Texts"
piece webkit webkit_word_box 7 probe_webkit,two_words in_webkit word_box_open "Safari’s engine: a double-click, hover and ⌥ open the word's box, Esc and a click outside close it; where it stands"
piece webkit webkit_corrections 6 probe_webkit in_webkit page_check_edit "Safari’s engine: sentences changed, split, merged and deleted, flags, made again by the app's worker"
piece webkit webkit_take_over 12 probe_webkit in_webkit take_over "Safari’s engine: a file made again goes on with what the reader made in the earlier one, of this version or 1.2"
