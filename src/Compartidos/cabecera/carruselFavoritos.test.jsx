import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, createEvent, within } from '@testing-library/react';
import Cabecera from './cabecera.jsx';
import { renderConProviders } from '../../test/renderRuta.jsx';

const FAVORITO = { id: 7, name: 'Gafa Favorita', price: 120, img: 'en proceso', stock: 3 };

// happy-dom ignora pageX en el init del evento (siempre 0), así que se fija a mano
const conPageX = (elemento, tipo, pageX) => {
    const evento = createEvent[tipo](elemento);
    Object.defineProperty(evento, 'pageX', { value: pageX });
    fireEvent(elemento, evento);
};

const abrirCarritoConFavorito = async () => {
    localStorage.setItem('lecco-favoritos', JSON.stringify({ [FAVORITO.id]: FAVORITO }));
    renderConProviders(<Cabecera />);
    fireEvent.click(screen.getByRole('button', { name: /^Carrito/ }));
    const dialogo = screen.getByRole('dialog', { name: 'Tu Carrito' });
    const anadir = await within(dialogo).findByRole('button', { name: 'Añadir' });
    return { dialogo, anadir, pista: anadir.closest('.favoritos-horizontal-list') };
};

describe('Cabecera: carrusel de favoritos en el carrito', () => {
    beforeEach(() => {
        localStorage.clear();
        globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) }));
    });

    it('se arrastra como el carrusel de Inicio y un arrastre no cuenta como clic', async () => {
        const { dialogo, anadir, pista } = await abrirCarritoConFavorito();

        conPageX(pista, 'mouseDown', 300);
        expect(pista).toHaveClass('arrastrando');
        conPageX(pista, 'mouseMove', 200); // 100px: es un arrastre, no un clic
        fireEvent.mouseUp(pista);
        expect(pista).not.toHaveClass('arrastrando');

        fireEvent.click(anadir);
        expect(within(dialogo).getByText('Tu carrito está vacío')).toBeInTheDocument();
    });

    it('un clic sin arrastrar sigue añadiendo el favorito al carrito', async () => {
        const { dialogo, anadir } = await abrirCarritoConFavorito();
        fireEvent.click(anadir);
        expect(within(dialogo).queryByText('Tu carrito está vacío')).toBeNull();
        expect(within(dialogo).getAllByText('Gafa Favorita').length).toBeGreaterThan(1);
    });
});
