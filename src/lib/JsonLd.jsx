import { serializarJsonLd } from './serializarJsonLd.js';

// Datos estructurados schema.org (los usa Google para resultados enriquecidos).
export default function JsonLd({ datos }) {
    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializarJsonLd(datos) }}
        />
    );
}
