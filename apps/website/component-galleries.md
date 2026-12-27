# Component galleries

The [gallery directory](/docs/galleries) and individual galleries share the docs workspace, navigation, and search. Each gallery loads its live examples in an isolated frame that fills the docs pane. Framework guides embed a compact version of the same examples. The framework bundles load only when a reader opens a preview.

## Run the galleries locally

Run `GROWTH_FORM_POLICY=growth_v1 npx nx serve website` to build the gallery bundles and start the docs locally. After changing an example or its library, rebuild the relevant gallery and refresh the browser. Restart the dev server after registering a new route.

| Gallery | Browse | Rebuild |
| --- | --- | --- |
| Chat | `/docs/galleries/chat` | `npx nx run website:build-chat-gallery` |
| A2UI | `/docs/galleries/a2ui` | `npx nx run website:build-a2ui-gallery` |
| json-render | `/docs/galleries/json-render` | `npx nx run website:build-render-gallery` |

The docs sidebar and mobile menu share a [gallery tree](src/components/docs/DocsGalleryTree.tsx). Docs search includes the active catalog. The shared [gallery shell](galleries/gallery.tsx) renders the selected framework, preview controls and usage code. Each gallery has a single active example. Guide embeds show every example in the selected catalog. The builds share the Angular linker and design assets. Each library supplies its own components and optional row actions.

Use the shipped styles and public tokens in both frameworks. Keep gallery CSS limited to preview layout, example triggers and app-owned views. Check both themes at phone and desktop widths. A preview should expose the same focus, disabled, hover and selected states a consumer gets after importing the package.

Pass a `usage` function to the shell for every gallery. Return a short Angular template and React JSX expression using public APIs for an app that already has Threadplane set up. The [code panel](galleries/usage.tsx) shows the snippet for the current docs framework. For shared input, return `json` with the original fixture and a hint about the required bindings. Keep it independent of live preview state.

### Chat

Add each name to the right group in [gallery-catalogs.ts](src/lib/gallery-catalogs.ts) and implement the matching cases in [angular.html](chat-gallery/angular.html) and [react.tsx](chat-gallery/react.tsx). Add the matching pair to [snippets.ts](chat-gallery/snippets.ts). Each row links to the selected framework’s public API symbol. Use the alias maps for secondary entry points and examples built with a different public component in the other framework. For example, Angular's `ChatInterruptPanelComponent` maps to a React `ApprovalCard` with four actions. The Angular compiler checks templates during the gallery build. Use `?compare` on the static HTML entry for local parity tests. It mounts both frameworks with independent in-memory sessions and the same scripted replies.

### A2UI

Each example supplies one A2UI message to independent Angular and React sessions. Keep shared fixtures in `a2ui-gallery/examples.ts`. Import experimental views and examples only through the lazy `foundation.tsx` entry. The build checks the Basic dependency graph. The browser tests check requests for both the script and stylesheet.

### json-render

The `render` library uses a sample registry owned by the docs. Define each row's spec in [examples.ts](render-gallery/examples.ts) and implement the registered views in [Angular](render-gallery/angular.ts) and [React](render-gallery/react.tsx). Keep state in the spec so each renderer seeds its own store. For a list, repeat a layout container and bind the child to the item. Angular repeats the container while React repeats its children.

## Add a library

1. Register the library slug in [docs-galleries.json](src/lib/docs-galleries.json). Provide a title, description, path under `/docs/galleries/` and static HTML entry under `public/`. Set `count` and `featured` to the default catalog's component count and a few component names. Use an empty `catalog` for unprefixed fragments. The registry supplies the directory card, docs route, navigation, search result and sitemap entry. The [directory](src/app/docs/galleries/page.tsx) uses a generic icon unless you add a custom preview.
2. Add the ordered groups to [gallery-catalogs.ts](src/lib/gallery-catalogs.ts) and a short description for each component to [descriptions.ts](galleries/descriptions.ts). Build the library's preview independently using the shared gallery shell. The docs route uses `?workspace` and keeps component fragments in the browser address bar. Guides use `?embed` and keep their own URL. Give each example a stable fragment and link back to the relevant framework guides.
3. For a generated preview, declare its Nx inputs, dependencies and output directory. Wire its build into the website's build, dev, serve and relevant end-to-end targets. Ignore generated assets in Git and ESLint.
4. Add `<ComponentGallery library="a2ui" />` with the new key to the matching MDX guides. Link to the full page from the guides and the library's docs landing card. Register new guides in the docs catalog and navigation.
5. Cover both entry points in [the docs browser tests](e2e/docs.spec.ts). Check keyboard navigation, narrow screens, reloadable links, independent state and any optional downloads.
