// clean-answer.js - what of an answer may stand on the page

// An answer is a text somebody else wrote: it may be read and looked at, it does nothing by itself. Whatever is shown of it - the frame it opens in, the frame that
// draws its formulas, paper - is made of a copy with only the elements, attributes and styles named here; no script, no event, nothing fetched from another address
// (a picture from there stands as a link the reader may press). The frame says the same to the browser a second time (answer-frame.js)
var names = function (s) {
  var o = Object.create(null);
  s.split(/\s+/).forEach(function (x) {
    if (x) o[x] = 1;
  });
  return o;
};
var TAGS = {
  'http://www.w3.org/1999/xhtml': names(
    'a abbr address article aside b bdi bdo blockquote br caption center cite code col colgroup data dd del details dfn div dl dt em figcaption figure font footer ' +
      'h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd li main mark menu nav ol p pre q rp rt ruby s samp section small span strong style sub summary sup ' +
      'table tbody td tfoot th thead time tr tt u ul var wbr'
  ),
  'http://www.w3.org/2000/svg': names(
    'svg g path rect circle ellipse line polyline polygon text tspan textPath defs symbol use marker linearGradient radialGradient stop clipPath mask pattern ' +
      'image title desc style switch a animate animateMotion animateTransform mpath set filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix ' +
      'feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology ' +
      'feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence'
  ),
  'http://www.w3.org/1998/Math/MathML': names(
    'math mrow mi mn mo ms mtext mspace mfrac msqrt mroot mstyle merror mpadded mphantom menclose msub msup msubsup munder mover munderover mmultiscripts mprescripts ' +
      'none mtable mtr mlabeledtr mtd semantics annotation'
  ),
};
// HTML elements that go with what is in them; any other one that is not named above goes, its text stays
var GONE = names(
  'script noscript template iframe frame frameset noframes object embed applet param audio video source track canvas head title meta link base button input select ' +
    'option optgroup datalist textarea dialog xmp plaintext noembed portal fencedframe'
);
var ATTRS = names(
  // every element, HTML
  'id class lang dir title role style open start reversed value type colspan rowspan headers scope span align valign width height datetime alt ' +
    'border cellpadding cellspacing bgcolor nowrap rules face size ' +
    // SVG: shape and place
    'viewBox preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points pathLength dx dy rotate textLength lengthAdjust startOffset method spacing side ' +
    'transform gradientTransform gradientUnits spreadMethod offset patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits ' +
    'markerWidth markerHeight markerUnits refX refY orient version xml:space ' +
    // SVG: look
    'fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset opacity color ' +
    'font-family font-size font-size-adjust font-stretch font-style font-variant font-weight letter-spacing word-spacing text-anchor text-decoration text-rendering ' +
    'dominant-baseline alignment-baseline baseline-shift writing-mode direction unicode-bidi display visibility overflow clip clip-path clip-rule mask mask-type marker ' +
    'marker-start marker-mid marker-end filter flood-color flood-opacity lighting-color stop-color stop-opacity paint-order vector-effect shape-rendering ' +
    'color-interpolation color-interpolation-filters image-rendering mix-blend-mode isolation transform-origin ' +
    // SVG: filters, movement
    'filterUnits primitiveUnits in in2 result mode operator k1 k2 k3 k4 values tableValues slope intercept amplitude exponent order kernelMatrix divisor bias targetX ' +
    'targetY edgeMode preserveAlpha surfaceScale diffuseConstant specularConstant specularExponent kernelUnitLength scale xChannelSelector yChannelSelector azimuth ' +
    'elevation z pointsAtX pointsAtY pointsAtZ limitingConeAngle stdDeviation radius baseFrequency numOctaves seed stitchTiles attributeName attributeType begin dur end ' +
    'min max restart repeatCount repeatDur calcMode keyTimes keySplines keyPoints from to by additive accumulate path ' +
    // MathML
    'mathvariant mathsize mathcolor mathbackground displaystyle scriptlevel linethickness lspace rspace stretchy symmetric maxsize minsize largeop movablelimits accent ' +
    'accentunder fence separator form columnalign rowalign columnspacing rowspacing columnlines rowlines frame framespacing equalrows equalcolumns columnspan notation ' +
    'depth voffset encoding'
);
// an address inside a style or a presentation attribute: a part of the same drawing, or a picture or a font that is in the text itself
function stays(v) {
  if (
    /\\|<|@import|expression\(/i.test(v) ||
    /(?:^|[^\w-])(?:-webkit-)?(?:image-set|cross-fade|image|src|element)\(/i.test(v)
  )
    return false;
  return (v.match(/url\([^)]*\)?/gi) || []).every(function (u) {
    return /^url\(\s*["']?\s*(#|data:(image|font|application\/(x-)?font)[\w./+-]*[;,])/i.test(u);
  });
}
// the styles of an element, as the browser reads them; a declaration that fetches something goes, the others stay
function cleanStyle(v) {
  var s = document.createElement('span').style,
    out = '';
  s.cssText = v;
  if (stays(s.cssText)) return s.cssText;
  for (var i = 0; i < s.length; i++) {
    var x = s.getPropertyValue(s[i]);
    if (x && stays(x)) out += s[i] + ':' + x + ';';
  }
  return out;
}
// a style sheet, rule by rule
function cleanSheet(css) {
  try {
    var s = new window.CSSStyleSheet();
    s.replaceSync(css);
    return [].map
      .call(s.cssRules, function (r) {
        return stays(r.cssText) ? r.cssText : '';
      })
      .join('\n');
  } catch (e) {
    return '';
  }
}
// an address the reader may go to
function linkTo(v) {
  try {
    return /^(https?|mailto|file):$/.test(new URL(v, 'https://a.invalid/').protocol) ? v.trim() : null;
  } catch (e) {
    return null;
  }
}
// attributes that hold an address -> its value, or null
function addressOf(e, v) {
  var n = e.localName;
  if (n === 'a') return linkTo(v);
  if (n === 'img' || n === 'image') return /^\s*data:image\//i.test(v) ? v : null;
  return /^\s*#/.test(v) ? v.trim() : null;
}
// a picture from another address: what it shows, as a link to it
function pictureLink(img) {
  var at = (img.getAttribute('src') || '').trim(),
    alt = (img.getAttribute('alt') || '').trim(),
    e = document.createElement(/^https?:/i.test(at) ? 'a' : 'span');
  e.textContent = alt || at.split(/[?#]/)[0].split('/').pop();
  if (e.localName === 'a') e.setAttribute('href', at);
  return e;
}
function copyInto(to, from, doc) {
  [].forEach.call(from.childNodes, function (n) {
    if (n.nodeType === 3) to.appendChild(doc.createTextNode(n.nodeValue));
    if (n.nodeType !== 1) return;
    var ns = n.namespaceURI,
      name = n.localName,
      html = ns === 'http://www.w3.org/1999/xhtml';
    if (!TAGS[ns] || !TAGS[ns][name]) {
      if (html && !GONE[name]) copyInto(to, n, doc);
      return;
    }
    if (name === 'img' && addressOf(n, n.getAttribute('src') || '') == null) {
      to.appendChild(doc.importNode(pictureLink(n), true));
      return;
    }
    var e = doc.createElementNS(ns, name);
    [].forEach.call(n.attributes, function (a) {
      var v = a.value,
        k = a.name;
      if (/^(xlink:)?href$/.test(k) || (k === 'src' && name === 'img')) {
        v = addressOf(n, v);
        if (v != null) e.setAttribute(k === 'xlink:href' ? 'href' : k, v);
      } else if (k === 'style') {
        v = cleanStyle(v);
        if (v) e.setAttribute('style', v);
      } else if (/^(data|aria)-[\w.-]+$/.test(k) || (ATTRS[k] && stays(v))) e.setAttribute(k, v);
    });
    // a movement changes a place or a colour, never an address
    if (/^(animate|set)/.test(name) && /href|^on|src|style/i.test(n.getAttribute('attributeName') || '')) return;
    if (name === 'style') e.textContent = cleanSheet(n.textContent);
    else if (!html && /^(title|desc|annotation)$/.test(name)) e.textContent = n.textContent;
    else copyInto(e, n, doc);
    to.appendChild(e);
  });
}
// html: an answer, or a page of answers -> the clean copy in the body of a document of its own, which loads nothing
function cleanAnswer(html) {
  var doc = document.implementation.createHTMLDocument('');
  copyInto(doc.body, new DOMParser().parseFromString('<body>' + html, 'text/html').body, doc);
  return doc.body;
}
