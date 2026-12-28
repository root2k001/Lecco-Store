import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { serializarJsonLd } from './serializarJsonLd.js';
import JsonLd from './JsonLd.jsx';

// Un nombre de producto lo escribe el admin: no puede cerrar la etiqueta <script> del JSON-LD.
describe('JSON-LD seguro', () => {
    const malicioso = { '@type': 'Product', name: 'Gafa</script><script>alert(1)</script>' };

    it('escapa "<" como \\u003c y sigue siendo JSON válido con el mismo contenido', () => {
        const texto = serializarJsonLd(malicioso);
        expect(texto).not.toContain('<');
        expect(texto).toContain('\\u003c/script>');
        expect(JSON.parse(texto)).toEqual(malicioso);
    });

    it('el HTML renderizado contiene una sola etiqueta </script> (la propia)', () => {
        const html = renderToStaticMarkup(<JsonLd datos={malicioso} />);
        expect(html.match(/<\/script>/gi)).toHaveLength(1);
        expect(html.startsWith('<script type="application/ld+json">')).toBe(true);
    });
});
