# Pipeline de Eventos

Aplicación web 100% estática para gestionar una línea de tiempo cronológica compartida, pensada para ejecutarse localmente desde `index.html` o desde una carpeta sincronizada con OneDrive.

No usa frameworks, backend ni build tools. Todo está implementado con `HTML`, `CSS` y `JavaScript` vanilla.

## Resumen corto para GitHub

`Pipeline de Eventos` es una app estática para registrar hitos, evidencias y documentos en una línea de tiempo visual, con soporte para imágenes, video, audio, PDF y Word.

Está orientada a equipos que necesitan compartir un historial de eventos sin depender de backend, base de datos ni despliegues complejos. Se puede abrir directamente desde `index.html`, trabajar con una carpeta local o sincronizada, y mantener un flujo de uso simple tanto en escritorio como en mobile.

## Objetivo

Este proyecto permite registrar, visualizar y organizar eventos en una línea de tiempo con soporte para adjuntos, edición local y un flujo alternativo para navegadores sin acceso directo al sistema de archivos.

Está diseñado para escenarios donde varias personas consultan o actualizan un mismo `events.json` desde una carpeta compartida.

## Características actuales

- Línea de tiempo cronológica con orden ascendente o descendente.
- Búsqueda por texto en título y descripción.
- Búsqueda insensible a tildes y diacríticos.
- Filtro por eventos favoritos mediante switch.
- Creación, edición y eliminación individual de eventos.
- Eliminación masiva de todos los eventos con confirmación.
- Campo opcional de hora aproximada, usado también en el orden cronológico.
- Soporte para eventos sin adjuntos.
- Soporte para favoritos con icono de estrella y borde visual destacado.
- Botón flotante para agregar eventos.
- Botones flotantes para ir al inicio y al final de la página.
- Footer responsive listo para publicación.

## Casos de uso recomendados

- Seguimiento de proyectos o hitos operativos.
- Registro cronológico de incidentes, hallazgos o auditorías.
- Bitácoras compartidas en carpetas de OneDrive o repositorios internos.
- Consolidación de evidencias multimedia en una sola vista.

## Soporte de adjuntos

Cada evento puede incluir cero, uno o varios adjuntos.

Tipos soportados:

- Imágenes: `jpg`, `jpeg`, `png`
- Documentos: `pdf`, `doc`, `docx`
- Video: `mp4`, `webm`, `mov`, `m4v`
- Audio: `mp3`, `wav`, `ogg`, `m4a`, `aac`

Comportamiento actual:

- Varias imágenes por evento, con carrusel en la tarjeta.
- Galería ampliada en popup para imágenes.
- Zoom `+`, `-` y restablecer en la vista ampliada.
- Reproductor de audio embebido directamente en la tarjeta del evento.
- Visualización de PDF en popup.
- Visualización de archivos Word en popup mediante `Mammoth.js` cargado desde CDN.
- Organización automática de adjuntos en subcarpetas dentro de `assets/`.

## Modos de funcionamiento

La aplicación detecta automáticamente el modo según el navegador.

### 1. Modo edición directa

Disponible en navegadores con soporte para `File System Access API`, como Chrome y Edge en escritorio.

Permite:

- seleccionar la carpeta raíz del proyecto,
- leer y escribir `data/events.json` directamente,
- guardar adjuntos dentro de `assets/`,
- recordar la carpeta seleccionada usando `IndexedDB`,
- cambiar la carpeta en cualquier momento,
- detectar conflictos básicos antes de sobrescribir el JSON.

### 2. Modo solo lectura / descarga

Usado cuando el navegador no soporta `showDirectoryPicker()` o cuando se trabaja en entornos más limitados.

Permite:

- cargar `events.json` por `fetch` o por selección manual,
- editar los eventos en memoria,
- descargar el `events.json` actualizado,
- descargar adjuntos pendientes para copiarlos manualmente a la carpeta `assets/`.

## Estructura del proyecto

```text
Pipeline.Local/
├─ index.html
├─ css/
│  └─ styles.css
├─ js/
│  └─ app.js
├─ data/
│  └─ events.json
└─ assets/
   ├─ Documentos/
   ├─ Imagenes/
   ├─ videos/
   └─ audios/
```

También se incluye una carpeta `docs/` pensada para complementar la documentación del repositorio con ejemplos y futuras capturas:

```text
docs/
├─ examples/
│  ├─ events-sample-basic.json
│  └─ events-sample-multimedia.json
└─ screenshots/
   └─ README.md
```

## Modelo de datos

El archivo `data/events.json` usa esta estructura:

