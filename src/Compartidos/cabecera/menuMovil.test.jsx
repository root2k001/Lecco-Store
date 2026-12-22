import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { renderRuta } from '../../test/renderRuta.jsx';

const json = (data, ok = true) => Promise.resolve({
    ok, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});

describe('Menú móvil', () => {
    beforeEach(() => {
        localStorage.clear();
        globalThis.fetch = vi.fn((url) => (url.startsWith('/api/usuarios')
            ? json({ error: 'No autorizado' }, false)
            : json({ productos: [] })));
    });

    it('abre a pantalla completa con la opción Cuenta y se cierra al pulsarla', async () => {
        renderRuta('/Lentes');
        const boton = await screen.findByRole('button', { name: 'Menú' });
        const menu = document.querySelector('.navigation');
        expect(within(menu).queryByText('Cuenta')).toBeNull();

        fireEvent.click(boton);
        expect(boton).toHaveAttribute('aria-expanded', 'true');
        expect(menu).toHaveClass('nav-abierto');

        fireEvent.click(within(menu).getByText('Cuenta'));
        expect(menu).not.toHaveClass('nav-abierto');
        expect(screen.getByRole('button', { name: 'Menú' })).toBeInTheDocument();
    });
});
