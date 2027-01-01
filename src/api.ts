// api.ts — tipos y llamadas al backend.
import { invoke } from "@tauri-apps/api/core";

export interface Libro {
  id: number | null; isbn: string; titulo: string; subtitulo: string; autores: string; editorial: string; lugar: string;
  anio: string; paginas: string; idioma: string; coleccion: string; cdu: string; materias: string;
  notas: string; fuente: string; total: number; disponibles: number; ubicaciones: string[];
}
/** Sala, estante y balda. */
export interface Lugar { sala: string; estante: string; balda: string }
export interface Sitio extends Lugar { texto: string; ejemplares: number }
export interface Colocado { codigo: string; titulo: string; antes: string; ahora: string }
export const LUGAR_VACIO: Lugar = { sala: "", estante: "", balda: "" };
export type FichaCatalogo = Pick<Libro, "isbn" | "titulo" | "subtitulo" | "autores" | "editorial" | "lugar" | "anio" | "paginas" | "idioma" | "coleccion" | "cdu" | "materias" | "fuente">;
export interface Ejemplar extends Lugar { ubicacion: string; id: number; codigo: string; estado: "activo" | "extraviado" | "baja"; lector: string | null; vence: string | null }
export interface FichaLibro { libro: Libro; ejemplares: Ejemplar[] }
export interface Lector {
  id: number | null; numero: string; nombre: string; apellidos: string; documento: string; telefono: string; email: string;
  notas: string; activo: boolean; alta: string; prestados: number; vencidos: number;
}
export interface Prestamo {
  id: number; codigo: string; libroId: number; titulo: string; autores: string; lectorId: number; numero: string; lector: string;
  fecha: string; vence: string; devuelto: string | null; renovaciones: number; vencido: boolean; ubicacion: string;
}
export interface Pendientes { pendientes: number; total: number }
export interface Pagina<T> { filas: T[]; total: number }
export interface Resumen { libros: number; ejemplares: number; lectores: number; prestados: number; vencidos: number }
export interface Usuario { id: number; usuario: string; nombre: string; rolId: number; rol: string; activo: boolean }
export interface Rol { id: number; nombre: string }
export interface InfoCatalogo { libros: number; cargado: string }
/** Medida de la etiqueta de un rollo, en milímetros. */
export interface Rollo { ancho: number; alto: number }
export interface Config { diasPrestamo: number; maxPrestamos: number; maxRenovaciones: number; bloquearVencidos: boolean }

export const LIBRO_VACIO: Libro = {
  id: null, isbn: "", titulo: "", subtitulo: "", autores: "", editorial: "", lugar: "", anio: "", paginas: "", idioma: "",
  coleccion: "", cdu: "", materias: "", notas: "", fuente: "", total: 0, disponibles: 0, ubicaciones: [],
};
export const LECTOR_VACIO: Lector = {
  id: null, numero: "", nombre: "", apellidos: "", documento: "", telefono: "", email: "", notas: "", activo: true, alta: "", prestados: 0, vencidos: 0,
};

/** Ficha del catálogo externo → libro. */
export const desdeCatalogo = (f: FichaCatalogo): Libro => ({ ...LIBRO_VACIO, ...f });

export const api = {
  buscarIsbn: (codigo: string) => invoke<FichaCatalogo[]>("buscar_isbn_catalogo", { codigo }),
  buscarTexto: (texto: string) => invoke<FichaCatalogo[]>("buscar_texto_catalogo", { texto }),
  libros: (q: string, lugar: Lugar | null = null, situacion = "") => invoke<Pagina<Libro>>("listar_libros", { q, lugar, situacion }),
  sitios: () => invoke<Sitio[]>("listar_sitios"),
  crearUbicaciones: (sala: string, estantes: string, baldas: string) => invoke<number>("crear_ubicaciones", { sala, estantes, baldas }),
  borrarUbicacion: (sala: string, estante: string | null, balda: string | null) => invoke<void>("borrar_ubicacion", { sala, estante, balda }),
  renombrarUbicacion: (sala: string, estante: string | null, nuevo: string) => invoke<void>("renombrar_ubicacion", { sala, estante, nuevo }),
  colocar: (codigo: string, lugar: Lugar) => invoke<Colocado>("colocar_ejemplar", { codigo, lugar }),
  ubicar: (id: number, lugar: Lugar) => invoke<Colocado>("ubicar_ejemplar", { id, lugar }),
  libro: (id: number) => invoke<FichaLibro>("obtener_libro", { id }),
  libroPorCodigo: (codigo: string) => invoke<number | null>("libro_por_codigo", { codigo }),
  guardarLibro: (libro: Libro, ejemplares: number, lugar: Lugar) => invoke<number>("guardar_libro", { libro, ejemplares, lugar }),
  eliminarLibro: (id: number) => invoke<void>("eliminar_libro", { id }),
  anadirEjemplares: (id: number, cantidad: number) => invoke<void>("anadir_ejemplares", { id, cantidad }),
  estadoEjemplar: (id: number, nuevo: string) => invoke<void>("cambiar_estado_ejemplar", { id, nuevo }),
  lectores: (q: string, soloActivos: boolean) => invoke<Pagina<Lector>>("listar_lectores", { q, soloActivos }),
  guardarLector: (lector: Lector) => invoke<number>("guardar_lector", { lector }),
  eliminarLector: (id: number) => invoke<void>("eliminar_lector", { id }),
  lectorPorNumero: (numero: string) => invoke<Lector | null>("lector_por_numero", { numero }),
  pendientesEtiquetas: () => invoke<Pendientes>("pendientes_etiquetas"),
  pendientesCarnes: () => invoke<Pendientes>("pendientes_carnes"),
  imprimirEtiquetas: (libro: number | null, ejemplar: number | null, todos: boolean, desde: number, rollo: Rollo | null) => invoke<string>("imprimir_etiquetas", { libro, ejemplar, todos, desde, rollo }),
  imprimirCarnes: (lector: number | null, todos: boolean, rollo: Rollo | null) => invoke<string>("imprimir_carnes", { lector, todos, rollo }),
  ejemplaresLibres: (codigo: string) => invoke<string[]>("ejemplares_libres", { codigo }),
  resumen: () => invoke<Resumen>("resumen"),
  prestamos: (filtro: string, q = "", lector: number | null = null) => invoke<Pagina<Prestamo>>("listar_prestamos", { filtro, q, lector }),
  prestar: (lector: number, codigo: string) => invoke<Prestamo>("prestar", { lector, codigo }),
  buscarDevolucion: (codigo: string) => invoke<Prestamo[]>("buscar_devolucion", { codigo }),
  devolver: (id: number) => invoke<Prestamo>("devolver", { id }),
  renovar: (id: number) => invoke<Prestamo>("renovar", { id }),
  exportar: (tipo: string, formato: string, q = "") => invoke<string>("exportar_listado", { tipo, q, formato }),
  config: () => invoke<Config>("leer_config"),
  guardarConfig: (config: Config) => invoke<void>("guardar_config", { config }),
  copia: () => invoke<string>("copia_seguridad"),
  infoCatalogo: () => invoke<InfoCatalogo | null>("info_catalogo"),
  cargarCatalogo: () => invoke<InfoCatalogo | null>("cargar_catalogo"),
  usuarios: () => invoke<Usuario[]>("listar_usuarios"),
  roles: () => invoke<Rol[]>("get_roles_con_permisos"),
};

/** 2026-12-31 → 31/12/2026 */
export const fecha = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
