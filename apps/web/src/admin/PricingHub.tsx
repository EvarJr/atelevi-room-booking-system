import { PricingAdmin } from './PricingAdmin'
import { ServicesAdmin } from './ServicesAdmin'
import { PackagesAdmin } from './PackagesAdmin'
import { SectionTabs, TabPanel, useTab } from './SectionTabs'
import { LIVE } from '../state'

/** All prices in one place: room rates, then the prices of transfers and activities, then package prices. */
export function PricingHub() {
  const [tab, setTab] = useTab<'rooms' | 'services' | 'packages'>('pricing', 'rooms', ['rooms', 'services', 'packages'])
  if (!LIVE) return <PricingAdmin />
  return (
    <>
      <SectionTabs label="Pricing sections" value={tab} onChange={setTab} tabs={[
        { id: 'rooms', label: 'Room rates', hint: 'Rates, offers, calendar' },
        { id: 'services', label: 'Transfers & activities', hint: 'Prices and charges' },
        { id: 'packages', label: 'Hotel packages', hint: 'Price by length of stay' },
      ]} />
      {tab === 'rooms' && <TabPanel id="rooms"><PricingAdmin /></TabPanel>}
      {tab === 'services' && <TabPanel id="services"><div className="cards-col content-col"><ServicesAdmin mode="pricing" /></div></TabPanel>}
      {tab === 'packages' && <TabPanel id="packages"><div className="cards-col content-col"><PackagesAdmin prices /></div></TabPanel>}
    </>
  )
}
