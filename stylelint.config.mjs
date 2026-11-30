// Lint de CSS: solo reglas que detectan errores reales (propiedades inválidas o duplicadas,
// selectores repetidos, bloques vacíos, keyframes desconocidas...). No impone estilo.
/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-recommended'],
  ignoreFiles: ['.next/**', 'out/**', 'dist/**', 'backend/**', 'node_modules/**'],
  rules: {
    // Hay 19 casos heredados de especificidad descendente en hojas globales; se corregirán al
    // migrar esas hojas a CSS Modules. Mientras tanto no bloquean el lint.
    'no-descending-specificity': null,
    // CSS Modules: :global / composes
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global', 'local'] }],
    'property-no-unknown': [true, { ignoreProperties: ['composes'] }],
  },
};
