# Biblioteca

Aplicación de escritorio para Windows que gestiona los libros, los lectores y los préstamos de una biblioteca en un solo ordenador.

- Alta de libros leyendo el código de barras. Los datos se descargan de la Biblioteca Nacional de España y, si no lo tiene, de Open Library.
- Catálogo de la BNE en el propio ordenador, opcional, para obtener los datos sin internet. Se carga desde Ajustes con el archivo [monomodernas-MARC.mrc](https://datos.gob.es/es/catalogo/ea0019768-catalogo-bibliografico-monografias-modernas1) (Biblioteca Nacional de España, CC BY 4.0).
- Préstamos, devoluciones y renovaciones con el lector de códigos.
- Carnés de lector con código de barras y QR, y etiquetas para distinguir ejemplares iguales, en hoja A4 o en rollo.
- Ubicación de cada ejemplar por sala, estante y balda, con inventario.
- Usuarios propios con roles y matriz de permisos, y registro de auditoría.
- Listados en PDF con membrete oficial, Excel y CSV.

Hecha con Tauri 2, Rust, React/TypeScript, Tailwind CSS y SQLite.

## Compilar

Hace falta Rust, Node.js y las herramientas de compilación de C++ de Visual Studio.

```
npm install
npm run tauri build -- --no-bundle
```

El programa queda en `src-tauri\target\release\biblioteca.exe`. El ordenador de destino necesita WebView2 Runtime, que Windows 11 ya incluye.

## Pruebas

```
cd src-tauri
cargo test                          # lógica, sin red
cargo test -- --ignored --nocapture # consulta los catálogos reales
```

## Datos

Todo se guarda en `biblioteca.db`, junto al `.exe`. La carpeta debe permitir escritura. Si se borra ese fichero, se empieza de cero. El catálogo de la BNE va aparte, en `catalogo.db`.
