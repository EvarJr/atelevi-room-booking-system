import { useEffect, useState } from 'react'
import { PackageOpen, X } from 'lucide-react'
import { BundleOffering, offerParts, type Bundle } from '@atelevi/domain/bundles'
import { app, search, services } from '../state'
import { Button, Modal, Photo, go, usePath } from '../ui'
import { badge, choosePackage } from './Offers'
import { startRequest } from './Request'
import { useStaffMode } from './useStaffMode'
import { t } from '../i18n'

const KEY = 'atelevi.pkgBubble', PAGES = ['/', '/rooms', '/results'], DELAY_MS = 2200
const read = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return false } }
const write = () => { try { sessionStorage.setItem(KEY, '1') } catch { /* private mode: it only comes back on the next page */ } }
/** The biggest percentage saving in a package (0 when it is a fixed amount or a fixed price). */
const percentOf = (b: Bundle) => Math.max(0, ...offerParts(b).filter((p) => p.kind === 'percent').map((p) => p.value))

/** A small bubble that pops up while a guest looks at the home page or at rooms, offering the packages. Tapping it lists them. The x hides it for the visit. */
export function PackageBubble() {
  const path = usePath(), st = app.use(), s = search.use(), cat = services.use(), staff = useStaffMode()
  const list = cat.bundles ?? [], [shown, setShown] = useState(false), [open, setOpen] = useState(false), [gone, setGone] = useState(read)
  // not for staff, not once a package or a room is already chosen, and only where a guest is looking at rooms
  const eligible = PAGES.includes(path) && list.length > 0 && !gone && !staff && !st.session && !s.bundleId && !s.selected.length && !s.noRoom
  useEffect(() => {
    setShown(false)
    if (!eligible) return
    const id = window.setTimeout(() => setShown(true), DELAY_MS)
    return () => window.clearTimeout(id)
  }, [eligible, path])
  if (!eligible || !shown) return null
  const best = [...list].sort((a, z) => percentOf(z) - percentOf(a))[0]
  const hide = () => { write(); setGone(true); setOpen(false) }
  const pick = (b: Bundle) => { setOpen(false); b.items.some((i) => i.type === 'room') ? choosePackage(b) : startRequest(b.id) }
  return (
    <>
      <div className="pkg-bubble" role="complementary" aria-label={t('Tour Packages')}>
        <button type="button" className="pkg-bubble__main" onClick={() => setOpen(true)} aria-haspopup="dialog">
          <span className="pkg-bubble__pic">{best.photo ? <Photo src={best.photo} alt="" focus={best.photoFocus} /> : <PackageOpen aria-hidden />}</span>
          <span className="pkg-bubble__text"><strong>{badge(best)}</strong><small>{t('with a stay package')}</small></span>
        </button>
        <button type="button" className="pkg-bubble__x" aria-label={t('Hide this')} onClick={hide}><X size={14} aria-hidden /></button>
      </div>
      {open && (
        <Modal title={t('Packages that save you more')} onClose={() => setOpen(false)} wide glass>
          <p className="muted-note">{t('A stay, a transfer and an activity together at a saving. Pick one, then choose your dates.')}</p>
          <ul className="pkg-pop">
            {list.map((b) => (
              <li key={b.id}>
                <button type="button" className="pkg-pop__pic" onClick={() => pick(b)} aria-label={t('{name}: see this package', { name: b.name })}>{b.photo ? <Photo src={b.photo} alt="" focus={b.photoFocus} /> : <PackageOpen aria-hidden />}</button>
                <div className="pkg-pop__body">
                  {badge(b).length > 0 && <span className="offer-badge">{badge(b)}</span>}
                  <strong>{t(b.name)}</strong>
                  <small>{new BundleOffering(b).describe(cat).slice(0, 3).map((x) => t(x)).join(' · ')}</small>
                </div>
                <Button onClick={() => pick(b)}>{t('Choose')}</Button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-btn" onClick={() => { setOpen(false); go('/packages') }}>{t('See all packages')}</button>
        </Modal>
      )}
    </>
  )
}
