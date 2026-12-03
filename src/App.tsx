import { useEffect, useState } from 'react';
import { Home } from './site/home/Home';
import { UnderConstruction } from './site/UnderConstruction';
import { Solutions, SolutionPage } from './site/solutions/Solutions';
import { solutionAt } from './site/solutions/data';
import { isOwnPage, onRoute } from './site/sitemap';

export function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => onRoute(() => setPath(window.location.pathname)), []);
  if (path === '/' || path === '') return <Home />;
  if (path === '/solutions' || path === '/solutions/') return <Solutions />;
  const sol = solutionAt(path);
  if (sol) return <SolutionPage key={sol.id} s={sol} />;
  // the Modular page is its own entry (modular/index.html)
  if (isOwnPage(path)) { window.location.replace('/modular/' + window.location.search + window.location.hash); return null; }
  return <UnderConstruction path={path} />;
}
