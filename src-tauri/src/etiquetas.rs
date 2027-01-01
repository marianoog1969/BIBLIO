// etiquetas.rs — carnés de lector y etiquetas de ejemplar, con el código que lee el lector.
// Recuerda lo ya impreso para poder sacar solo lo pendiente.

use crate::{auditoria, db, exportar, pdf::{self, Rollo}, sesion::Estado};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

#[derive(Serialize, Debug, PartialEq)]
pub struct Pendientes { pub pendientes: i64, pub total: i64 }

fn contar(c: &Connection, tabla: &str, donde: &str) -> Result<Pendientes, String> {
    c.query_row(&format!("SELECT COALESCE(SUM(impreso = 0), 0), COUNT(*) FROM {tabla} WHERE {donde}"), [], |r| Ok(Pendientes { pendientes: r.get(0)?, total: r.get(1)? })).map_err(db::err)
}

/// Un solo ejemplar, los de un libro concreto, o todos los ejemplares en uso (solo los pendientes si no se pide `todos`).
pub fn hacer_etiquetas(c: &Connection, libro: Option<i64>, ejemplar: Option<i64>, todos: bool, desde: usize, rollo: Option<Rollo>, quien: &str) -> Result<Vec<u8>, String> {
    let mut st = c.prepare("SELECT e.id, e.codigo, l.titulo FROM ejemplares e JOIN libros l ON l.id = e.libro_id
        WHERE e.estado = 'activo' AND CASE WHEN ?3 IS NOT NULL THEN e.id = ?3 WHEN ?1 IS NOT NULL THEN l.id = ?1 ELSE ?2 OR e.impreso = 0 END ORDER BY e.id").map_err(db::err)?;
    let filas: Vec<(i64, pdf::Etiqueta)> = st.query_map(params![libro, todos, ejemplar], |r| Ok((r.get(0)?, pdf::Etiqueta { codigo: r.get(1)?, titulo: r.get(2)? })))
        .map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    if filas.is_empty() { return Err("No hay etiquetas que imprimir.".into()); }
    let (ids, lista): (Vec<_>, Vec<_>) = filas.into_iter().unzip();
    let bytes = match rollo { Some(r) => pdf::etiquetas_rollo(&lista, r)?, None => pdf::etiquetas(&lista, desde)? };
    marcar(c, "ejemplares", &ids)?;
    auditoria::registrar(c, quien, "ejemplares.etiquetas", &ids.len().to_string())?;
    Ok(bytes)
}

pub fn hacer_carnes(c: &Connection, lector: Option<i64>, todos: bool, rollo: Option<Rollo>, quien: &str) -> Result<Vec<u8>, String> {
    let mut st = c.prepare("SELECT id, numero, TRIM(nombre || ' ' || apellidos) FROM lectores
        WHERE id = ?1 OR (?1 IS NULL AND activo = 1 AND (?2 OR impreso = 0)) ORDER BY norm(apellidos), norm(nombre), id").map_err(db::err)?;
    let filas: Vec<(i64, pdf::Carne)> = st.query_map(params![lector, todos], |r| Ok((r.get(0)?, pdf::Carne { numero: r.get(1)?, nombre: r.get(2)? })))
        .map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    if filas.is_empty() { return Err("No hay carnés que imprimir.".into()); }
    let (ids, lista): (Vec<_>, Vec<_>) = filas.into_iter().unzip();
    let bytes = match rollo { Some(r) => pdf::carnes_rollo(&lista, r)?, None => pdf::carnes(&lista)? };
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
pub fn imprimir_etiquetas(estado: State<Estado>, libro: Option<i64>, ejemplar: Option<i64>, todos: bool, desde: usize, rollo: Option<Rollo>) -> Result<String, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    entregar("Etiquetas de libros", &hacer_etiquetas(&c, libro, ejemplar, todos, desde, rollo, &u.usuario)?)
}

#[tauri::command(async)]
pub fn imprimir_carnes(estado: State<Estado>, lector: Option<i64>, todos: bool, rollo: Option<Rollo>) -> Result<String, String> {
    let (c, u) = estado.autorizar("lectores.editar")?;
    entregar("Carnés de lector", &hacer_carnes(&c, lector, todos, rollo, &u.usuario)?)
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
        libros::guardar(&c, &Libro { titulo: "Cien años de soledad".into(), ..Default::default() }, 22, &Default::default(), "u").unwrap();
        libros::guardar(&c, &Libro { titulo: "Un título larguísimo que no cabe de ninguna manera en las dos líneas que deja libres la etiqueta adhesiva del libro".into(), ..Default::default() }, 3, &Default::default(), "u").unwrap();
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/muestras");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("carnes.pdf"), hacer_carnes(&c, None, false, None, "u").unwrap()).unwrap();
        std::fs::write(dir.join("etiquetas.pdf"), hacer_etiquetas(&c, None, None, false, 4, None, "u").unwrap()).unwrap();
        assert!(hacer_carnes(&c, None, false, None, "u").is_err(), "ya no queda nada pendiente");
        assert!(hacer_etiquetas(&c, None, None, false, 1, None, "u").is_err());
        hacer_etiquetas(&c, Some(2), None, false, 1, None, "u").unwrap();
        assert!(hacer_etiquetas(&c, None, None, true, 25, None, "u").is_err());
        // Rollo: una por página, a la medida pedida.
        assert!(hacer_etiquetas(&c, None, Some(999), false, 1, None, "u").is_err());
        c.execute("UPDATE ejemplares SET impreso = 0", []).unwrap();
        std::fs::write(dir.join("etiqueta-sola.pdf"), hacer_etiquetas(&c, None, Some(2), false, 5, None, "u").unwrap()).unwrap();
        assert_eq!(contar(&c, "ejemplares", "impreso = 1").unwrap().total, 1);
        let (chica, tarjeta) = (Rollo { ancho: 57.0, alto: 32.0 }, Rollo { ancho: 85.6, alto: 54.0 });
        std::fs::write(dir.join("etiquetas-rollo.pdf"), hacer_etiquetas(&c, Some(2), None, false, 1, Some(chica), "u").unwrap()).unwrap();
        std::fs::write(dir.join("carnes-rollo.pdf"), hacer_carnes(&c, None, true, Some(tarjeta), "u").unwrap()).unwrap();
        std::fs::write(dir.join("carnes-girado.pdf"), hacer_carnes(&c, None, true, Some(Rollo { ancho: 62.0, alto: 90.0 }), "u").unwrap()).unwrap();
        assert!(hacer_etiquetas(&c, Some(1), None, false, 1, Some(Rollo { ancho: 10.0, alto: 32.0 }), "u").unwrap_err().contains("mm"));
        std::fs::write(dir.join("etiquetas-minima.pdf"), hacer_etiquetas(&c, Some(2), None, false, 1, Some(Rollo { ancho: 40.0, alto: 20.0 }), "u").unwrap()).unwrap();
        lectores::guardar(&c, &Lector { nombre: "Mal".into(), numero: "Ñ1".into(), activo: true, ..Default::default() }, "u").unwrap();
        assert!(hacer_carnes(&c, None, false, None, "u").unwrap_err().contains("Ñ1"));
        assert_eq!(contar(&c, "lectores", "activo = 1").unwrap(), Pendientes { pendientes: 1, total: 15 });
    }
}
