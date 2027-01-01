// page-modules.js - PageCore.module: what a shared page module says about itself at the end of its own script: its name, what it is built on, how it is made on a
// page. It is only a list: nothing runs because of it. The page set-up module (sayfa-kurulumu-modulu) reads it and builds the page from it; a tool that calls the
// module's create() itself never looks at it. What may stand in a declaration: the README of sayfa-kurulumu-modulu, section 5.
(function (PC) {
  'use strict';
  if (!PC || PC.module) return; // a second copy of the core on the page: the first stays
  const LIST = [];
  // the same module twice on a page (two heads brought it): the first declaration stays, it finds the module by its global name when it is used
  PC.module = function (declaration) {
    if (!LIST.some((m) => m.id === declaration.id)) LIST.push(declaration);
    return PC;
  };
  PC.modules = () => LIST.slice();
})(window.PageCore);
