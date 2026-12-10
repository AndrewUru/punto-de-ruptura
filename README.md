# Punto de ruptura

Simulador 3D de destrucción para el navegador. Una nave espacial, un cohete y un caza hechos de miles de piezas unidas entre sí que se fragmentan según dónde y cómo los golpeas.

## Qué hace

- **Tres aeronaves**, de 1.500 a 10.000 piezas cada una, con estructura interna: cuadernas, largueros, depósitos, turbinas, toberas.
- **Fractura por enlaces:** cada pieza está unida a sus vecinas con una resistencia propia. Al romperse se separan en cuerpos rígidos que pueden seguir partiéndose.
- **Depósitos** que explotan al dañarse y provocan reacciones en cadena.
- **Armas:** misil, cañón, láser (cortar arrastrando), asteroide, calor de reentrada, caída y disolver.
- **Dos escenarios:** órbita y campo de pruebas con gravedad y suelo.
- **Tiempo:** cámara lenta hasta 1/20 y rebobinado.
- **Estado por componente** e integridad global.

## Estructura

| Archivo | Contenido |
|---|---|
| `src/build.js` | Generador de geometría: superficies rotas en celdas de Voronoi, prismas, alas, fuselajes, enlaces |
| `src/vehicles.js` | Definición de la nave, el cohete y el caza |
| `src/sim.js` | Física: cuerpos rígidos, enlaces que se rompen, explosiones, impactos, suelo |
| `src/main.js` | Render con Three.js (una sola llamada de dibujo, posiciones en textura), partículas, interfaz |
| `src/page.html` | Página e interfaz |
| `src/mk.mjs` | Junta todo en un único `docs/index.html` |
| `docs/index.html` | Versión compilada, lista para abrir o publicar en GitHub Pages |

## Uso

```bash
npm run build     # regenera docs/index.html
npm run serve     # sirve docs/ en local
```

Three.js 0.160 se carga desde jsDelivr, así que no hace falta instalar nada para jugar. Para publicarlo, activa GitHub Pages con la carpeta `docs/` de la rama `main`.

## Límites actuales

- Los fragmentos chocan con el suelo pero no entre sí.
- Las piezas se separan, pero el metal no se deforma.
- La física busca verse creíble; no es un cálculo de ingeniería.
