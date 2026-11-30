// Serializa datos schema.org para insertarlos dentro de <script type="application/ld+json">.
// Se escapa "<" como la secuencia de texto < (sigue siendo JSON válido) para que el
// contenido (p. ej. un nombre de producto con "</script>") no pueda cerrar la etiqueta.
// Ojo: en JS '<' ya es "<"; hace falta '\\u003c' para escribir la secuencia literal.
export const serializarJsonLd = (datos) => JSON.stringify(datos).replace(/</g, '\\u003c');
