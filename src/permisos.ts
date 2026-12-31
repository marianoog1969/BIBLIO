// permisos.ts — catálogo de permisos para la matriz. Debe coincidir con src-tauri/src/permisos.rs,
// que es quien los comprueba en cada operación.
export interface PermisoDef { clave: string; label: string; grupo: string }

export const PERMISOS: PermisoDef[] = [
  { clave: "libros.ver", label: "Ver libros", grupo: "Libros" },
  { clave: "libros.editar", label: "Dar de alta y editar libros y ejemplares", grupo: "Libros" },
  { clave: "libros.eliminar", label: "Eliminar libros", grupo: "Libros" },
  { clave: "lectores.ver", label: "Ver lectores", grupo: "Lectores" },
  { clave: "lectores.editar", label: "Dar de alta y editar lectores", grupo: "Lectores" },
  { clave: "lectores.eliminar", label: "Eliminar lectores", grupo: "Lectores" },
  { clave: "prestamos.ver", label: "Ver préstamos", grupo: "Préstamos" },
  { clave: "prestamos.gestionar", label: "Prestar, devolver y renovar", grupo: "Préstamos" },
  { clave: "informes.exportar", label: "Exportar a PDF, Excel y CSV", grupo: "Informes" },
  { clave: "config.gestionar", label: "Normas de préstamo y copias de seguridad", grupo: "Administración" },
  { clave: "usuarios.gestionar", label: "Gestionar usuarios", grupo: "Administración" },
  { clave: "gestionar_roles", label: "Gestionar roles y permisos", grupo: "Administración" },
  { clave: "ver_auditoria", label: "Ver auditoría", grupo: "Administración" },
];

export const GRUPOS = [...new Set(PERMISOS.map((p) => p.grupo))];
