import { createRoot } from 'react-dom/client';
import { Gallery } from '../galleries/gallery';
import { basic, Pair, type Catalog } from './renderers';
import type { Example } from './examples';
import {
  Search,
  PanelTop,
  MousePointerClick,
  TextCursorInput,
  SlidersHorizontal,
  SquareCheck,
  Calendar,
  PanelsTopLeft,
  AppWindow,
  List,
  Columns2,
  Rows2,
  Minus,
  Type,
  Star,
  Image,
  AudioLines,
  Video,
  ToggleRight,
  Tags,
  RectangleEllipsis,
  CircleDot,
  ChevronDown,
  Clock,
  PanelLeft,
  Heart,
  MessageSquare,
  Info,
  Bell,
  LoaderCircle,
} from 'lucide-react';
const symbols: Record<string, typeof Search> = {
  Search,
  Card: PanelTop,
  Button: MousePointerClick,
  TextField: TextCursorInput,
  Slider: SlidersHorizontal,
  CheckBox: SquareCheck,
  Checkbox: SquareCheck,
  ChoicePicker: CircleDot,
  DateTimeInput: Calendar,
  Tabs: PanelsTopLeft,
  Modal: AppWindow,
  List,
  Row: Columns2,
  Column: Rows2,
  Divider: Minus,
  Text: Type,
  Icon: Star,
  Image,
  AudioPlayer: AudioLines,
  Video,
  Switch: ToggleRight,
  Chips: Tags,
  SegmentedButton: RectangleEllipsis,
  RadioButton: CircleDot,
  OptionSelector: ChevronDown,
  Datepicker: Calendar,
  Timepicker: Clock,
  ButtonGroup: PanelLeft,
  IconButton: Heart,
  Dialog: MessageSquare,
  Banner: Info,
  Badge: Bell,
  ProgressIndicator: LoaderCircle,
};

let foundationStyles: Promise<void> | undefined;
async function loadCatalog(name: Catalog['name']) {
  if (name === 'Basic') return basic;
  const [{ foundation }] = await Promise.all([
    import('./foundation'),
    (foundationStyles ??= new Promise<void>((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/a2ui-gallery/foundation.css';
      link.onload = () => resolve();
      link.onerror = () => {
        foundationStyles = undefined;
        link.remove();
        reject(new Error('Unable to load Foundation styles'));
      };
      document.head.append(link);
    })),
  ]);
  return foundation;
}

function usage({ frame }: Example, catalog: Catalog['name']) {
  const id = frame.createSurface.surfaceId;
  const experimental = catalog === 'Foundation';
  const customIcons = frame.createSurface.components?.flatMap((component) =>
    Object.values(component).filter(
      (value) => typeof value === 'string' && value.startsWith('custom:')
    )
  );
  let hint = experimental
    ? 'Enable experimentalFoundation() and apply this message to its configured runtime.'
    : 'Apply this message to your runtime before rendering the surface.';
  if (experimental && customIcons?.length) {
    const names = customIcons.join(', ');
    hint += ` Map ${names} to SVG paths with FOUNDATION_ICONS in Angular or to React elements with FoundationIcons.Provider in React.`;
  }
  return {
    angular: `<a2ui-surface
  [runtime]="runtime"
  surfaceId="${id}"${experimental ? '\n  [catalogs]="extension.catalogs"' : ''}
/>`,
    react: `<A2uiSurface
  runtime={runtime}
  surfaceId="${id}"${experimental ? '\n  catalogs={extension.catalogs}' : ''}
/>`,
    json: { value: frame, hint },
  };
}

const mount = document.getElementById('app');
if (mount)
  createRoot(mount).render(
    <Gallery<Example, Catalog>
      library="a2ui"
      brand={
        <>
          A2UI <b>1.0</b>
        </>
      }
      symbols={symbols}
      initial={basic}
      loadCatalog={loadCatalog}
      Pair={Pair}
      toolbar={(selected, change) => (
        <div className="tabs" role="group" aria-label="Choose catalog">
          <button
            aria-pressed={selected === 'Basic'}
            onClick={() => change('Basic')}
          >
            Basic <span>{basic.examples.length}</span>
          </button>
          <button
            aria-pressed={selected === 'Foundation'}
            onClick={() => change('Foundation')}
          >
            Foundation <span>26</span>
            <span className="exp">Experimental</span>
          </button>
        </div>
      )}
      usage={usage}
    />
  );
