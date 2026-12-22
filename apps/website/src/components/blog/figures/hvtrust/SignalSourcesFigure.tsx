import { Figure } from '../Figure';
import { hvtrustScenario } from './scenario';

/**
 * Figure 2 of the HVTrust post: each signal, the file in this repository
 * that produces it, and how a reader checks it. A server component: it is a
 * structure to read, so it ships no JavaScript.
 */
export function SignalSourcesFigure() {
  return (
    <Figure
      number={2}
      width="wide"
      caption="Every signal behind the grade starts in a file you can read, and each one has a check you can run without asking us."
    >
      <ul className="blog-hvtrust-sources">
        {hvtrustScenario.sources.map((source) => (
          <li key={source.signal} className="blog-hvtrust-source">
            <p className="blog-hvtrust-source-signal">{source.signal}</p>
            <p className="blog-hvtrust-source-file">
              <code>{source.file}</code>
            </p>
            <p className="blog-hvtrust-source-evidence">
              <code>{source.evidence}</code>
            </p>
            <p className="blog-hvtrust-source-what">{source.what}</p>
            <p className="blog-hvtrust-source-check">
              <a href={source.href}>{source.check}</a>
            </p>
          </li>
        ))}
      </ul>
    </Figure>
  );
}
