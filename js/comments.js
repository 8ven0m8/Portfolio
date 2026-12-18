/* r/PranjalSapkota: real comments (step 2). Loaded after js/votes.js and js/app.js on post.html and u.html.
 *
 * The made-up comments in data/posts.json are rendered by post.js exactly as before. This file adds, on top:
 *   - the composer ("Join the conversation") and real comments / replies, in the same thread style
 *   - edit and soft-delete for the author, "Remove" and "Ban user" for the admin (UI only; Row Level Security decides)
 *   - the user's comments + karma on profile pages
 * Comment text is always inserted with textContent-safe escaping (RPS.esc) and shown with white-space: pre-wrap.
 *
 * RPS_COMMENTS.mountThread(post, seedTotal)   called by post.js once the post page markup exists
 * RPS_COMMENTS.mountProfile(profile, isOwner) called by profile.js after each render
 */
(function () {
  "use strict";

  var A = window.RPS_AUTH || { enabled: false, viewer: null, onChange: function () { }, adminLogin: "8ven0m8" };
  var C = window.RPS_COMMUNITY, V = window.RPS_VOTES;
  var MAX_LEN = 5000, MAX_DEPTH = 7;
  var SEL = "id, post_id, parent_id, parent_seed, author_id, body, created_at, edited_at, deleted, author:profiles!author_id(username, avatar_url, banned, is_admin)";

  function R() { return window.RPS; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return R().esc(s); }
  function db() { return A.client(); }
  var I = window.RPS_I18N, T = I.t, TH = I.th, NUM = I.num;

  function ago(iso) { return I.ago(iso); }   // "3 min. ago" / "vor 3 Min." / "3分前": Intl.RelativeTimeFormat in the display language
  function full(iso) { var d = new Date(iso); return isNaN(d) ? "" : I.date(d, { dateStyle: "medium", timeStyle: "short" }); }

  function errText(err) {
    var m = (err && err.message) || "";
    if (/too many comments/i.test(m)) return T("err.tooFast");
    if (/is gone|deleted/i.test(m)) return m;   // the database's own message (English)
    if (err && (err.code === "42501" || /row-level security|permission denied/i.test(m))) return T("err.denied");
    return T("err.generic");
  }

  /* ---------- confirm dialog (moderation, delete) ---------- */
  function confirmBox(title, text, okLabel) {
    var d = document.getElementById("confirmModal");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "confirmModal"; d.className = "modal modal-sm"; d.setAttribute("aria-labelledby", "confirmTitle");
      document.body.appendChild(d);
      d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    }
    d.innerHTML = '<form method="dialog" class="modal-box"><header class="modal-head"><h2 id="confirmTitle">' + esc(title) + "</h2></header>" +
      '<p class="modal-sub">' + esc(text) + '</p><div class="modal-foot"><button type="submit" value="no" class="btn secondary">' + TH("common.cancel") + "</button>" +
      '<button type="submit" value="yes" class="btn primary danger">' + esc(okLabel) + "</button></div></form>";
    d.returnValue = "";
    return new Promise(function (resolve) {
      d.addEventListener("close", function () { resolve(d.returnValue === "yes"); }, { once: true });
      d.showModal();
      $("button[value=no]", d).focus();
    });
  }

  /* =====================================================================
   * Post page
   * ===================================================================== */
  function mountThread(post, seedTotal) {
    var root = $("#comments");
    if (!root) return;
    var LIST = [], BY = {};
    var loaded = false, failed = false;
    var top = $("#realTop"), slot = $("#composerSlot");
    var draft = "";

    /* every seed comment gets a slot for real replies, after its made-up ones */
    $$(".comment[data-seed]", root).forEach(function (el) {
      var kids = $(":scope > .c-main > .c-kids", el);
      if (kids && !$(":scope > .real-kids", kids)) kids.insertAdjacentHTML("beforeend", '<div class="real-kids"></div>');
    });

    function viewer() { return A.viewer; }
    function banned() { return C.me.banned; }
    function seedEl(key) { return /^[a-z0-9-]{1,80}:[0-9]+(\.[0-9]+)*$/.test(key || "") ? $('.comment[data-seed="' + key + '"]', root) : null; }
    function nodeEl(id) { return document.getElementById("rc-" + id); }
    function liveCount() { return LIST.filter(function (c) { return !c.deleted; }).length; }

    function paintCounts() {
      var total = seedTotal + liveCount();
      var t = $("#commentsTitle");
      if (t) t.textContent = T("comments.count", { count: total });
      var p = $("#postCommentCount");
      if (p) { p.textContent = NUM(total); p.parentNode.setAttribute("aria-label", T("comments.count", { count: total })); }
      $$(".comment", root).forEach(function (el) {
        var n = $$(".comment", el).length, b = $(":scope > .c-main > .c-head .c-expand", el);
        if (!b) return;
        var label = n ? T("comment.replies", { count: n }) : "";
        var sp = $("span", b);
        if (label && sp) sp.textContent = label;
        else if (label) b.insertAdjacentHTML("beforeend", "<span>" + esc(label) + "</span>");
        else if (sp) sp.remove();
      });
    }

    /* ---------- composer ---------- */
    function noteHTML(text, extra) { return '<div class="c-note" role="status">' + text + (extra || "") + "</div>"; }

    function formHTML(opt) {
      var v = viewer(), name = v ? v.username : "";
      return '<form class="c-form' + (opt.main ? " c-compose" : "") + '" data-mode="' + opt.mode + '"' + (opt.parent ? ' data-parent="' + esc(opt.parent) + '"' : "") + (opt.edit ? ' data-edit="' + esc(opt.edit) + '"' : "") + ">" +
        (opt.main ? '<div class="cc-as">' + (R().userAvatar(name, v.avatar, 20)) + "<span>" + TH("composer.as", { nameHtml: "<strong>u/" + esc(name) + "</strong>" }) + "</span></div>" : "") +
        '<textarea class="c-input" rows="' + (opt.main ? 1 : 3) + '" maxlength="' + MAX_LEN + '" placeholder="' + esc(opt.placeholder) + '" aria-label="' + esc(opt.label) + '">' + esc(opt.text || "") + "</textarea>" +
        '<div class="cc-foot"' + (opt.main ? " hidden" : "") + '><span class="form-status cc-status" role="status" aria-live="polite"></span>' +
        '<span class="cc-btns"><button type="button" class="btn secondary cc-cancel">' + TH("common.cancel") + "</button>" +
        '<button type="submit" class="btn primary cc-submit" disabled>' + esc(opt.submit) + "</button></span></div></form>";
    }

    function renderComposer() {
      if (draft === "" && $("#mainForm")) draft = $("#mainForm .c-input").value;
      var v = viewer(), html;
      if (!A.enabled) {
        html = noteHTML(TH("composer.closed", { linkHtml: '<button type="button" class="link-btn" data-open="contact">' + TH("composer.messageMods") + "</button>" }));
      } else if (failed) {
        html = '<button type="button" class="composer" disabled>' + TH("composer.join") + "</button>";   // Supabase unreachable: read-only
      } else if (!v) {
        html = '<button type="button" class="composer" data-login>' + TH("composer.join") + "</button>";
      } else if (banned()) {
        html = '<div class="c-banned" role="status"><strong>' + esc(C.BANNED_TEXT) + "</strong><span>" + TH("composer.bannedHint") + "</span></div>";
      } else {
        html = formHTML({ main: true, mode: "new", placeholder: T("composer.join"), label: T("composer.add"), submit: T("composer.submit"), text: draft });
      }
      if (failed && A.enabled) html += noteHTML(TH("composer.loadFailed") + " ", '<button type="button" class="link-btn" data-retry>' + TH("common.tryAgain") + "</button>");
      slot.innerHTML = html;
      var f = $(".c-form", slot);
      if (f) { f.id = "mainForm"; syncForm(f); if (draft) openMain(f, false); }
      draft = "";
    }

    function syncForm(f) {
      var ta = $(".c-input", f), btn = $(".cc-submit", f), st = $(".cc-status", f);
      var len = ta.value.length, blank = !ta.value.trim();
      btn.disabled = blank || f.classList.contains("is-busy");
      if (!st.getAttribute("data-err")) st.textContent = len > MAX_LEN - 500 ? NUM(len) + "/" + NUM(MAX_LEN) : "";
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight + 2, 360) + "px";
    }
    function openMain(f, focus) {
      var ta = $(".c-input", f);
      f.classList.add("open");
      $(".cc-foot", f).hidden = false;
      ta.rows = 4;
      syncForm(f);
      if (focus) ta.focus();
    }
    function closeMain(f) {
      var ta = $(".c-input", f);
      ta.value = ""; ta.rows = 1; f.classList.remove("open");
      $(".cc-foot", f).hidden = true;
      syncForm(f);
    }

    /* ---------- real comment markup ---------- */
    function depthOf(c) { var d = 0; while (c && c.parent_id && BY[c.parent_id]) { d++; c = BY[c.parent_id]; } return d; }

    function sideHTML(c, mod) {
      var a = c.author || {}, name = a.username || "unknown";   // "unknown" is only the avatar-initial fallback key, never shown as text
      var av = c.deleted ? '<span class="avatar av c-gone" style="width:28px;height:28px" aria-hidden="true"></span>'
        : R().userAvatar(name, a.avatar_url, 28);   // the mod's own picture comes through here too (userAvatar knows him)
      return '<div class="c-side">' + av + '<button type="button" class="c-line" data-collapse aria-label="' + TH("comment.collapse") + '" aria-expanded="true"></button></div>';
    }
    function headHTML(c, op, mod, kids) {
      var a = c.author || {}, name = a.username || "unknown", v = viewer();
      var n = kids;
      var who = c.deleted ? '<span class="c-author c-gone-name">' + TH("comment.deleted") + "</span>" :
        '<a class="c-author is-user' + (op ? " is-op" : "") + '" href="' + esc(R().userUrl(name)) + '">u/' + esc(name) + "</a>" + (op ? '<span class="op-badge" title="' + TH("comment.opTitle") + '">' + TH("comment.op") + "</span>" : "") +
        (mod ? '<span class="mod-badge" title="' + TH("comment.modTitle") + '">' + TH("comment.mod") + "</span>" : "");
      return '<div class="c-head">' + who + '<span class="c-time muted" title="' + esc(full(c.created_at)) + '">&bull; ' + esc(ago(c.created_at)) + "</span>" +
        (c.edited_at && !c.deleted ? '<span class="c-edited muted" title="' + esc(T("comment.editedAt", { date: full(c.edited_at) })) + '">' + TH("comment.edited") + "</span>" : "") +
        (C.me.isAdmin && a.banned && !c.deleted ? '<span class="c-flag">' + TH("comment.bannedFlag") + "</span>" : "") +
        '<button type="button" class="c-expand" data-collapse aria-label="' + TH("comment.expand") + '">' + R().ico("chevron", 14) + (n ? "<span>" + TH("comment.replies", { count: n }) + "</span>" : "") + "</button></div>";
    }
    function actionsHTML(c, op) {
      if (c.deleted) return '<div class="c-actions"></div>';
      var v = viewer(), a = c.author || {}, mine = !!v && v.id === c.author_id, h = "";
      h += R().voteHTML("c:" + c.id, 0);
      if (A.enabled && depthOf(c) < MAX_DEPTH) h += '<button type="button" class="pill" data-act="reply" data-ref="c:' + esc(c.id) + '">' + R().ico("comment", 18) + "<span>" + TH("comment.reply") + "</span></button>";
      if (mine && !banned()) h += '<button type="button" class="pill" data-act="edit" data-id="' + esc(c.id) + '"><span>' + TH("comment.edit") + '</span></button><button type="button" class="pill" data-act="delete" data-id="' + esc(c.id) + '"><span>' + TH("comment.delete") + "</span></button>";
      if (C.me.isAdmin && !mine) {
        h += '<button type="button" class="pill mod-act" data-act="remove" data-id="' + esc(c.id) + '"><span>' + TH("comment.remove") + "</span></button>";
        if (!a.is_admin && (a.username || "").toLowerCase() !== A.adminLogin) {
          h += '<button type="button" class="pill mod-act" data-act="ban" data-id="' + esc(c.id) + '" data-banned="' + (a.banned ? "1" : "") + '"><span>' + TH(a.banned ? "comment.unban" : "comment.ban") + "</span></button>";
        }
      }
      return '<div class="c-actions">' + h + "</div>";
    }
    function bodyHTML(c) { return '<div class="c-body c-plain' + (c.deleted ? " is-gone" : "") + '">' + (c.deleted ? TH("comment.deleted") : esc(c.body)) + "</div>"; }

    function childrenOf(c) {
      return LIST.filter(function (x) { return x.parent_id === c.id; });
    }
    function descendants(c) { var n = 0; childrenOf(c).forEach(function (k) { n += 1 + descendants(k); }); return n; }
    /* OP = whoever wrote the post (a made-up user), like Reddit. The mod (admin login) gets a green MOD tag instead. */
    var POST_AUTHOR = R().bareName(post.author).toLowerCase();
    function nameOf(c) { return ((c.author || {}).username || "").toLowerCase(); }
    function isOp(c) { return !!POST_AUTHOR && nameOf(c) === POST_AUTHOR; }
    function isMod(c) { return nameOf(c) === A.adminLogin; }
    function treeHTML(c) {
      var op = isOp(c), mod = isMod(c);
      var kids = childrenOf(c).map(treeHTML).join("");
      return '<div class="comment real" id="rc-' + esc(c.id) + '" data-cid="' + esc(c.id) + '">' + sideHTML(c, mod) +
        '<div class="c-main">' + headHTML(c, op, mod, descendants(c)) + bodyHTML(c) + actionsHTML(c, op) + '<div class="c-formslot"></div><div class="c-kids">' + kids + "</div></div></div>";
    }
    function patchNode(c) {
      var el = nodeEl(c.id);
      if (!el) return;
      var op = isOp(c), mod = isMod(c);
      var main = $(":scope > .c-main", el);
      $(":scope > .c-side", el).outerHTML = sideHTML(c, mod);
      $(":scope > .c-head", main).outerHTML = headHTML(c, op, mod, $$(".comment", el).length);
      $(":scope > .c-body", main).outerHTML = bodyHTML(c);
      $(":scope > .c-actions", main).outerHTML = actionsHTML(c, op);
      if (c.deleted) { var fs = $(":scope > .c-formslot", main); if (fs) fs.innerHTML = ""; }
      paintCounts();
    }
    function isRoot(c) { return !(c.parent_id && BY[c.parent_id]); }
    function renderReal() {
      var collapsed = $$(".comment.collapsed[data-cid]", root).map(function (e) { return e.getAttribute("data-cid"); });
      $$(".real-kids", root).forEach(function (k) { k.innerHTML = ""; });
      top.innerHTML = "";
      var groups = { "": [] };
      LIST.filter(isRoot).forEach(function (c) {
        var k = c.parent_seed && seedEl(c.parent_seed) ? c.parent_seed : "";
        (groups[k] = groups[k] || []).push(c);
      });
      Object.keys(groups).forEach(function (k) {
        var html = groups[k].map(treeHTML).join("");
        if (k === "") top.innerHTML = html;
        else $(":scope > .c-main > .c-kids > .real-kids", seedEl(k)).innerHTML = html;
      });
      collapsed.forEach(function (id) { var e = nodeEl(id); if (e) e.classList.add("collapsed"); });
      paintCounts();
      if (!loaded && A.enabled && !failed) top.innerHTML = '<p class="c-loading muted" aria-busy="true">' + TH("comment.loading") + "</p>";
      else if (loaded && !LIST.length && A.enabled) top.innerHTML = "";
    }

    function addNode(c) {
      LIST.push(c); BY[c.id] = c;
      var html = treeHTML(c), host;
      if (c.parent_id && nodeEl(c.parent_id)) host = $(":scope > .c-main > .c-kids", nodeEl(c.parent_id));
      else if (c.parent_seed && seedEl(c.parent_seed)) host = $(":scope > .c-main > .c-kids > .real-kids", seedEl(c.parent_seed));
      else host = top;
      host.insertAdjacentHTML("beforeend", html);
      var parent = host.closest(".comment");
      if (parent) parent.classList.remove("collapsed");
      paintCounts();
      focusNode(c.id);
    }
    function focusNode(id) {
      var el = nodeEl(id);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el.classList.add("c-new");
      setTimeout(function () { el.classList.remove("c-new"); }, 2600);
    }

    /* ---------- data ---------- */
    function load() {
      failed = false; loaded = false;
      renderComposer(); renderReal();
      if (!A.enabled) return;
      var q = db().then(function (sb) {
        return sb.from("comments").select(SEL).eq("post_id", post.id).order("created_at", { ascending: true }).limit(1000);
      }).then(function (res) {
        if (res.error) throw res.error;
        LIST = res.data || []; BY = {};
        LIST.forEach(function (c) { BY[c.id] = c; if (isMod(c) && c.author) R().setAdminAvatar(c.author.avatar_url); });   // share his stored picture with the mods list
      });
      var stats = V.loadThread(post.id);
      return Promise.all([q, stats]).then(function () { loaded = true; }).catch(function () { failed = true; loaded = true; LIST = []; BY = {}; })
        .then(function () { renderComposer(); renderReal(); scrollToHash(); });
    }
    function scrollToHash() {
      var m = /^#rc-[0-9a-f-]{36}$/.exec(location.hash);
      if (m && document.getElementById(location.hash.slice(1))) focusNode(location.hash.slice(4));
    }

    function save(parentRef, body) {
      var v = viewer(), row = { post_id: post.id, body: body, author_id: v.id };
      if (parentRef && parentRef.indexOf("c:") === 0) row.parent_id = parentRef.slice(2);
      else if (parentRef && parentRef.indexOf("s:") === 0) row.parent_seed = parentRef.slice(2);
      return db().then(function (sb) { return sb.from("comments").insert(row).select(SEL).single(); }).then(function (res) {
        if (res.error) throw res.error;
        return res.data;
      });
    }
    function update(id, patch) {
      return db().then(function (sb) { return sb.from("comments").update(patch).eq("id", id).select(SEL).single(); }).then(function (res) {
        if (res.error) throw res.error;
        return res.data;
      });
    }
    function replace(row) {
      var i = LIST.map(function (x) { return x.id; }).indexOf(row.id);
      if (i > -1) LIST[i] = row;
      BY[row.id] = row;
      patchNode(row);
    }

    /* ---------- form handling ---------- */
    root.addEventListener("input", function (e) { var f = e.target.closest(".c-form"); if (f) { var st = $(".cc-status", f); st.removeAttribute("data-err"); syncForm(f); } });
    root.addEventListener("focusin", function (e) { var f = e.target.closest("#mainForm"); if (f && !f.classList.contains("open")) openMain(f, false); });
    root.addEventListener("keydown", function (e) {
      var f = e.target.closest(".c-form");
      if (f && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!$(".cc-submit", f).disabled) f.requestSubmit(); }
    });
    root.addEventListener("click", function (e) {
      var cancel = e.target.closest(".cc-cancel");
      if (cancel) {
        var f = cancel.closest(".c-form");
        if (f.id === "mainForm") closeMain(f); else { var s = f.parentNode; f.remove(); var back = $("[data-act]", s.closest(".c-main")); if (back) back.focus(); }
        return;
      }
      if (e.target.closest("[data-retry]")) { load(); return; }
      var b = e.target.closest("[data-act]");
      if (b) act(b);
    });
    root.addEventListener("submit", function (e) {
      var f = e.target.closest(".c-form");
      if (!f) return;
      e.preventDefault();
      var ta = $(".c-input", f), body = ta.value.trim(), st = $(".cc-status", f), btn = $(".cc-submit", f);
      if (!body || f.classList.contains("is-busy")) return;
      if (body.length > MAX_LEN) { st.textContent = T("composer.tooLong", { max: MAX_LEN }); st.setAttribute("data-err", "1"); return; }
      f.classList.add("is-busy"); btn.disabled = true; btn.textContent = T(f.getAttribute("data-mode") === "edit" ? "common.saving" : "composer.posting");
      var mode = f.getAttribute("data-mode");
      var p = mode === "edit" ? update(f.getAttribute("data-edit"), { body: body }) : save(f.getAttribute("data-parent") || "", body);
      p.then(function (row) {
        if (mode === "edit") { replace(row); R().toast(T("toast.commentUpdated")); f.remove(); return; }
        addNode(row);
        R().toast(T("toast.commentPosted"));
        if (f.id === "mainForm") { closeMain(f); f.classList.remove("is-busy"); } else f.remove();
      }).catch(function (err) {
        f.classList.remove("is-busy");
        btn.textContent = T(mode === "edit" ? "common.save" : (f.id === "mainForm" ? "composer.submit" : "comment.reply"));
        st.textContent = errText(err); st.setAttribute("data-err", "1");
        if (f.id === "mainForm" && !f.classList.contains("open")) openMain(f, false);   // make sure the message is visible
        syncForm(f);
        if (err && err.code === "42501") C.loadMe().then(function () { if (C.me.banned) C.reportBanned("comment", post.id); });
      });
    });

    /* ---------- actions ---------- */
    function needLogin() {
      if (!A.enabled) return true;
      if (!viewer()) { R().openModal("login"); return true; }
      if (banned()) { C.reportBanned("comment", post.id); R().toast(C.BANNED_TEXT); return true; }
      return false;
    }
    function openForm(host, opt) {
      var slotEl = $(":scope > .c-main > .c-formslot", host);
      if (!slotEl) { $(":scope > .c-main > .c-kids", host).insertAdjacentHTML("beforebegin", '<div class="c-formslot"></div>'); slotEl = $(":scope > .c-main > .c-formslot", host); }
      var old = $(".c-form", slotEl);
      if (old) { $(".c-input", old).focus(); return; }
      slotEl.innerHTML = formHTML(opt);
      var f = $(".c-form", slotEl);
      syncForm(f);
      $(".c-input", f).focus();
      f.scrollIntoView({ block: "nearest" });
    }
    function act(b) {
      var kind = b.getAttribute("data-act"), id = b.getAttribute("data-id"), host = b.closest(".comment");
      if (kind === "reply") {
        if (needLogin()) return;
        openForm(host, { mode: "reply", parent: b.getAttribute("data-ref"), placeholder: T("composer.replyPh"), label: T("composer.replyLabel"), submit: T("comment.reply") });
      } else if (kind === "edit") {
        var c = BY[id]; if (!c || needLogin()) return;
        openForm(host, { mode: "edit", edit: id, placeholder: T("composer.editPh"), label: T("composer.editPh"), submit: T("common.save"), text: c.body });
      } else if (kind === "delete") {
        confirmBox(T("confirm.deleteTitle"), T("confirm.deleteText"), T("comment.delete")).then(function (yes) {
          if (!yes) return;
          update(id, { deleted: true }).then(function (row) { replace(row); R().toast(T("toast.commentDeleted")); }, function (err) { R().toast(errText(err)); });
        });
      } else if (kind === "remove") {
        var rc = BY[id]; if (!rc) return;
        confirmBox(T("confirm.removeTitle"), T("confirm.removeText", { who: "u/" + ((rc.author || {}).username || T("confirm.thisUser")) }), T("comment.remove")).then(function (yes) {
          if (!yes) return;
          update(id, { deleted: true }).then(function (row) { replace(row); R().toast(T("toast.commentRemoved")); }, function (err) { R().toast(errText(err)); });
        });
      } else if (kind === "ban") {
        var bc = BY[id]; if (!bc) return;
        var unban = b.getAttribute("data-banned") === "1", who = "u/" + ((bc.author || {}).username || T("confirm.thisUser"));
        confirmBox(T(unban ? "confirm.unbanTitle" : "confirm.banTitle", { who: who }), T(unban ? "confirm.unbanText" : "confirm.banText"), T(unban ? "comment.unban" : "comment.ban")).then(function (yes) {
          if (!yes) return;
          db().then(function (sb) { return sb.rpc("set_banned", { p_user: bc.author_id, p_banned: !unban }); }).then(function (res) {
            if (res.error) throw res.error;
            LIST.forEach(function (x) { if (x.author_id === bc.author_id && x.author) { x.author.banned = !unban; patchNode(x); } });
            R().toast(T(unban ? "toast.unbanned" : "toast.banned", { who: who }));
          }).catch(function (err) { R().toast(errText(err)); });
        });
      }
    }
    /* ---------- viewer / admin / ban changes ---------- */
    function refresh() { renderComposer(); renderReal(); }
    A.onChange(function () { refresh(); });
    C.onMe(function () { refresh(); });
    V.watch(function () { V.loadThread(post.id); });

    refresh();
    load();
  }

  /* =====================================================================
   * Profile page
   * ===================================================================== */
  var PCACHE = {}, currentProfile = null;
  function mountProfile(profile, isOwner) {
    currentProfile = profile.id;
    var el = $("#activity");
    if (!el || !A.enabled) return;
    var cached = PCACHE[profile.id];
    if (cached) paintProfile(profile, cached, isOwner);
    else { el.innerHTML = '<p class="c-loading muted" aria-busy="true">' + TH("profile.loadingComments") + "</p>"; paintKarma(null); }
    load(profile).then(function (data) {
      PCACHE[profile.id] = data;
      if (currentProfile === profile.id) paintProfile(profile, data, isOwner);
    }, function () {
      if (currentProfile !== profile.id) return;
      if (!cached) paintKarma(undefined);
      var e = $("#activity");
      if (e && !cached) {
        e.innerHTML = '<div class="empty"><div class="empty-ico">' + R().ico("comment", 40) + "</div><h2>" + TH("profile.commentsLoadFail") + "</h2><p>" + TH("profile.checkConnection") + "</p>" +
          '<button type="button" class="btn primary" id="actRetry">' + TH("common.tryAgain") + "</button></div>";
        $("#actRetry").addEventListener("click", function () { mountProfile(profile, isOwner); });
      }
    });
  }
  function load(profile) {
    return db().then(function (sb) {
      var comments = sb.from("comments").select("id, post_id, body, created_at, edited_at").eq("author_id", profile.id).eq("deleted", false)
        .order("created_at", { ascending: false }).limit(50);
      var karma = sb.rpc("user_karma", { p_user: profile.id });
      return Promise.all([comments, karma]).then(function (res) {
        if (res[0].error) throw res[0].error;
        var rows = res[0].data || [], karmaVal = res[1].error ? null : Number(res[1].data) || 0;
        if (!rows.length) return { rows: rows, scores: {}, karma: karmaVal };
        return sb.rpc("comment_scores", { p_ids: rows.map(function (r) { return r.id; }) }).then(function (s) {
          var scores = {};
          ((s.error ? [] : s.data) || []).forEach(function (x) { scores[x.id] = Number(x.score) || 0; });
          return { rows: rows, scores: scores, karma: karmaVal };
        });
      });
    });
  }
  function paintKarma(k) {
    var li = $("[data-karma]");
    if (!li) return;
    var v = $("[data-karma-val]", li);
    li.hidden = k === undefined;                       // undefined = couldn't load: hide instead of showing a wrong number
    if (v) v.textContent = k === null ? "..." : k === undefined ? "" : R().fmt(k);
  }
  function paintProfile(profile, data, isOwner) {
    paintKarma(data.karma);
    var el = $("#activity");
    if (!el) return;
    if (!data.rows.length) {
      el.innerHTML = '<div class="empty"><div class="empty-ico">' + R().ico("comment", 40) + "</div><h2>" + TH("profile.noComments") + "</h2><p>" +
        (isOwner ? TH("profile.noCommentsOwner") : TH("profile.noCommentsOther", { name: "u/" + profile.username })) + "</p></div>";
      return;
    }
    var posts = {};
    (window.POSTS || []).forEach(function (p) { posts[p.id] = p; });
    el.innerHTML = '<ul class="pc-list">' + data.rows.map(function (r) {
      var p = posts[r.post_id], sc = data.scores[r.id] || 0;
      var href = "post.html?id=" + encodeURIComponent(r.post_id) + "#rc-" + r.id;
      return '<li class="pc-item"><div class="pc-meta"><a class="pc-post" href="' + esc(href) + '">' + (p ? esc(p.title) : TH("profile.aPost")) + "</a>" +
        '<span class="muted">&bull; <span title="' + esc(full(r.created_at)) + '">' + esc(ago(r.created_at)) + "</span>" + (r.edited_at ? " " + TH("comment.edited") : "") + "</span></div>" +
        '<p class="pc-text">' + esc(r.body) + '</p><div class="pc-score muted" aria-label="' + esc(T("score.aria", { n: sc })) + '">' + R().ico("up", 14) + "<span>" + TH("profile.points", { count: sc, valueHtml: esc(R().fmt(sc)) }) + "</span></div></li>";
    }).join("") + "</ul>";
  }

  window.RPS_COMMENTS = { mountThread: mountThread, mountProfile: mountProfile, confirm: confirmBox };
})();
