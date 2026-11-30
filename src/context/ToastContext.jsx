'use client';

import { createContext, useState, useContext, useCallback, useMemo } from 'react';
import './Toast.css';

const ToastContext = createContext(null);
let contadorToasts = 0;

// Sin proveedor (p. ej. un componente renderizado aislado) no se rompe: los avisos se ignoran
const SIN_PROVEEDOR = { addToast: () => {} };
export const useToast = () => useContext(ToastContext) ?? SIN_PROVEEDOR;

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((mensaje, tipo = 'success') => {
    // Id único aunque se lancen dos avisos en el mismo milisegundo (Date.now() se repetía)
    const id = `${Date.now()}-${++contadorToasts}`;
    setToasts(prev => [...prev, { id, mensaje, tipo }]);

    setTimeout(() => {
      setToasts(prev => prev.filter(toast => toast.id !== id));
    }, 3000);
  }, []);

  const removeToast = (id) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  };

  // Valor estable: mostrar/ocultar un toast no re-renderiza a todos los consumidores
  const valor = useMemo(() => ({ addToast }), [addToast]);

  return (
    <ToastContext.Provider value={valor}>
      {children}
      
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map(toast => (
          <div key={toast.id} className={`toast-notification toast-${toast.tipo}`}>
            <div className="toast-icon">
              {toast.tipo === 'success' && '✓'}
              {toast.tipo === 'error' && '✕'}
              {toast.tipo === 'info' && 'i'}
            </div>
            <p>{toast.mensaje}</p>
            <button className="toast-close" onClick={() => removeToast(toast.id)} aria-label="Cerrar aviso">✕</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
