// Optimiza imágenes de Cloudinary: formato moderno (WebP/AVIF), calidad automática
// y ancho máximo (c_limit nunca agranda). Otras URLs se devuelven tal cual.
const MARCA = '/image/upload/';

export function imagenOptimizada(url, ancho = 800) {
    if (typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes(MARCA)) return url;
    const [base, resto] = url.split(MARCA);
    // Ya trae transformaciones (el primer segmento no es la versión v123 ni la carpeta)
    if (/^[a-z]{1,3}_[^/]*,|^(f|q|w|c)_/.test(resto)) return url;
    return `${base}${MARCA}f_auto,q_auto,c_limit,w_${ancho}/${resto}`;
}

// Anchos usados en la tienda (el doble del tamaño en pantalla, para pantallas retina)
export const ANCHO = { miniatura: 200, tarjeta: 600, detalle: 1200, banner: 1600 };
