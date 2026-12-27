/* Only the real shop opens here. If the settings or Supabase's library did not load, say so and stop: nothing may be typed into a page that saves nowhere. */
(() => {
  if (window.STORE && window.STORE.live) return window.APP.start();
  document.getElementById('view').innerHTML = '<section class="band"><h1>Village desk</h1><div class="glass pad" role="alert" style="max-width:560px"><h2>The desk could not start</h2><p>A part of this page did not load. Check the connection and open the page again. If it stays like this, tell Claude.</p><p><a class="big" href="">Open again</a></p></div></section>';
})();
