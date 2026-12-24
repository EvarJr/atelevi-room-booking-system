import { GROUP_PATH, groupOf, type Catalog, type ServiceGroup } from '@atelevi/domain/services'

/** The guest pages that list services, and where the "back" links from a request should return to. */
export const SERVICE_PATHS: string[] = Object.values(GROUP_PATH)
export const isServicesPath = (path: string) => SERVICE_PATHS.includes(path)
export const servicesBack = { path: '' }

/** The first services page that has something on it (a transfer page when there are no activities, and the other way round). */
export function firstServicesPath(cat: Pick<Catalog, 'services'>): string {
  const groups = new Set(cat.services.map((s) => groupOf(s.kind)))
  return (['activity', 'transfer'] as ServiceGroup[]).filter((g) => groups.has(g)).map((g) => GROUP_PATH[g])[0] ?? GROUP_PATH.activity
}
