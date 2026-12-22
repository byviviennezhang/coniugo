import { pathToFileURL } from 'node:url';

// Parse the dictionary as data instead of compiling a giant object literal.
export function catalogAsJSON() {
  return { name: 'catalog-as-json', setup(builder) {
    builder.onLoad({ filter: /[\\/]catalog\.mjs$/ }, async ({ path }) => {
      const { default: catalog } = await import(pathToFileURL(path).href);
      return { contents: 'export default JSON.parse(' + JSON.stringify(JSON.stringify(catalog)) + ');', loader: 'js' };
    });
  } };
}
