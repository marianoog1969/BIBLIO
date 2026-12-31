// lectores.rs — fichas de lectores.

use crate::{auditoria, db, libros::{Pagina, LIMITE}, sesion::Estado, validacion_dni};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Lector {
    pub id: Option<i64>, pub numero: String, pub nombre: String, pub apellidos: String, pub documento: String,
    pub telefono: String, pub email: String, pub notas: String, pub activo: bool, pub alta: String,
    pub prestados: i64, pub vencidos: i64,
}

pub fn buscar(c: &Connection, q: &str, solo_activos: bool, limite: Option<i64>) -> Result<Pagina<Lector>, String> {
    let palabras: Vec<String> = q.split_whitespace().map(db::patron).collect();
    let mut donde: Vec<String> = (1..=palabras.len()).map(|i|
        format!("norm(t.numero || ' ' || t.nombre || ' ' || t.apellidos || ' ' || t.documento) LIKE ?{i} ESCAPE '\\'")).collect();
    donde.push(if solo_activos { "t.activo = 1" } else { "1" }.into());
    let donde = donde.join(" AND ");
    let total = c.query_row(&format!("SELECT COUNT(*) FROM lectores t WHERE {donde}"), rusqlite::params_from_iter(&palabras), |r| r.get(0)).map_err(db::err)?;
    let mut st = c.prepare(&format!("SELECT t.id, t.numero, t.nombre, t.apellidos, t.documento, t.telefono, t.email, t.notas, t.activo, t.alta,
        (SELECT COUNT(*) FROM prestamos p WHERE p.lector_id = t.id AND p.devuelto IS NULL),
        (SELECT COUNT(*) FROM prestamos p WHERE p.lector_id = t.id AND p.devuelto IS NULL AND p.vence < '{}')
        FROM lectores t WHERE {donde} ORDER BY norm(t.apellidos), norm(t.nombre), t.id LIMIT {}", db::hoy(), limite.unwrap_or(-1))).map_err(db::err)?;
    let filas = st.query_map(rusqlite::params_from_iter(&palabras), |r| Ok(Lector {
        id: r.get(0)?, numero: r.get(1)?, nombre: r.get(2)?, apellidos: r.get(3)?, documento: r.get(4)?, telefono: r.get(5)?,
        email: r.get(6)?, notas: r.get(7)?, activo: r.get(8)?, alta: r.get(9)?, prestados: r.get(10)?, vencidos: r.get(11)?,
    })).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    Ok(Pagina { filas, total })
}

pub fn guardar(c: &Connection, l: &Lector, quien: &str) -> Result<i64, String> {
    let nombre = l.nombre.trim();
    if nombre.is_empty() { return Err("El lector necesita un nombre.".into()); }
    let doc: String = l.documento.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_uppercase();
    // Otros documentos (pasaporte…) se admiten tal cual; un DNI o NIE debe tener bien la letra.
    if validacion_dni::parece_dni(&doc) && !validacion_dni::validar(&doc) { return Err("La letra del DNI o NIE no es correcta.".into()); }
    if !doc.is_empty() {
        let repetido: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM lectores WHERE documento = ?1 AND id <> ?2)", params![doc, l.id.unwrap_or(0)], |r| r.get(0)).map_err(db::err)?;
        if repetido { return Err("Ya hay un lector con ese documento.".into()); }
    }
    let mut numero = l.numero.trim().to_string();
    if numero.is_empty() {
        let n: i64 = c.query_row("SELECT COALESCE(MAX(CAST(SUBSTR(numero, 2) AS INTEGER)), 0) + 1 FROM lectores WHERE numero GLOB 'L[0-9]*'", [], |r| r.get(0)).map_err(db::err)?;
        numero = format!("L{n:05}");
    }
    let t = |s: &str| s.trim().to_string();
    let duplicado = |e: rusqlite::Error| if e.to_string().contains("UNIQUE") { "Ya hay un lector con ese número.".to_string() } else { db::err(e) };
    let id = match l.id {
        Some(id) => {
            let n = c.execute("UPDATE lectores SET impreso = impreso AND numero = ?1 AND nombre = ?2 AND apellidos = ?3, numero=?1, nombre=?2, apellidos=?3, documento=?4, telefono=?5, email=?6, notas=?7, activo=?8 WHERE id=?9",
                params![numero, nombre, t(&l.apellidos), doc, t(&l.telefono), t(&l.email), t(&l.notas), l.activo, id]).map_err(duplicado)?;
            if n == 0 { return Err("El lector ya no existe.".into()); }
            id
        }
        None => {
            c.execute("INSERT INTO lectores(numero, nombre, apellidos, documento, telefono, email, notas, activo, alta) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![numero, nombre, t(&l.apellidos), doc, t(&l.telefono), t(&l.email), t(&l.notas), l.activo, db::hoy()]).map_err(duplicado)?;
            c.last_insert_rowid()
        }
    };
    auditoria::registrar(c, quien, if l.id.is_some() { "lectores.edicion" } else { "lectores.alta" }, &numero)?;
    Ok(id)
}

pub fn eliminar(c: &Connection, id: i64, quien: &str) -> Result<(), String> {
    let numero: String = c.query_row("SELECT numero FROM lectores WHERE id = ?1", [id], |r| r.get(0)).map_err(|_| "El lector no existe.")?;
    let usado: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM prestamos WHERE lector_id = ?1)", [id], |r| r.get(0)).map_err(db::err)?;
    if usado { return Err("Este lector tiene préstamos en su historial y no se puede eliminar. Márcalo como inactivo.".into()); }
    c.execute("DELETE FROM lectores WHERE id = ?1", [id]).map_err(db::err)?;
    auditoria::registrar(c, quien, "lectores.eliminar", &numero)
}

#[tauri::command]
pub fn listar_lectores(estado: State<Estado>, q: String, solo_activos: bool) -> Result<Pagina<Lector>, String> {
    let (c, _) = estado.autorizar("lectores.ver")?;
    buscar(&c, &q, solo_activos, Some(LIMITE))
}

/// Lector cuyo carné se acaba de leer (número exacto).
pub fn por_numero(c: &Connection, numero: &str) -> Result<Option<Lector>, String> {
    let n = numero.trim();
    if n.is_empty() || n.contains(char::is_whitespace) { return Ok(None); }
    Ok(buscar(c, n, false, None)?.filas.into_iter().find(|l| l.numero.eq_ignore_ascii_case(n)))
}

#[tauri::command]
pub fn lector_por_numero(estado: State<Estado>, numero: String) -> Result<Option<Lector>, String> {
    let (c, _) = estado.autorizar("lectores.ver")?;
    por_numero(&c, &numero)
}

#[tauri::command]
pub fn guardar_lector(estado: State<Estado>, lector: Lector) -> Result<i64, String> {
    let (c, u) = estado.autorizar("lectores.editar")?;
    guardar(&c, &lector, &u.usuario)
}

#[tauri::command]
pub fn eliminar_lector(estado: State<Estado>, id: i64) -> Result<(), String> {
    let (c, u) = estado.autorizar("lectores.eliminar")?;
    eliminar(&c, id, &u.usuario)
}
