import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useModalAccesible } from './useModalAccesible.js';

function Modal({ onClose }) {
    const ref = useModalAccesible(onClose);
    return (
        <div ref={ref} role="dialog" aria-modal="true" aria-label="Prueba" tabIndex={-1}>
            <button>dentro</button>
        </div>
    );
}

function ConDisparador() {
    const [abierto, setAbierto] = useState(false);
    return (
        <>
            <button onClick={() => setAbierto(true)}>abrir</button>
            {abierto && <Modal onClose={() => setAbierto(false)} />}
        </>
    );
}

describe('useModalAccesible', () => {
    it('Escape llama a onClose', () => {
        const onClose = vi.fn();
        render(<Modal onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('otras teclas no cierran', () => {
        const onClose = vi.fn();
        render(<Modal onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Enter' });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('el foco entra al diálogo al abrir y vuelve al botón que lo abrió al cerrar', () => {
        render(<ConDisparador />);
        const abrir = screen.getByText('abrir');
        abrir.focus();
        fireEvent.click(abrir);
        expect(document.activeElement).toBe(screen.getByRole('dialog'));

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(document.activeElement).toBe(abrir);
    });

    it('deja de escuchar Escape al desmontarse', () => {
        const onClose = vi.fn();
        const { unmount } = render(<Modal onClose={onClose} />);
        unmount();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
    });
});
