import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToastProvider, useToast } from './ToastContext';

function Lanzador() {
    const { addToast } = useToast();
    return <button onClick={() => { addToast('uno'); addToast('dos', 'error'); }}>lanzar</button>;
}

describe('Avisos (toasts)', () => {
    it('dos avisos lanzados en el mismo instante se muestran ambos y se cierran por separado', () => {
        render(<ToastProvider><Lanzador /></ToastProvider>);
        fireEvent.click(screen.getByText('lanzar'));
        expect(screen.getByText('uno')).toBeInTheDocument();
        expect(screen.getByText('dos')).toBeInTheDocument();

        fireEvent.click(screen.getAllByLabelText('Cerrar aviso')[0]);
        expect(screen.queryByText('uno')).not.toBeInTheDocument();
        expect(screen.getByText('dos')).toBeInTheDocument();
    });

    it('useToast sin proveedor no rompe el componente', () => {
        render(<Lanzador />);
        expect(() => fireEvent.click(screen.getByText('lanzar'))).not.toThrow();
    });
});
