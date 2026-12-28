import { describe, it, expect, vi, afterEach } from 'vitest';
import { obtenerTodosLosProductos } from './productosAdmin.js';

const json = (data, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(data) });

describe('obtenerTodosLosProductos', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('recorre todas las páginas de la API (que devuelve 16 por defecto y 50 como máximo)', async () => {
        const fetchMock = vi.fn((url) => {
            const pagina = Number(new URL(url, 'http://x').searchParams.get('page'));
            return json({ productos: [{ id: pagina * 10 }, { id: pagina * 10 + 1 }], totalPages: 3 });
        });
        vi.stubGlobal('fetch', fetchMock);

        const productos = await obtenerTodosLosProductos();
        expect(productos.map(p => p.id)).toEqual([10, 11, 20, 21, 30, 31]);
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            '/api/productos?limit=50&page=1', '/api/productos?limit=50&page=2', '/api/productos?limit=50&page=3'
        ]);
    });

    it('con una sola página hace una sola petición', async () => {
        const fetchMock = vi.fn(() => json({ productos: [{ id: 1 }], totalPages: 1 }));
        vi.stubGlobal('fetch', fetchMock);
        expect(await obtenerTodosLosProductos()).toEqual([{ id: 1 }]);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('si la API falla, lanza un error en vez de mostrar un inventario incompleto', async () => {
        vi.stubGlobal('fetch', vi.fn(() => json({ error: 'x' }, false)));
        await expect(obtenerTodosLosProductos()).rejects.toThrow('No se pudieron cargar los productos');
    });
});
