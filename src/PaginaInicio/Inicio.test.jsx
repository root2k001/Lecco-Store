import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, createEvent, within } from '@testing-library/react';
import { renderRuta } from '../test/renderRuta.jsx';
import { navegacion } from '../test/navegacion.js';

const productoApi = (id, nombre, extra = {}) => ({
    id, nombre, precio: '249.00', imagen: null, genero: 'unisex', stock: 4,
    descripcion: `Descripción de ${nombre}`, imagenesAdicionales: [], videos: [], ...extra
});

const json = (data, ok = true) => Promise.resolve({
    ok, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});

// Simula la API: sesión sin usuario y los 3 carruseles (general, colección y sale)
const mockFetch = () => vi.fn((url) => {
    if (url.startsWith('/api/usuarios')) return json({ error: 'No autorizado' }, false);
    if (url.includes('sale=true')) return json({ productos: [productoApi(3, 'Gafa Sale', { sale: true })] });
    if (url.includes('coleccion=true')) return json({ productos: [productoApi(2, 'Gafa Colección')] });
    return json({ productos: [productoApi(1, 'Gafa Nueva')] });
});

const renderInicio = () => renderRuta('/');

const detalleAbierto = () => document.querySelector('.detalle-producto-container');

describe('Carruseles de la página de inicio', () => {
    beforeEach(() => {
        localStorage.clear();
        globalThis.fetch = mockFetch();
    });

    it.each([
        ['Nuevos Ingresos', 'Gafa Nueva'],
        ['Sale', 'Gafa Sale']
    ])('al pulsar un producto de "%s" se abre su detalle', async (_carrusel, nombre) => {
        renderInicio();
        const tarjeta = await screen.findByRole('button', { name: `Ver ${nombre}` });
        expect(detalleAbierto()).toBeNull();

        fireEvent.click(tarjeta);

        const detalle = detalleAbierto();
        expect(detalle).not.toBeNull();
        expect(within(detalle).getByRole('heading', { name: nombre })).toBeInTheDocument();
        expect(within(detalle).getByText(/S\/ 249/)).toBeInTheDocument();
        expect(within(detalle).getByText(`Descripción de ${nombre}`)).toBeInTheDocument();
    });

    it('al pulsar un producto del carrusel "Colección" va directo a /Lentes (sin abrir detalle)', async () => {
        renderInicio();
        fireEvent.click(await screen.findByRole('button', { name: 'Ver Gafa Colección' }));
        expect(navegacion.ruta).toBe('/Lentes');
        expect(detalleAbierto()).toBeNull();
    });

    it('las tarjetas de "Encuentra tu estilo" llevan a /Lentes', async () => {
        renderInicio();
        await screen.findByRole('button', { name: 'Ver Gafa Sale' });
        const tarjetas = screen.getAllByRole('link', { name: /Explorar/ });
        expect(tarjetas).toHaveLength(3);
        tarjetas.forEach(t => expect(t.getAttribute('href')).toBe('/Lentes'));
    });

    it('"Encuentra tu estilo" muestra una familia distinta por tarjeta y enlaza a su búsqueda', async () => {
        const conFoto = (id, nombre) => productoApi(id, nombre, { imagen: `https://ejemplo.com/${id}.jpg` });
        const base = globalThis.fetch;
        globalThis.fetch = vi.fn((url) => (url.startsWith('/api/productos?page=1&limit=50')
            ? json({ productos: [conFoto(3, 'Medici 08'), conFoto(1, 'Satie 00'), conFoto(2, 'SATIE 05'), productoApi(4, 'Sinfoto 01'), conFoto(5, 'Lysandra 01')] })
            : base(url)));
        renderInicio();
        await screen.findByRole('heading', { name: 'Satie' });
        const destinos = screen.getAllByRole('link', { name: /Explorar/ }).map(t => t.getAttribute('href'));
        expect(destinos).toEqual(['/Lentes?q=Satie', '/Lentes?q=Medici', '/Lentes?q=Lysandra']);
    });

    it('cada "Ver todos" lleva a la página de su carrusel', async () => {
        renderInicio();
        await screen.findByRole('button', { name: 'Ver Gafa Sale' });
        const destinoDe = (titulo) => within(screen.getByRole('heading', { name: titulo }).parentElement)
            .getByRole('link', { name: 'Ver todos' }).getAttribute('href');

        expect(destinoDe('Nuevos Ingresos')).toBe('/Lentes');
        expect(destinoDe('Colección')).toBe('/Lentes'); // la pestaña Colección ya no existe
        expect(destinoDe('Sale')).toBe('/Sale');
    });

    it('desde el detalle se puede añadir al carrito y cerrarlo', async () => {
        renderInicio();
        fireEvent.click(await screen.findByRole('button', { name: 'Ver Gafa Sale' }));

        fireEvent.click(within(detalleAbierto()).getByText('Añadir al Carrito'));
        expect(JSON.parse(localStorage.getItem('carrito-lecco'))).toMatchObject([{ id: 3, name: 'Gafa Sale', price: 249 }]);

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
        expect(detalleAbierto()).toBeNull();
    });

    it('también se abre con el teclado (Enter)', async () => {
        renderInicio();
        const tarjeta = await screen.findByRole('button', { name: 'Ver Gafa Nueva' });
        fireEvent.keyDown(tarjeta, { key: 'Enter' });
        expect(detalleAbierto()).not.toBeNull();
    });

    it('arrastrar el carrusel no abre el detalle', async () => {
        renderInicio();
        const tarjeta = await screen.findByRole('button', { name: 'Ver Gafa Nueva' });
        const pista = tarjeta.parentElement;

        // happy-dom ignora pageX en el init del evento (siempre 0), así que se fija a mano
        const conPageX = (tipo, pageX) => {
            const evento = createEvent[tipo](pista);
            Object.defineProperty(evento, 'pageX', { value: pageX });
            fireEvent(pista, evento);
        };
        conPageX('mouseDown', 300);
        conPageX('mouseMove', 200); // 100px: es un arrastre, no un clic
        fireEvent.mouseUp(pista);
        fireEvent.click(tarjeta);

        expect(detalleAbierto()).toBeNull();
    });
});
