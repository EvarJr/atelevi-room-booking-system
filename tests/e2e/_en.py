"""The guest site opens in Tagalog. The older flows were written against the English text, so they switch to English first.
Import this module before using Playwright: `import _en  # noqa`."""
from playwright.sync_api import Browser

_SET = "try { localStorage.setItem('atelevi-lang-v1', '\"en\"'); localStorage.setItem('atelevi.noTour', '1'); if (!sessionStorage.getItem('e2e-init')) { sessionStorage.setItem('e2e-init', '1'); sessionStorage.setItem('atelevi.offerSeen', '1') } } catch (e) {}"
_ctx, _page = Browser.new_context, Browser.new_page

# The Pricing option cards start closed. Older flows type into them directly, so they open them as they appear (a test sets window.__keepClosed to look at the closed cards).
_OPEN = """new MutationObserver(() => { if (window.__keepClosed) return;
  document.querySelectorAll('.opt-head[aria-expanded=false], .fold-head[aria-expanded=false]').forEach((b) => b.click());
  document.querySelectorAll('details.opt-more:not([open])').forEach((d) => { d.open = true }) }).observe(document, { childList: true, subtree: true })"""

def new_context(self, *a, **k):
    c = _ctx(self, *a, **k); c.add_init_script(_SET); c.add_init_script(_OPEN); return c

def new_page(self, *a, **k):
    pg = _page(self, *a, **k); pg.context.add_init_script(_SET); pg.context.add_init_script(_OPEN); return pg

Browser.new_context, Browser.new_page = new_context, new_page