```json
{
  "events": [
    {
      "id": "uuid",
      "date": "2026-08-19",
      "time": "14:30",
      "title": "Título del evento",
      "description": "Descripción del evento",
      "favorite": true,
      "attachments": [
        {
          "fileName": "evidencia-01.jpg",
          "fileType": "image",
          "filePath": "assets/Imagenes/evidencia-01.jpg"
        }
      ]
    }
  ]
}
```

Notas:

- `time` es opcional.
- `favorite` es booleano.
- `attachments` puede estar vacío o no existir.
- El proyecto mantiene compatibilidad con estructuras antiguas que usaban `attachment` en singular.

## Uso local

### Opción recomendada

1. Abre `index.html` en Chrome o Edge.
2. Usa el botón para elegir la carpeta del proyecto.
3. Trabaja normalmente desde la interfaz.

### Opción alternativa

1. Abre `index.html` desde cualquier navegador.
2. Carga manualmente `events.json` si el navegador no permite acceso directo.
3. Haz tus cambios.
4. Descarga el JSON actualizado y reemplázalo en `data/events.json`.
5. Si agregaste adjuntos, copia también los archivos descargados a la subcarpeta correspondiente dentro de `assets/`.

## Ejemplos incluidos

Se agregaron dos ejemplos de referencia para documentar el modelo de datos y mostrar usos más reales del proyecto:

- `docs/examples/events-sample-basic.json`
  Un ejemplo sencillo con eventos de texto, favoritos y una imagen.

- `docs/examples/events-sample-multimedia.json`
  Un ejemplo más completo con imágenes múltiples, audio, PDF y video.

Estos archivos no reemplazan a `data/events.json`; sirven como documentación y como base para futuras pruebas o demos.

## Interfaz

La UI actual incluye:

- barra de estado con modo activo, ruta actual, cambio de carpeta y borrado total,
- buscador, switch de favoritos y selector de orden en una sola fila responsiva,
- tarjetas de evento con acciones de editar, eliminar, favorito y vista ampliada,
- modales para formulario, confirmaciones, conflictos y visor de adjuntos,
- diseño mobile-first adaptado a desktop.

## Capturas sugeridas para el repositorio

Para que el repositorio se vea más profesional en GitHub, la recomendación es subir al menos estas dos capturas:

1. Vista general de la línea de tiempo con filtros visibles.
2. Vista de detalle con lightbox, carrusel o visor de documento.

La guía de nombres y uso quedó documentada en `docs/screenshots/README.md`.

Cuando agregues las imágenes, puedes insertarlas en este README con un bloque como este:

```md
## Capturas

![Vista general](docs/screenshots/timeline-overview.png)
![Visor de adjuntos](docs/screenshots/attachment-viewer.png)
```

## Publicación en GitHub

Si vas a subir este proyecto a GitHub:

- no necesitas compilar nada,
- basta con subir la estructura completa del proyecto,
- conserva la carpeta `assets/` aunque esté vacía,
- conserva `data/events.json` aunque inicialmente no tenga eventos.

Si deseas que otros usuarios lo descarguen y lo usen localmente, basta con clonar o descargar el repositorio y abrir `index.html`.

## Consideraciones importantes

- La experiencia completa de edición directa depende del soporte del navegador para `File System Access API`.
- En `file://`, algunos navegadores limitan `fetch`, por eso existe la carga manual del JSON como respaldo.
- La detección de conflictos es básica y está pensada para reducir sobrescrituras accidentales en escenarios compartidos como OneDrive.
- La vista previa de documentos Word depende de cargar `Mammoth.js` desde CDN.

## Recomendaciones futuras

Estas son mejoras que pueden aportar valor en una siguiente fase del proyecto:

- Agregar importación y exportación completa de respaldos en `.zip`.
- Incluir filtros adicionales por rango de fechas o tipo de adjunto.
- Permitir etiquetas o categorías por evento.
- Añadir soporte para reordenamiento visual o agrupación por periodos.
- Implementar un modo de solo lectura más visual para consulta pública.
- Incorporar validaciones de integridad más estrictas sobre `events.json`.
- Mejorar la detección y resolución de conflictos concurrentes.
- Añadir miniaturas previas para más formatos de documento.
- Crear una guía de uso para usuarios no técnicos.
- Preparar una versión internacionalizable con textos configurables.

Si el proyecto evoluciona, también puede ser útil separar la documentación en:

- guía funcional para usuarios,
- guía técnica para mantenimiento,
- checklist de publicación y despliegue local,
- historial de cambios del producto.

## Tecnologías

- `HTML5`
- `CSS3`
- `JavaScript` vanilla
- `File System Access API`
- `IndexedDB`
- `Mammoth.js` para previsualización de `.docx`

## Autor

©2026 Raboni Software. Todos los derechos reservados.  
Diseñado por [Raboni Software](https://www.rabonisoftware.com)
