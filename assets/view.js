/* Friction Index: index.html is two views. Before the page is drawn, name the one this address asks for on <html>:
   "home" (no ?stage=) or "stage" (index.html?stage=<id>). home.css shows each view only its own parts; stage.js
   checks the id against the registry and draws the view. */
(function () {
  'use strict';
  document.documentElement.classList.add(/[?&]stage=[A-Za-z0-9_-]+/.test(location.search) ? 'stage' : 'home');
})();
