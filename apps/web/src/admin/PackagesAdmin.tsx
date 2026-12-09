import { Card } from './kit'

/** Hotel packages (stay packages by length, such as 3D2N or 4D3N). Not built yet: this page and its prices tab reserve their places. */
export function PackagesAdmin({ prices = false }: { prices?: boolean }) {
  return (
    <Card title={prices ? 'Package prices' : 'Hotel packages'} sub={prices ? 'Package prices by length of stay (3D2N, 4D3N and so on) will be set here.' : 'Stay packages with their hotels, room pictures and what is included will be made here. Their prices are set in Pricing.'}>
      <p className="muted-note">Nothing to set up yet.</p>
    </Card>
  )
}
