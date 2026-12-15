import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import App from './App';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Quickwright could not find its root element.');

createRoot(rootEl).render(<App />);
