import { createRoot } from 'react-dom/client';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('RouteLens mount point is missing.');

createRoot(root).render(
  <main className="p-8">
    <h1 className="text-2xl font-semibold">RouteLens</h1>
    <p>Inspect a Next.js App Router project.</p>
  </main>,
);
