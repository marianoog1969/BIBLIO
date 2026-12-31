// permisos.rs — roles y matriz de permisos. El backend revalida SIEMPRE cada comando.
// El superadmin tiene acceso total y no se puede modificar.

use crate::{auditoria, db, sesion::Estado};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

pub const SUPERADMIN: &str = "superadmin";

/// (clave, Administrador, Gestión, Consulta). Debe coincidir con src/permisos.ts.
pub const PERMISOS: &[(&str, bool, bool, bool)] = &[
    ("libros.ver", true, true, true),
    ("libros.editar", true, true, false),
    ("libros.eliminar", true, false, false),
    ("lectores.ver", true, true, false),
    ("lectores.editar", true, true, false),
    ("lectores.eliminar", true, false, false),
    ("prestamos.ver", true, true, false),
    ("prestamos.gestionar", true, true, false),
    ("informes.exportar", true, true, false),
    ("config.gestionar", true, false, false),
    ("usuarios.gestionar", true, false, false),
    ("gestionar_roles", false, false, false),
    ("ver_auditoria", true, false, false),
];

#[derive(Serialize)]
pub struct RolConPermisos {
    pub id: i64, pub nombre: String, pub descripcion: Option<String>,
    #[serde(rename = "esSistema")] pub es_sistema: bool,
    pub permisos: Vec<PermisoActivo>,
}
#[derive(Serialize)]
pub struct PermisoActivo { pub permiso: String, pub activo: bool }
#[derive(Deserialize)]
pub struct CambioPermiso { #[serde(rename = "rolId")] pub rol_id: i64, pub permiso: String, pub activo: bool }

pub fn sembrar(c: &Connection) -> Result<(), String> {
    c.execute("INSERT INTO roles(nombre, descripcion, es_sistema) VALUES (?1, 'Acceso total', 1)", [SUPERADMIN]).map_err(db::err)?;
    for (i, nombre) in ["Administrador", "Gestión", "Consulta"].iter().enumerate() {
        c.execute("INSERT INTO roles(nombre) VALUES (?1)", [nombre]).map_err(db::err)?;
        let rol = c.last_insert_rowid();
        for (clave, a, g, l) in PERMISOS {
            c.execute("INSERT INTO rol_permisos(rol_id, permiso, activo) VALUES (?1,?2,?3)", params![rol, clave, [a, g, l][i]]).map_err(db::err)?;
        }
    }
    Ok(())
}

pub fn efectivos(c: &Connection, rol_id: i64, rol: &str) -> Result<Vec<String>, String> {
    if rol == SUPERADMIN {
        return Ok(PERMISOS.iter().map(|p| p.0.to_string()).collect());
    }
    let mut st = c.prepare("SELECT permiso FROM rol_permisos WHERE rol_id = ?1 AND activo = 1").map_err(db::err)?;
    let r = st.query_map([rol_id], |r| r.get(0)).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err);
    r
}

pub fn roles(c: &Connection) -> Result<Vec<RolConPermisos>, String> {
    let mut st = c.prepare("SELECT id, nombre, descripcion, es_sistema FROM roles ORDER BY id").map_err(db::err)?;
    let mut lista = st.query_map([], |r| Ok(RolConPermisos {
        id: r.get(0)?, nombre: r.get(1)?, descripcion: r.get(2)?, es_sistema: r.get(3)?, permisos: vec![],
    })).map_err(db::err)?.collect::<Result<Vec<_>, _>>().map_err(db::err)?;
    for rol in &mut lista {
        rol.permisos = efectivos(c, rol.id, &rol.nombre)?.into_iter().map(|permiso| PermisoActivo { permiso, activo: true }).collect();
    }
    Ok(lista)
}

pub fn aplicar(c: &Connection, cambios: &[CambioPermiso], quien: &str) -> Result<usize, String> {
    let tx = c.unchecked_transaction().map_err(db::err)?;
    for k in cambios {
        if !PERMISOS.iter().any(|p| p.0 == k.permiso) { return Err(format!("Permiso desconocido: {}", k.permiso)); }
        let rol: String = tx.query_row("SELECT nombre FROM roles WHERE id = ?1", [k.rol_id], |r| r.get(0)).map_err(|_| "El rol no existe.")?;
        if rol == SUPERADMIN { return Err("El rol superadmin no se puede modificar.".into()); }
        tx.execute("INSERT INTO rol_permisos(rol_id, permiso, activo) VALUES (?1,?2,?3)
                    ON CONFLICT(rol_id, permiso) DO UPDATE SET activo = excluded.activo", params![k.rol_id, k.permiso, k.activo]).map_err(db::err)?;
        auditoria::registrar(&tx, quien, "permisos.cambio", &format!("{rol}: {} {}", if k.activo { "concede" } else { "quita" }, k.permiso))?;
    }
    tx.commit().map_err(db::err)?;
    Ok(cambios.len())
}

#[tauri::command]
pub fn get_roles_con_permisos(estado: State<Estado>) -> Result<Vec<RolConPermisos>, String> {
    // También lo necesita la pantalla de usuarios, para elegir el rol.
    let (c, _) = estado.autorizar("usuarios.gestionar").or_else(|_| estado.autorizar("gestionar_roles"))?;
    roles(&c)
}

#[tauri::command]
pub fn aplicar_permisos_lote(estado: State<Estado>, cambios: Vec<CambioPermiso>) -> Result<usize, String> {
    let (c, u) = estado.autorizar("gestionar_roles")?;
    aplicar(&c, &cambios, &u.usuario)
}

#[tauri::command]
pub fn crear_rol(estado: State<Estado>, nombre: String) -> Result<(), String> {
    let (c, u) = estado.autorizar("gestionar_roles")?;
    let nombre = nombre.trim();
    if nombre.is_empty() { return Err("Escribe el nombre del rol.".into()); }
    c.execute("INSERT INTO roles(nombre) VALUES (?1)", [nombre]).map_err(|_| "Ya existe un rol con ese nombre.")?;
    auditoria::registrar(&c, &u.usuario, "roles.alta", nombre)
}
