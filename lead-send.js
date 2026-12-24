/* Lead router v3 (2026-12-24). Every form on this site posts to our own lead server, which saves the
   request first and then sends the alert. Details travel in the POST body only. */
(function () {
  "use strict";
  if (window.__etaLeadRouter) { return; }
  window.__etaLeadRouter = true;
  var LEAD = "https://clients.eyetoad.com/lead/send.php";
  var shown = Date.now();
  var SITE = location.hostname.replace(/^www\./, "");
  var fetchOrig = window.fetch ? window.fetch.bind(window) : null;
  var DROP = ["service_id", "template_id", "user_id", "accessToken", "_captcha", "_template", "_honey", "_next"];

  function meta(fd) {
    fd.set("site", SITE);
    fd.set("page", location.pathname.slice(0, 300));
    fd.set("_t", String(shown));
    if (!fd.has("_subject")) { fd.set("_subject", "New lead - " + SITE); }
    if (/[?&]leadtest=1\b/.test(location.search)) { fd.set("_subject", "[TEST] " + fd.get("_subject")); }
    try {
      var q = new URLSearchParams(location.search);
      ["utm_source", "utm_medium", "utm_campaign", "gclid"].forEach(function (k) {
        var v = q.get(k); if (v) { fd.set("lead_" + k, v.slice(0, 120)); }
      });
      var ref = document.referrer && document.referrer.indexOf(location.host) === -1 ? document.referrer.slice(0, 200) : "";
      if (ref) { fd.set("lead_referrer", ref); }
    } catch (e) { /* ignore */ }
    fd.set("lead_device", window.innerWidth < 760 ? "phone" : "desktop");
    return fd;
  }

  function toFormData(body) {
    var fd = new FormData();
    if (!body) { return fd; }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      body.forEach(function (v, k) { fd.append(k, v); });
      return fd;
    }
    if (typeof body === "string") {
      try {
        var j = JSON.parse(body);
        Object.keys(j).forEach(function (k) { if (j[k] != null && typeof j[k] !== "object") { fd.append(k, String(j[k])); } });
        return fd;
      } catch (e) {
        try { new URLSearchParams(body).forEach(function (v, k) { fd.append(k, v); }); } catch (e2) { /* ignore */ }
      }
    }
    return fd;
  }

  function isBot(fd) { var h = fd.get("_honey"); return !!(h && String(h).trim()); }

  function post(fd) {
    return fetchOrig(LEAD, { method: "POST", body: meta(fd), headers: { "Accept": "application/json" }, credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.ok && j && j.ok) { return { ok: true, id: j.id || "" }; }
          throw new Error("lead-server " + r.status);
        });
      });
  }

  // One retry, so a brief network blip does not lose a lead.
  function sendToLeadServer(fd) {
    if (isBot(fd)) { return Promise.resolve({ ok: true, id: "bot" }); }
    DROP.forEach(function (k) { fd.delete(k); });
    return post(fd).catch(function () {
      return new Promise(function (res) { setTimeout(res, 1200); }).then(function () { return post(fd); });
    }).catch(function (err) { try { rescue(fd); } catch (e) { /* the page still shows its own message */ } throw err; });
  }

  // If the server cannot take a message, keep it: offer an email with everything already filled in.
  var lastForm = null;
  document.addEventListener("submit", function (e) { if (e.target instanceof HTMLFormElement) { lastForm = e.target; } }, true);
  document.addEventListener("click", function (e) { var b = e.target && e.target.closest && e.target.closest("button, input[type=submit]"); if (b && b.form) { lastForm = b.form; } }, true);
  function rescue(fd) {
    var f = lastForm; if (!f || !f.isConnected) { return; }
    var es = /^es/i.test(document.documentElement.lang || ""), lines = [];
    fd.forEach(function (v, k) { if (typeof v === "string" && v.trim() && !/^(_|lead_|site$|page$|js_check|form_load|source)/.test(k)) { lines.push(k.replace(/[_-]+/g, " ") + ": " + v); } });
    var old = f.querySelector(".lead-rescue"); if (old) { old.remove(); }
    var d = document.createElement("div"); d.className = "lead-rescue"; d.setAttribute("role", "alert");
    [["background", "#ffffff"], ["color", "#1f2937"], ["border", "2px solid #b45309"], ["border-radius", "8px"], ["padding", "14px 16px"], ["margin", "12px 0 0"], ["font", "16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif"], ["grid-column", "1 / -1"], ["flex-basis", "100%"]].forEach(function (p) { d.style.setProperty(p[0], p[1]); });
    d.appendChild(document.createTextNode(es ? "Tu mensaje no se envió, pero no se perdió. " : "Your message did not send, but it is not lost. "));
    var a = document.createElement("a"), at = String.fromCharCode(64);
    a.href = "mailto:" + ["info", ["eyetoad", "com"].join(".")].join(at) + "?subject=" + encodeURIComponent(String(fd.get("_subject") || "Website message - " + SITE)) + "&body=" + encodeURIComponent(lines.join("\n") + "\n\n" + SITE + location.pathname);
    a.textContent = es ? "Envíalo por correo" : "Email it instead"; a.style.setProperty("color", "#1d4ed8", "important"); a.style.setProperty("font-weight", "700"); a.style.setProperty("text-decoration", "underline");
    d.appendChild(a);
    var tel = document.querySelector("a[href^='tel:']");
    if (tel) { var c = document.createElement("a"); c.href = tel.getAttribute("href"); c.textContent = (es ? "llama al " : "call ") + tel.getAttribute("href").replace(/\D/g, "").replace(/^1?(\d{3})(\d{3})(\d{4})$/, "1-$1-$2-$3"); c.style.setProperty("color", "#1d4ed8", "important"); c.style.setProperty("font-weight", "700"); c.style.setProperty("text-decoration", "underline"); d.appendChild(document.createTextNode(es ? " o " : " or ")); d.appendChild(c); }
    d.appendChild(document.createTextNode("."));
    f.appendChild(d);
  }

  function resp(status, body) {
    try { return new Response(body, { status: status, headers: { "Content-Type": "application/json" } }); }
    catch (e) { return { ok: status < 400, status: status, json: function () { return Promise.resolve(JSON.parse(body)); }, text: function () { return Promise.resolve(body); } }; }
  }

  if (fetchOrig) {
    window.fetch = function (url, opts) {
      var u = typeof url === "string" ? url : (url && url.url) || "";
      var isForm = u.indexOf(LEAD) === 0 || /api\.emailjs\.com\/api\/v1\.0\/email\/send/i.test(u);
      if (!isForm || !opts || String(opts.method || "GET").toUpperCase() !== "POST") { return fetchOrig(url, opts); }
      // Forms that already build a complete lead themselves go straight through.
      if (typeof FormData !== "undefined" && opts.body instanceof FormData && opts.body.has("site")) { return fetchOrig(LEAD, opts); }
      var fd = toFormData(opts.body);
      return sendToLeadServer(fd).then(function (res) {
        if (/emailjs/i.test(u)) { return resp(200, "OK"); }
        return resp(200, JSON.stringify({ success: "true", ok: true, id: res.id, message: "Thanks. We got your request." }));
      }).catch(function () {
        return resp(502, JSON.stringify({ success: "false", ok: false, message: "Could not send. Please call us or try again." }));
      });
    };
  }

  // EmailJS SDK sites.
  function wrapEmailJs() {
    var ej = window.emailjs;
    if (!ej || !ej.sendForm || ej.__etaWrapped) { return; }
    ej.__etaWrapped = true;
    ej.sendForm = function (serviceId, templateId, form) {
      var el = typeof form === "string" ? document.querySelector(form) : form;
      return sendToLeadServer(new FormData(el)).then(function (res) { return { status: 200, text: "OK", id: res.id }; });
    };
    if (ej.send) {
      ej.send = function (serviceId, templateId, params) {
        var fd = new FormData();
        Object.keys(params || {}).forEach(function (k) { if (params[k] != null) { fd.append(k, String(params[k])); } });
        return sendToLeadServer(fd).then(function (res) { return { status: 200, text: "OK", id: res.id }; });
      };
    }
  }
  wrapEmailJs();
  if (!window.emailjs) { document.addEventListener("DOMContentLoaded", wrapEmailJs); window.addEventListener("load", wrapEmailJs); }

  // Plain <form action="..."> posts the page did not already handle.
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f || e.defaultPrevented || !(f instanceof HTMLFormElement) || !fetchOrig) { return; }
    var a = String(f.getAttribute("action") || "");
    if (a.indexOf(LEAD) !== 0) { return; }
    e.preventDefault();
    var fd = new FormData(f);
    var next = fd.get("_next");
    var btn = f.querySelector("[type=submit]");
    if (btn) { btn.disabled = true; }
    sendToLeadServer(fd).then(function () {
      if (next && /^(https?:\/\/|\/)/.test(String(next))) { location.href = String(next); return; }
      var d = document.createElement("div");
      d.setAttribute("role", "status");
      d.style.cssText = "padding:18px;border:1px solid #2e7d32;border-radius:8px;background:#e8f5e9;color:#14213d;font:600 17px/1.5 system-ui,sans-serif";
      d.textContent = "Thank you! We received your request and will be in touch shortly.";
      f.parentNode.replaceChild(d, f);
    }).catch(function () {
      if (btn) { btn.disabled = false; }
    });
  }, false);
})();
