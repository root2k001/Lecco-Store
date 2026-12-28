// La API pública de productos pagina (16 por defecto, 50 como máximo).
// El panel necesita el inventario completo, así que recorre todas las páginas.
const POR_PAGINA = 50;

export async function obtenerTodosLosProductos() {
    const pedirPagina = async (pagina) => {
        const res = await fetch(`/api/productos?limit=${POR_PAGINA}&page=${pagina}`);
        if (!res.ok) throw new Error('No se pudieron cargar los productos');
        return res.json();
    };
    const primera = await pedirPagina(1);
    const restantes = Math.max(0, (primera.totalPages || 1) - 1);
    const resto = await Promise.all(Array.from({ length: restantes }, (_, i) => pedirPagina(i + 2)));
    return [primera, ...resto].flatMap(datos => datos.productos || []);
}
