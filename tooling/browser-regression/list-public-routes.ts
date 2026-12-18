/*
 * Prints every anonymous public route that the seeded fixtures can render, as
 * JSON. Used to drive a full visual review of the public site.
 */
import { collectSeededBrowserRouteCases } from './seeded-route-cases'

const anonymous = collectSeededBrowserRouteCases().filter(
  (routeCase) =>
    routeCase.surface === 'public' &&
    routeCase.access === 'anonymous' &&
    routeCase.expectation.kind === 'render',
)

console.log(
  JSON.stringify(anonymous.map((routeCase) => routeCase.concretePath)),
)
console.error(`public anonymous render routes: ${anonymous.length}`)
