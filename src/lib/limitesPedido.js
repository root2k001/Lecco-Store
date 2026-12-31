// Mismos topes que el servidor: crear un pedido aparta stock al instante
export const MAX_UNIDADES_PRODUCTO = 10;
export const MAX_UNIDADES_PEDIDO = 20;

export const MENSAJE_MAX_PRODUCTO = `Máximo ${MAX_UNIDADES_PRODUCTO} unidades por producto. Para compras grandes, escríbenos por WhatsApp.`;
export const MENSAJE_MAX_PEDIDO = `Máximo ${MAX_UNIDADES_PEDIDO} unidades por pedido. Para compras grandes, escríbenos por WhatsApp.`;

export const unidadesEnCarrito = (carrito) => carrito.reduce((n, item) => n + item.quantity, 0);

export const topeCantidadProducto = (item) => {
    const stock = item.stock !== undefined ? item.stock : Infinity;
    return Math.min(stock, MAX_UNIDADES_PRODUCTO);
};

export const mensajeTopeCantidad = (item, carrito) => {
    if (unidadesEnCarrito(carrito) >= MAX_UNIDADES_PEDIDO) return MENSAJE_MAX_PEDIDO;
    const stock = item.stock !== undefined ? item.stock : Infinity;
    if (item.quantity >= stock) return 'No hay más stock disponible';
    if (item.quantity >= MAX_UNIDADES_PRODUCTO) return MENSAJE_MAX_PRODUCTO;
    return null;
};

export const carritoSuperaLimites = (carrito) => {
    if (unidadesEnCarrito(carrito) > MAX_UNIDADES_PEDIDO) return MENSAJE_MAX_PEDIDO;
    if (carrito.some(item => item.quantity > MAX_UNIDADES_PRODUCTO)) return MENSAJE_MAX_PRODUCTO;
    return null;
};
