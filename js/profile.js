/* r/PranjalSapkota: visitor profile page (u.html?name=<github-username>).
 * Profiles are public: anyone can read them. Only the owner can edit their bio (enforced by Row Level Security in
 * supabase/schema.sql; the Edit button here is just UI). The Comments area and karma are filled in by js/comments.js (step 2).
 */
window.RPS_DATA.then(function () {
  "use strict";
  var R = window.RPS, $ = R.$, esc = R.esc, ico = R.ico, A = R.auth;
  var I = window.RPS_I18N, T = I.t, TH = I.th;
  var main = $("#main");
  var BIO_MAX = 280;
  var profile = null;      // the row being shown, or null
  var editing = false;

  R.boot();
  R.setRailActive("");

  var qName = new URLSearchParams(location.search).get("name");
  var name = qName || (A.viewer && A.viewer.username) || "";

  /* ---------- states ---------- */
  function crumbs() {
    return '<nav class="crumbs" aria-label="' + TH("profile.breadcrumb") + '"><a class="icon-btn" href="index.html" aria-label="' + TH("nav.backToSub") + '">' + ico("back", 20) + "</a>" +
      '<a class="pc-sub" href="index.html">r/PranjalSapkota</a><span class="sep">&bull;</span><span class="muted">' + TH("profile.crumb") + "</span>" +
      '<button type="button" class="btn secondary only-narrow" data-about-toggle aria-expanded="false" aria-controls="sidebar">' + TH("profile.about") + "</button></nav>";
  }
  function message(title, text, extra) {   // title and text are ready-made HTML
    main.innerHTML = crumbs() + '<div class="empty"><div class="empty-ico">' + ico("user", 40) + "</div><h1>" + title + "</h1><p>" + text + "</p>" +
      (extra || '<a class="btn primary" href="index.html">' + TH("nav.backToSub") + "</a>") + "</div>";
  }
  function loading() {
    main.innerHTML = crumbs() + '<div class="profile is-loading" aria-busy="true"><div class="profile-banner"></div><div class="profile-head">' +
      '<span class="profile-avatar skeleton"></span><div class="profile-id"><span class="sk-line w40"></span><span class="sk-line w25"></span></div></div></div>';
  }
  function notFound() {
    document.title = T("profile.titleNotFound");
    message(TH("profile.notFound"), name ? TH("profile.notFoundNamed", { nameHtml: "<strong>u/" + esc(name) + "</strong>" }) : TH("profile.notFoundNone"));
  }

  /* ---------- profile ---------- */
  function joined(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "" : I.date(d, { month: "long", year: "numeric" });
  }
  function isOwner() { return !!(profile && A.viewer && A.viewer.id === profile.id); }

  function bioHTML() {
    var owner = isOwner();
    if (editing) {
      return '<form class="bio-form" id="bioForm"><label for="bioInput" class="bio-label">' + TH("profile.bioLabel") + '</label>' +
        '<textarea id="bioInput" maxlength="' + BIO_MAX + '" rows="3" placeholder="' + TH("profile.bioPh") + '">' + esc(profile.bio || "") + "</textarea>" +
        '<div class="bio-foot"><span class="form-status" id="bioStatus" role="status" aria-live="polite"><span id="bioCount">' + I.num((profile.bio || "").length) + "</span>/" + I.num(BIO_MAX) + "</span>" +
        '<span class="bio-btns"><button type="button" class="btn secondary" id="bioCancel">' + TH("common.cancel") + '</button><button type="submit" class="btn primary" id="bioSave">' + TH("common.save") + "</button></span></div></form>";
    }
    if (profile.bio) {
      return '<p class="profile-bio">' + esc(profile.bio) + "</p>" + (owner ? '<button type="button" class="link-btn" id="bioEdit">' + TH("profile.editBio") + "</button>" : "");
    }
    return owner ? '<button type="button" class="btn secondary" id="bioEdit">' + ico("user", 16) + "<span>" + TH("profile.addBio") + "</span></button>" : "";
  }

  function render() {
    var p = profile, owner = isOwner();
    var shownName = p.display_name && p.display_name !== p.username ? p.display_name : "";
    document.title = T("profile.title", { name: "u/" + p.username });
    main.innerHTML = crumbs() +
      '<article class="profile" aria-labelledby="pName"><div class="profile-banner" aria-hidden="true"></div>' +
      '<div class="profile-head">' + R.userAvatar(p.username, p.avatar_url, 96).replace('class="avatar', 'class="profile-avatar avatar') +
      '<div class="profile-id"><h1 id="pName">u/' + esc(p.username) + (owner ? ' <span class="menu-tag">' + TH("profile.you") + "</span>" : "") + "</h1>" +
      (shownName ? '<p class="profile-name">' + esc(shownName) + "</p>" : "") + "</div>" +
      '<div class="profile-actions"><a class="btn secondary" href="https://github.com/' + encodeURIComponent(p.username) + '" target="_blank" rel="noopener noreferrer">' + ico("github", 18) + "<span>GitHub</span></a></div></div>" +
      '<ul class="profile-facts"><li>' + ico("calendar", 16) + "<span>" + TH("profile.joined", { date: joined(p.created_at) }) + "</span></li>" +
      '<li data-karma>' + ico("flame", 16) + "<span>" + TH("profile.karma", { valueHtml: "<strong data-karma-val>...</strong>" }) + "</span></li></ul>" +
      '<div class="profile-about" id="bioBox">' + bioHTML() + "</div></article>" +
      /* js/comments.js mounts the user's real comments (and fills in karma) here. */
      '<section class="profile-activity" aria-labelledby="actTitle"><h2 id="actTitle" class="activity-title">' + TH("profile.comments") + "</h2>" +
      '<div id="activity"><div class="empty"><div class="empty-ico">' + ico("comment", 40) + "</div><h2>" + TH("profile.noComments") + "</h2>" +
      "<p>" + (owner ? TH("profile.noCommentsOwner") : TH("profile.noCommentsOther", { name: "u/" + p.username })) + "</p></div></div></section>";
    bindBio();
    if (window.RPS_COMMENTS) window.RPS_COMMENTS.mountProfile(p, owner);
    else { var kl = $("[data-karma]"); if (kl) kl.hidden = true; }
  }

  function bindBio() {
    var edit = $("#bioEdit"), form = $("#bioForm");
    if (edit) edit.addEventListener("click", function () { editing = true; render(); var t = $("#bioInput"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
    if (!form) return;
    var input = $("#bioInput"), status = $("#bioStatus"), save = $("#bioSave");
    input.addEventListener("input", function () { $("#bioCount").textContent = I.num(input.value.length); });
    $("#bioCancel").addEventListener("click", function () { editing = false; render(); var b = $("#bioEdit"); if (b) b.focus(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var bio = input.value.trim() || null;
      save.disabled = true;
      save.textContent = T("common.saving");
      A.client().then(function (sb) {
        return sb.from("profiles").update({ bio: bio }).eq("id", profile.id).select("bio").single();
      }).then(function (res) {
        if (res.error) throw res.error;
        profile.bio = res.data.bio;
        editing = false;
        render();
        R.toast(T("profile.bioSaved"));
        var b = $("#bioEdit"); if (b) b.focus();
      }).catch(function () {
        save.disabled = false;
        save.textContent = T("common.save");
        status.textContent = T("profile.bioFailed");
      });
    });
  }

  /* ---------- load ---------- */
  function load() {
    if (!A.enabled) { document.title = T("profile.titleClosed"); message(TH("profile.closed"), TH("profile.closedHint")); return; }
    if (!/^[A-Za-z0-9-]{1,39}$/.test(name)) { notFound(); return; } // GitHub login rules; also keeps the query safe
    loading();
    A.client().then(function (sb) {
      return sb.from("profiles").select("id, username, display_name, avatar_url, bio, created_at").ilike("username", name).maybeSingle();
    }).then(function (res) {
      if (res.error) throw res.error;
      if (!res.data) { notFound(); return; }
      profile = res.data;
      render();
    }).catch(function () {
      document.title = T("profile.titleGeneric");
      message(TH("profile.loadFail"), TH("profile.checkConnection"), '<button type="button" class="btn primary" id="retry">' + TH("common.tryAgain") + "</button>");
      $("#retry").addEventListener("click", load);
    });
  }

  /* Login/logout while on the page: owner controls appear or disappear. */
  A.onChange(function () {
    if (!profile) return;
    if (!isOwner()) editing = false;
    render();
  });

  /* No ?name= but logged in later (after the cached viewer resolved)? Show their own profile. */
  if (!qName && !name) { notFound(); A.onChange(function (v) { if (v && !profile && !qName) { name = v.username; load(); } }); return; }
  load();
});
