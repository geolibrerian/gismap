// The GISMap SI beta page. js/si-beta.js sends the form to GISMap SI, which stores the address.
export const SI_BETA_PAGE = {
  path: "/gismap-si/",
  name: "GISMap SI beta",
  title: "Join the GISMap SI beta",
  description: "GISMap SI is a separate service, now in development, for storing map data and publishing maps from GISMap Online. Leave your email to hear about the beta.",
  script: "/js/si-beta.js",
};

export const siBetaBody = () => `<main><section class="hero hero--compact"><div class="wrap"><div class="eyebrow">GISMap SI beta</div><h1>Be first to try GISMap SI.</h1><p class="lede">GISMap SI is a separate service that works with GISMap Online. It stores your map data and publishes your maps. It is still being built, and we are looking for people to test it.</p>
<form class="beta-form" id="si-beta-form" method="post" novalidate><label for="si-beta-email">Email address</label><div class="beta-form__row"><input id="si-beta-email" name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required aria-describedby="si-beta-status si-beta-note"><button class="button" type="submit" disabled>Keep me posted</button></div><div class="beta-form__trap" aria-hidden="true"><label for="si-beta-website">Leave this empty</label><input id="si-beta-website" name="website" type="text" tabindex="-1" autocomplete="off"></div><p class="beta-form__status" id="si-beta-status" role="status"></p><p class="beta-form__note" id="si-beta-note">We use your address only to contact you about the GISMap SI beta. See the <a href="/privacy/">privacy policy</a>.</p><noscript><p>This form needs JavaScript.</p></noscript></form></div></section>
<section><div class="wrap"><h2>What GISMap SI is for</h2><div class="grid"><article class="card"><h3>Store your data</h3><p>Keep datasets in a workspace and open them in GISMap Online.</p></article><article class="card"><h3>Save and publish maps</h3><p>Save a map to your workspace, then publish a version of it with a link.</p></article><article class="card"><h3>Work as a team</h3><p>Share a workspace with other people, each with their own role.</p></article></div><div class="callout"><strong>GISMap Online stays free.</strong> It is open source and needs no account. You don’t need GISMap SI to use it.</div></div></section></main>`;
