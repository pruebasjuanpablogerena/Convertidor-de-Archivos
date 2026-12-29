import { createRoot } from 'react-dom/client';
import { lazy, StrictMode, Suspense } from 'react';
import { isRouteLink } from './core/techLink';
import { loadCompanyData } from './core/companyData';
import './index.css';

// Enlace de ruta del técnico (#ruta=…): solo su pantalla para el celular, sin el resto de la app.
const TechRouteView = lazy(() => import('./components/TechRouteView').then((m) => ({ default: m.TechRouteView })));
const techLink = isRouteLink(window.location.hash);
window.addEventListener('hashchange', () => {
  if (isRouteLink(window.location.hash) !== techLink) window.location.reload();
});

// La sección de Broadsign se retiró: se borra el reporte que hubiera quedado guardado en este navegador.
try {
  localStorage.removeItem('bqc.broadsign.v1');
  indexedDB.deleteDatabase('broadcastqc');
} catch {
  /* sin almacenamiento */
}

// Los datos de la empresa (clientes, pantallas) se leen antes de cargar la app: la app arma la lista de clientes
// al cargarse. Sin datos arranca vacía.
const root = createRoot(document.getElementById('root')!);
if (techLink)
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <TechRouteView />
      </Suspense>
    </StrictMode>,
  );
else
  void loadCompanyData()
    .then(() => import('./App'))
    .then(({ default: App }) =>
      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      ),
    );
