import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { go, useRoute, useSettings, useTheme } from '../ui/hooks';
import { ErrorBoundary, UiProvider } from '../ui/kit';
import { Backup, SettingsPage } from '../ui/pages/Data';
import { Search } from '../ui/pages/Search';
import { TabsPage } from '../ui/pages/Tabs';
import { Collections, Vault } from '../ui/pages/Vault';
import { Focus, Overview, SnapshotsPage, WorkspaceDetail, Workspaces } from '../ui/pages/Workspaces';
import '../ui/styles.css';

const NAV = [['overview', 'Overview'], ['workspaces', 'Workspaces'], ['tabs', 'Tab manager'], ['vault', 'Resource vault'], ['collections', 'Collections'], ['search', 'Search'], ['snapshots', 'Snapshots'], ['backup', 'Backup & restore'], ['settings', 'Settings']] as const;

function App() {
  const [page, id] = useRoute();
  const settings = useSettings();
  useTheme(settings.theme);
  if (page === 'focus') return <main className="orbit mx-auto min-h-screen max-w-3xl p-6"><Focus id={id} /></main>;
  return (
    <div className="orbit flex min-h-screen flex-col md:flex-row" onKeyDown={(e) => {
      if (e.key === '/' && !(e.target as HTMLElement).matches('input, textarea, select')) { e.preventDefault(); go('search'); }
    }}>
      <nav aria-label="Main" className="shrink-0 border-b border-line p-3 md:w-56 md:border-r md:border-b-0 md:p-4">
        <p className="mb-1 text-xl font-bold tracking-widest"><span className="text-accent-text">NEX</span><span className="text-cyan">US</span></p>
        <p className="mb-4 hidden text-xs text-muted md:block">Your browser. Your knowledge. Your workspace.</p>
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {NAV.map(([key, label]) => {
            const active = page === key || (page === 'workspace' && key === 'workspaces');
            return <li key={key}><a href={`#/${key}`} aria-current={active ? 'page' : undefined} className={`block rounded-lg px-3 py-1.5 ${active ? 'bg-accent text-white' : 'text-muted hover:bg-raised hover:text-text'}`}>{label}</a></li>;
          })}
        </ul>
      </nav>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <ErrorBoundary key={`${page}/${id}`}>
          {page === 'workspaces' ? <Workspaces />
            : page === 'workspace' ? <WorkspaceDetail id={id} />
            : page === 'tabs' ? <TabsPage />
            : page === 'vault' ? <Vault />
            : page === 'collections' ? <Collections />
            : page === 'search' ? <Search />
            : page === 'snapshots' ? <SnapshotsPage />
            : page === 'backup' ? <Backup />
            : page === 'settings' ? <SettingsPage />
            : <Overview />}
        </ErrorBoundary>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><UiProvider><App /></UiProvider></StrictMode>);
