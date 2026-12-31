// etiquetas.rs — carnés de lector y etiquetas de ejemplar, con el código que lee el lector.
// Recuerda lo ya impreso para poder sacar solo lo pendiente.

use crate::{auditoria, db, exportar, pdf, sesion::Estado};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

#[derive(Serialize, Debug, PartialEq)]
pub struct Pendientes { pub pendientes: i64, pub total: i64 }

fn contar(c: &Connection, tabla: &str, donde: &str) -> Result<Pendientes, String> {
    c.query_row(&format!("SELECT COALESCE(SUM(impreso = 0), 0), COUNT(*) FROM {tabla} WHERE {donde}"), [], |r| Ok(Pendientes { pendientes: r.get(0)?, total: r.get(1)? })).map_err(db::err)
}

/// Un libro concreto, o todos los ejemplares en uso (solo los pendientes si no se pide `todos`).
pub fn hacer_etiquetas(c: &Connection, libro: Option<i64>, todos: bool, desde: usize, quien: &str) -> Result<Vec<u8>, String> {
    let mut st = c.prepare("SELECT e.id, e.codigo, l.titulo, l.signatura FROM ejemplares e JOIN libros l ON l.id = e.libro_id
        WHERE e.estado = 'activo' AND (l.id = ?1 OR (?1 IS NULL AND (?2 OR e.impreso = 0))) ORDER BY e.id").map_err(db::err)?;
    let filas: Vec<(i64, pdf::Etiqueta)> = st.query_map(params![libro, todos], |r| Ok((r.get(0)?, pdf::Etiqueta { codigo: r.get(1)?, titulo: r.get(2)?, signatura: r.get(3)? })))
        .map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    if filas.is_empty() { return Err("No hay etiquetas que imprimir.".into()); }
    let (ids, lista): (Vec<_>, Vec<_>) = filas.into_iter().unzip();
    let bytes = pdf::etiquetas(&lista, desde)?;
    marcar(c, "ejemplares", &ids)?;
    auditoria::registrar(c, quien, "ejemplares.etiquetas", &ids.len().to_string())?;
    Ok(bytes)
}

pub fn hacer_carnes(c: &Connection, lector: Option<i64>, todos: bool, quien: &str) -> Result<Vec<u8>, String> {
    let mut st = c.prepare("SELECT id, numero, TRIM(nombre || ' ' || apellidos) FROM lectores
        WHERE id = ?1 OR (?1 IS NULL AND activo = 1 AND (?2 OR impreso = 0)) ORDER BY norm(apellidos), norm(nombre), id").map_err(db::err)?;
    let filas: Vec<(i64, pdf::Carne)> = st.query_map(params![lector, todos], |r| Ok((r.get(0)?, pdf::Carne { numero: r.get(1)?, nombre: r.get(2)? })))
        .map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    if filas.is_empty() { return Err("No hay carnés que imprimir.".into()); }
    let (ids, lista): (Vec<_>, Vec<_>) = filas.into_iter().unzip();
    let bytes = pdf::carnes(&lista)?;
    marcar(c, "lectores", &ids)?;
    auditoria::registrar(c, quien, "lectores.carnes", &ids.len().to_string())?;
    Ok(bytes)
}

fn marcar(c: &Connection, tabla: &str, ids: &[i64]) -> Result<(), String> {
    let tx = c.unchecked_transaction().map_err(db::err)?;
    for id in ids { tx.execute(&format!("UPDATE {tabla} SET impreso = 1 WHERE id = ?1"), [id]).map_err(db::err)?; }
    tx.commit().map_err(db::err)
}

fn entregar(nombre: &str, bytes: &[u8]) -> Result<String, String> {
    let ruta = exportar::guardar(nombre, "pdf", bytes)?;
    let _ = exportar::abrir(&ruta.to_string_lossy());
    Ok(ruta.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn pendientes_etiquetas(estado: State<Estado>) -> Result<Pendientes, String> {
    let (c, _) = estado.autorizar("libros.editar")?;
    contar(&c, "ejemplares", "estado = 'activo'")
}

#[tauri::command]
pub fn pendientes_carnes(estado: State<Estado>) -> Result<Pendientes, String> {
    let (c, _) = estado.autorizar("lectores.editar")?;
    contar(&c, "lectores", "activo = 1")
}

#[tauri::command(async)]
pub fn imprimir_etiquetas(estado: State<Estado>, libro: Option<i64>, todos: bool, desde: usize) -> Result<String, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    entregar("Etiquetas de libros", &hacer_etiquetas(&c, libro, todos, desde, &u.usuario)?)
}

#[tauri::command(async)]
pub fn imprimir_carnes(estado: State<Estado>, lector: Option<i64>, todos: bool) -> Result<String, String> {
    let (c, u) = estado.autorizar("lectores.editar")?;
    entregar("Carnés de lector", &hacer_carnes(&c, lector, todos, &u.usuario)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{lectores::{self, Lector}, libros::{self, Libro}};

    /// Deja los PDF en target/muestras para comprobar que los códigos se leen.
    #[test]
    fn impresion() {
        let c = db::prueba();
        for i in 0..13 {
            lectores::guardar(&c, &Lector { nombre: "María de los Ángeles".into(), apellidos: if i % 2 == 0 { "Fernández de Córdoba y Martínez-Bordiú".into() } else { "Ruiz".into() }, activo: true, ..Default::default() }, "u").unwrap();
        }
        lectores::guardar(&c, &Lector { nombre: "Largo".into(), numero: "ABCD-1234567890-xyz9".into(), activo: true, ..Default::default() }, "u").unwrap();
        libros::guardar(&c, &Libro { titulo: "Cien años de soledad".into(), signatura: "821.134.2(861)-31\"19\"".into(), ..Default::default() }, 22, &Default::default(), "u").unwrap();
        libros::guardar(&c, &Libro { titulo: "Un título larguísimo que no cabe de ninguna manera en las dos líneas que deja libres la etiqueta adhesiva del libro".into(), ..Default::default() }, 3, &Default::default(), "u").unwrap();
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/muestras");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("carnes.pdf"), hacer_carnes(&c, None, false, "u").unwrap()).unwrap();
        std::fs::write(dir.join("etiquetas.pdf"), hacer_etiquetas(&c, None, false, 4, "u").unwrap()).unwrap();
        assert!(hacer_carnes(&c, None, false, "u").is_err(), "ya no queda nada pendiente");
        assert!(hacer_etiquetas(&c, None, false, 1, "u").is_err());
        hacer_etiquetas(&c, Some(2), false, 1, "u").unwrap();
        assert!(hacer_etiquetas(&c, None, true, 25, "u").is_err());
        lectores::guardar(&c, &Lector { nombre: "Mal".into(), numero: "Ñ1".into(), activo: true, ..Default::default() }, "u").unwrap();
        assert!(hacer_carnes(&c, None, false, "u").unwrap_err().contains("Ñ1"));
        assert_eq!(contar(&c, "lectores", "activo = 1").unwrap(), Pendientes { pendientes: 1, total: 15 });
    }
}
