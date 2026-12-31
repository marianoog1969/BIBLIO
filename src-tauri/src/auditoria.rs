// auditoria.rs — quién hizo qué y cuándo.

use crate::{db, sesion::Estado};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
pub struct Entrada { pub usuario: String, pub accion: String, pub detalle: String, pub fecha: String }

pub fn registrar(c: &Connection, usuario: &str, accion: &str, detalle: &str) -> Result<(), String> {
    c.execute("INSERT INTO auditoria(usuario, accion, detalle, fecha) VALUES (?1,?2,?3,?4)",
        params![usuario, accion, detalle, db::ahora()]).map_err(db::err)?;
    Ok(())
}

pub fn listar(c: &Connection, desde: &str, hasta: &str, q: &str) -> Result<Vec<Entrada>, String> {
    let mut st = c.prepare(
        "SELECT usuario, accion, detalle, fecha FROM auditoria
         WHERE (?1 = '' OR date(fecha) >= ?1) AND (?2 = '' OR date(fecha) <= ?2)
           AND norm(usuario || ' ' || accion || ' ' || detalle) LIKE ?3 ESCAPE '\\'
         ORDER BY id DESC LIMIT 1000").map_err(db::err)?;
    let r = st.query_map(params![desde, hasta, db::patron(q)], |r| Ok(Entrada {
        usuario: r.get(0)?, accion: r.get(1)?, detalle: r.get(2)?, fecha: r.get(3)?,
    })).map_err(db::err)?.collect::<Result<Vec<_>, _>>().map_err(db::err);
    r
}

#[tauri::command]
pub fn obtener_auditoria(estado: State<Estado>, desde: String, hasta: String, q: String) -> Result<Vec<Entrada>, String> {
    let (c, _) = estado.autorizar("ver_auditoria")?;
    listar(&c, &desde, &hasta, q.trim())
}
