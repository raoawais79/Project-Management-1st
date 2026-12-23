import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ExportProvider } from './components/ExportProvider.tsx';
import { FirebaseAuthProvider } from './components/FirebaseAuthProvider.tsx';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <FirebaseAuthProvider>
      <ExportProvider>
        <App />
      </ExportProvider>
    </FirebaseAuthProvider>
  </FirebaseErrorBoundary>
);
