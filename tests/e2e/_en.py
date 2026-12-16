"""The guest site opens in Tagalog. The older flows were written against the English text, so they switch to English first.
Import this module before using Playwright: `import _en  # noqa`."""
from playwright.sync_api import Browser

_SET = "try { localStorage.setItem('atelevi-lang-v1', '\"en\"'); if (!sessionStorage.getItem('e2e-init')) { sessionStorage.setItem('e2e-init', '1'); sessionStorage.setItem('atelevi.offerSeen', '1') } } catch (e) {}"
_ctx, _page = Browser.new_context, Browser.new_page

def new_context(self, *a, **k):
    c = _ctx(self, *a, **k); c.add_init_script(_SET); return c

def new_page(self, *a, **k):
    pg = _page(self, *a, **k); pg.context.add_init_script(_SET); return pg

Browser.new_context, Browser.new_page = new_context, new_page
