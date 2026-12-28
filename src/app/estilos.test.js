import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

// Integridad de las hojas de estilo: evita roturas de build y choques silenciosos en la cascada.
const SRC = resolve(__dirname, '..');

const archivos = (dir, filtro) => readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta, filtro);
    return filtro(ruta) ? [ruta] : [];
});

const codigo = archivos(SRC, (f) => /\.(jsx?|mjs)$/.test(f) && !/\.test\./.test(f));
const hojas = archivos(SRC, (f) => f.endsWith('.css'));
const rel = (f) => relative(SRC, f);

describe('Hojas de estilo', () => {
    it('todo import de CSS apunta a un archivo que existe (con las mayúsculas exactas)', () => {
        const rotos = [];
        for (const f of codigo) {
            for (const [, ruta] of readFileSync(f, 'utf8').matchAll(/import\s+(?:\w+\s+from\s+)?['"]([^'"]+\.css)['"]/g)) {
                const destino = resolve(dirname(f), ruta);
                // existsSync no distingue mayúsculas en macOS/Windows; Linux (Vercel/Docker) sí
                const enDirectorio = existsSync(dirname(destino)) && readdirSync(dirname(destino)).includes(destino.split(/[\\/]/).pop());
                if (!enDirectorio) rotos.push(`${rel(f)} → ${ruta}`);
            }
        }
        expect(rotos).toEqual([]);
    });

    it('no hay @keyframes con el mismo nombre en dos hojas (la última en cargarse pisaría a la otra)', () => {
        const vistos = new Map();
        const repetidos = [];
        for (const f of hojas.filter((h) => !h.endsWith('.module.css'))) {
            for (const [, nombre] of readFileSync(f, 'utf8').matchAll(/@keyframes\s+([\w-]+)/g)) {
                if (vistos.has(nombre)) repetidos.push(`${nombre}: ${vistos.get(nombre)} y ${rel(f)}`);
                else vistos.set(nombre, rel(f));
            }
        }
        expect(repetidos).toEqual([]);
    });

    it('toda animación usada en CSS global tiene su @keyframes definido', () => {
        const css = hojas.map((f) => readFileSync(f, 'utf8')).join('\n');
        const definidas = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
        const usadas = [...css.matchAll(/animation(?:-name)?\s*:\s*([\w-]+)/g)]
            .map((m) => m[1])
            .filter((n) => !['none', 'inherit', 'initial', 'unset'].includes(n));
        expect(usadas.filter((n) => !definidas.has(n))).toEqual([]);
    });

    it('los tokens de color usados están definidos en index.css', () => {
        const index = readFileSync(join(SRC, 'index.css'), 'utf8');
        const definidos = new Set([...index.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
        const css = hojas.map((f) => readFileSync(f, 'utf8')).join('\n');
        const usados = new Set([...css.matchAll(/var\((--color-[\w-]+)/g)].map((m) => m[1]));
        expect([...usados].filter((v) => !definidos.has(v))).toEqual([]);
    });
});
