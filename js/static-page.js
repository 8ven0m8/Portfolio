/* r/PranjalSapkota: plain content pages (privacy.html). Just the shared shell, plus the contact email from data/sidebar.json. */
window.RPS_DATA.then(function () {
  "use strict";
  var R = window.RPS;
  R.boot();
  R.setRailActive("");
  R.$$("[data-email]").forEach(function (a) {
    a.setAttribute("href", "mailto:" + window.SIDEBAR.email);
    a.textContent = window.SIDEBAR.email;
  });
});
