# Punto de ruptura

Simulador 3D de destrucción para el navegador. Una nave espacial, un cohete y un caza hechos de miles de piezas unidas entre sí que se fragmentan según dónde y cómo los golpeas.

## Qué hace

- **Cinco aeronaves**: una nave, un caza y tres cohetes (uno genérico, el Falcon 9 y la Soyuz), de 1.500 a 10.000 piezas cada una, con estructura interna: cuadernas, largueros, depósitos, turbinas, toberas.
- **Fractura por enlaces:** cada pieza está unida a sus vecinas con una resistencia propia. Al romperse se separan en cuerpos rígidos que pueden seguir partiéndose.
- **Depósitos** que explotan al dañarse y provocan reacciones en cadena.
- **Armas:** misil, cañón, láser (cortar arrastrando), asteroide, calor de reentrada, caída y disolver.
- **Dos escenarios:** órbita y campo de pruebas con gravedad y suelo.
- **Tiempo:** cámara lenta hasta 1/20 y rebobinado.
- **Estado por componente** e integridad global.
- **Modo pilotar** para todas las aeronaves, con joystick táctil, acelerador y teclado (W/S morro, A/D alabeo, Q/E guiñada, Mayús/Ctrl empuje):
  - **Caza:** sustentación según la velocidad, entrada en pérdida por debajo de 90 km/h; si pierde un ala, alabea solo.
  - **Nave:** flota en el campo de pruebas; en órbita vuela sin rozamiento, en seis grados de libertad.
  - **Cohetes:** despegan desde la plataforma y separan sus etapas con Espacio: aceleradores o bloques laterales, etapas inferiores y cofia. Al abrir la cofia, el satélite sigue unido a la última etapa y a su motor.
  - El empuje y el control dependen de las piezas que siguen unidas: perder motores, alas o la cabina se nota.
  - Rocas en el desierto y un campo de asteroides en órbita contra los que estrellarse.

## Estructura

| Archivo | Contenido |
|---|---|
| `src/build.js` | Generador de geometría: superficies rotas en celdas de Voronoi, prismas, alas, fuselajes, enlaces |
| `src/vehicles.js` | La nave y el caza, y los cohetes descritos con datos (etapas, motores, aceleradores, cofia) más el constructor común que los arma |
| `src/sim.js` | Física: cuerpos rígidos, enlaces que se rompen, explosiones, impactos, suelo, obstáculos |
| `src/pilot.js` | Pilotaje: empuje, sustentación, mandos y separación de etapas |
| `tests/` | Pruebas sin navegador: cada cohete se construye, despega entero y suelta en cada paso lo que debe |
| `src/main.js` | Render con Three.js (una sola llamada de dibujo, posiciones en textura), partículas, interfaz |
| `src/page.html` | Página e interfaz |
| `src/mk.mjs` | Junta todo en un único `docs/index.html` |
| `docs/index.html` | Versión compilada, lista para abrir o publicar en GitHub Pages |

## Uso

```bash
npm run build     # regenera docs/index.html
npm run serve     # sirve docs/ en local
npm test          # pruebas de los cohetes (Node 22 o superior)
```

Three.js 0.160 se carga desde jsDelivr, así que no hace falta instalar nada para jugar. Para publicarlo, activa GitHub Pages con la carpeta `docs/` de la rama `main`.

## Añadir un cohete

Un cohete es un objeto de datos en `src/vehicles.js` (mira `FALCON9` o `SOYUZ`) que se registra en `VEH` con `rocketVeh(...)`. Se describe de arriba abajo, con cotas a lo largo del eje y perfiles `[[z, radio], ...]`:

- `fairing`: el perfil de la cofia. El satélite y su adaptador se colocan solos.
- `stages`: las etapas, empezando por la que se queda con la carga. Cada una tiene su perfil, depósitos, motores (en corona, con uno central o una sola tobera de vacío), y opcionalmente interetapa (lisa con aletas de rejilla o de celosía), tuberías y patas de aterrizaje.
- `boosters`: los aceleradores o bloques laterales, repartidos alrededor de la etapa inferior.

Los pasos de separación, las toberas, el empuje de cada motor, la altura sobre la plataforma y la distancia de la cámara se deducen de esa descripción. Después de añadir uno, `npm test` comprueba que se construye, aguanta en la plataforma, despega entero y separa bien cada etapa.

## Límites actuales

- Los fragmentos chocan con el suelo pero no entre sí.
- Las piezas se separan, pero el metal no se deforma.
- La física busca verse creíble; no es un cálculo de ingeniería.
