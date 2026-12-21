const properties = [
  '--workspace-viewport-height',
  '--workspace-viewport-page-top',
  '--workspace-viewport-offset-top',
] as const;

interface Binding {
  users: number;
  dispose(): void;
}

const bindings = new WeakMap<Document, Binding>();

/** Share parent geometry without rerendering or reaching into runtime frames. */
export function acquireWorkspaceViewport(document: Document): () => void {
  const view = document.defaultView;
  const viewport = view?.visualViewport;
  if (!view || !viewport) return () => undefined;
  let binding = bindings.get(document);
  if (!binding) {
    const style = document.documentElement.style;
    const previous = properties.map((name) => ({
      value: style.getPropertyValue(name),
      priority: style.getPropertyPriority(name),
    }));
    let initialHeight: number | undefined;
    let written: string[] | undefined;
    const update = () => {
      // Browser zoom owns its layout; only keyboard/browser chrome changes fit.
      if (viewport.scale !== 1) return;
      const { height, offsetTop } = viewport;
      const pageTop = viewport.pageTop ?? view.scrollY + offsetTop;
      // Writing inherited properties on html restyles the entire article.
      // Keep the CSS defaults when the first layout already fits. Once we
      // write a value (e.g. for the keyboard), always restore it on resize.
      if (
        !written &&
        height === initialHeight &&
        pageTop === 0 &&
        offsetTop === 0 &&
        previous.every(({ value }) => !value) &&
        view.CSS?.supports('height', '100dvh')
      ) return;
      const values = [`${height}px`, `${pageTop}px`, `${offsetTop}px`];
      if (written && values.every((value, index) => value === written?.[index]))
        return;
      written = values;
      properties.forEach((name, index) =>
        style.setProperty(name, values[index])
      );
    };
    // CSS supplies 100dvh until layout. Reading visualViewport during the
    // shell commit forces the browser to lay out the entire article twice.
    const initialLayout = view.ResizeObserver
      ? new view.ResizeObserver(([entry]) => {
          initialLayout?.disconnect();
          initialHeight = entry.contentRect.height;
          update();
        })
      : null;
    if (initialLayout) initialLayout.observe(document.documentElement);
    else update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    view.addEventListener('scroll', update);
    binding = {
      users: 0,
      dispose() {
        initialLayout?.disconnect();
        viewport.removeEventListener('resize', update);
        viewport.removeEventListener('scroll', update);
        view.removeEventListener('scroll', update);
        properties.forEach((name, index) => {
          // Preserve a host's subsequent explicit override, including priority.
          if (
            !written ||
            style.getPropertyValue(name) !== written[index] ||
            style.getPropertyPriority(name) !== ''
          )
            return;
          const saved = previous[index];
          if (saved.value) style.setProperty(name, saved.value, saved.priority);
          else style.removeProperty(name);
        });
      },
    };
    bindings.set(document, binding);
  }
  const owned = binding;
  owned.users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--owned.users === 0) {
      owned.dispose();
      bindings.delete(document);
    }
  };
}
