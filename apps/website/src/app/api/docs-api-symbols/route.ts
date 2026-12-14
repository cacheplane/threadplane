import { readApiIndex } from '../../../lib/api-reference';
import { apiNavigationSymbol } from '../../../lib/api-reference-model';

/** The corpus only changes on deploy, so this is built once with the site. */
export const dynamic = 'force-static';

/**
 * Every export the API sidebar can list. A symbol page carries its own import
 * path's exports; the sidebar reads the rest from here when the visitor
 * browses to another import path.
 */
export function GET() {
  return Response.json(
    { symbols: readApiIndex().symbols.map(apiNavigationSymbol) },
    { headers: { 'Cache-Control': 'public, max-age=300' } }
  );
}
