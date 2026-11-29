// Runs in <head> before first paint so there is no theme flash. Must stay tiny and synchronous.
(function () {
  var KEY = "cs-theme";
  var mq = window.matchMedia("(prefers-color-scheme: dark)");
  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply() {
    var t = stored() || (mq.matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "dark" ? "#0e0e14" : "#f6f6f9");
  }
  apply();
  document.addEventListener("DOMContentLoaded", apply);
  mq.addEventListener("change", function () { if (!stored()) apply(); });
  window.CSTheme = {
    toggle: function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch (e) {}
      apply();
      return next;
    },
    current: function () { return document.documentElement.getAttribute("data-theme"); }
  };
})();
